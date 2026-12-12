import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { postgresAdapter } from '@payloadcms/db-postgres'
import { multiTenantPlugin } from '@payloadcms/plugin-multi-tenant'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { s3Storage } from '@payloadcms/storage-s3'
import { en } from '@payloadcms/translations/languages/en'
import { tr } from '@payloadcms/translations/languages/tr'
import { buildConfig, type Endpoint, type FieldAccess, type Plugin } from 'payload'
import sharp from 'sharp'
import { isSuperAdmin, ownedTenantIds } from './access'
import { ApiKeys } from './collections/ApiKeys'
import { AuditLogs, withAudit } from './collections/AuditLogs'
import { Domains } from './collections/Domains'
import { FormSubmissions } from './collections/FormSubmissions'
import { Media } from './collections/Media'
import { NotFound } from './collections/NotFound'
import { Pages } from './collections/Pages'
import { Plans } from './collections/Plans'
import { PlatformKeys } from './collections/PlatformKeys'
import { Redirects } from './collections/Redirects'
import { SiteSettings } from './collections/SiteSettings'
import { Tenants } from './collections/Tenants'
import { Users } from './collections/Users'
import { onboardEndpoint } from './customers'
import { formSubmitEndpoint } from './forms'
import { ogEndpoint } from './og'
import { gatedPluginCollections } from './plan'
import { renderEndpoint, siteIndexEndpoint } from './render'

const dirname = path.dirname(fileURLToPath(import.meta.url))

const secret = process.env.PAYLOAD_SECRET
if (!secret) throw new Error('PAYLOAD_SECRET tanımlı değil (.env.example dosyasına bakın)')

// İzleme/konteyner sağlık kontrolü: veritabanına gerçekten ulaşılıyor mu (içerik döndürmez).
export const healthEndpoint: Endpoint = {
  path: '/health',
  method: 'get',
  handler: async (req) => {
    const ok = await req.payload.count({ collection: 'plans', overrideAccess: true, req }).then(
      () => true,
      () => false,
    )
    return new Response(ok ? 'ok' : 'db', {
      status: ok ? 200 : 503,
      headers: { 'Cache-Control': 'no-store' },
    })
  },
}

const ownerOrSuperAdminField: FieldAccess = ({ req }) =>
  isSuperAdmin(req.user) || ownedTenantIds(req.user).length > 0

const plugins: Plugin[] = [
  multiTenantPlugin({
    tenantsSlug: 'tenants',
    collections: {
      domains: {},
      media: {},
      pages: {},
      'site-settings': { isGlobal: true },
      'form-submissions': {},
      'api-keys': {},
      redirects: {},
      'not-found': {},
      // Eklenti koleksiyonları her zaman kiracıya bağlı.
      ...Object.fromEntries(gatedPluginCollections.map((c) => [c.slug, {}])),
    },
    userHasAccessToAllTenants: (user) => isSuperAdmin(user),
    // Kayıt oluşturulduktan sonra başka siteye taşınamaz (birden çok sitede rolü olan kullanıcı dahil).
    // Alan erişimi yerine hook: sürüm geri yükleme alanı tam gönderir, reddedilen alan onu bozardı.
    tenantField: {
      hooks: {
        beforeValidate: [
          ({ value, originalDoc, operation, req }) =>
            operation === 'update' && originalDoc && !isSuperAdmin(req.user)
              ? originalDoc.tenant
              : value,
        ],
      },
    },
    tenantsArrayField: {
      includeDefaultField: true,
      // Süper yönetici ve site sahipleri; sahiplerin atamaları Users.guardTenantAssignments'ta denetlenir.
      arrayFieldAccess: { create: ownerOrSuperAdminField, update: ownerOrSuperAdminField },
      rowFields: [
        {
          name: 'roles',
          label: 'Site rolü',
          type: 'select',
          hasMany: true,
          required: true,
          defaultValue: ['editor'],
          options: [
            { label: 'Sahip', value: 'owner' },
            { label: 'Editör', value: 'editor' },
          ],
        },
      ],
    },
    i18n: {
      translations: {
        tr: {
          'nav-tenantSelector-label': 'Site seç',
          'assign-tenant-button-label': 'Siteye ata',
          'assign-tenant-modal-title': '"{{title}}" ata',
          'field-assignedTenant-label': 'Atanan site',
        },
      },
    },
  }),
]

// Medya: S3_BUCKET tanımlıysa Cloudflare R2'ye, değilse yerel diske yazılır.
if (process.env.S3_BUCKET) {
  plugins.push(
    s3Storage({
      collections: { media: true },
      bucket: process.env.S3_BUCKET,
      config: {
        endpoint: process.env.S3_ENDPOINT,
        region: process.env.S3_REGION || 'auto',
        credentials: {
          accessKeyId: process.env.S3_ACCESS_KEY_ID || '',
          secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '',
        },
      },
    }),
  )
}

export default buildConfig({
  serverURL: process.env.PLATFORM_URL,
  admin: {
    user: Users.slug,
    meta: { titleSuffix: ' — Bykus' },
    // İki adımlı doğrulama kodu alanlı giriş formu (bkz. totp.ts).
    components: {
      views: {
        login: { Component: '/components/LoginView#LoginView' },
        customers: {
          Component: '/components/CustomersView#CustomersView',
          path: '/musteriler',
          meta: { title: 'Müşteriler' },
        },
      },
      afterNavLinks: ['/components/CustomersNavLink#CustomersNavLink'],
      header: ['/components/ImpersonationBanner#ImpersonationBanner'],
    },
    importMap: { baseDir: dirname },
  },
  i18n: {
    supportedLanguages: { tr, en },
    fallbackLanguage: 'tr',
  },
  collections: withAudit([
    Users,
    Tenants,
    Domains,
    Plans,
    Pages,
    SiteSettings,
    FormSubmissions,
    ApiKeys,
    PlatformKeys,
    Redirects,
    NotFound,
    Media,
    AuditLogs,
    ...gatedPluginCollections,
  ]),
  endpoints: [
    healthEndpoint,
    renderEndpoint,
    siteIndexEndpoint,
    ogEndpoint,
    formSubmitEndpoint,
    onboardEndpoint,
  ],
  editor: lexicalEditor(),
  secret,
  // Saldırı yüzeyini küçültmek için GraphQL kapalı; renderer ve MCP REST/Local API kullanır.
  graphQL: { disable: true },
  upload: { limits: { fileSize: 10 * 1024 * 1024 } },
  typescript: { outputFile: path.resolve(dirname, 'payload-types.ts') },
  db: postgresAdapter({
    pool: { connectionString: process.env.DATABASE_URL },
    // Yerelde şema otomatik push'lanır; canlıda (NODE_ENV=production) yalnızca `payload migrate`.
    migrationDir: path.resolve(dirname, 'migrations'),
  }),
  sharp,
  plugins,
})
