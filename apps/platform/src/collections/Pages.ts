import { blocks } from '@bykus/registry'
import { imageField } from '@bykus/sdk'
import type { CollectionConfig, PayloadRequest, TextFieldSingleValidation } from 'payload'
import { authenticated, idOf } from '../access'
import { purgePageCache } from '../cdn'
import { notifyIndexNow } from '../indexnow'
import { enforcePageLimit, planBlocks } from '../plan'
import { createPreviewToken } from '../preview'

// '/' ya da küçük harf/rakam/tire segmentleri: /hakkimizda, /hizmetler/web-tasarim
const PATH = /^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*)?$/

const validatePath: TextFieldSingleValidation = async (value, { data, id, req }) => {
  if (!value || !PATH.test(value)) {
    return 'Yol / ile başlamalı; küçük harf, rakam ve tire (ör. /hakkimizda).'
  }
  // /api/* sitenin kendi uç noktaları (ör. /api/form).
  if (value === '/api' || value.startsWith('/api/')) return 'Yol /api ile başlayamaz.'
  const tenant = idOf((data as { tenant?: unknown }).tenant)
  if (!tenant) return true // kiracı alanı kendi doğrulamasıyla reddeder
  const dup = await req.payload.find({
    collection: 'pages',
    where: {
      and: [
        { path: { equals: value } },
        { tenant: { equals: tenant } },
        ...(id ? [{ id: { not_equals: id } }] : []),
      ],
    },
    draft: true,
    limit: 1,
    depth: 0,
    pagination: false,
    req,
  })
  return dup.docs.length === 0 || 'Bu sitede aynı yolda başka bir sayfa var.'
}

// Yerel geliştirme: *.localhost alan adları Astro dev sunucusuna gider.
// shortcut: port sabit 4321, Faz 9'da ortam değişkeniyle değiştir.
const siteOrigin = (hostname: string) =>
  hostname.endsWith('.localhost') ? `http://${hostname}:4321` : `https://${hostname}`

/** Sayfanın sitedeki taslak önizleme adresi (2 saatlik belirteçle); alan adı yoksa null. */
const previewUrl = async (
  doc: { id?: unknown; tenant?: unknown; path?: unknown },
  req: PayloadRequest,
) => {
  if (typeof doc.id !== 'number' || typeof doc.path !== 'string' || !doc.tenant) return null
  const domains = await req.payload.find({
    collection: 'domains',
    where: { tenant: { equals: idOf(doc.tenant) } },
    sort: '-primary',
    limit: 1,
    depth: 0,
    req,
  })
  const host = domains.docs[0]?.hostname
  if (!host) return null
  const token = createPreviewToken(req.payload.secret, doc.id)
  return `${siteOrigin(host)}${doc.path}?preview=${encodeURIComponent(token)}`
}

export const Pages: CollectionConfig = {
  slug: 'pages',
  labels: { singular: 'Sayfa', plural: 'Sayfalar' },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'path', '_status', 'updatedAt'],
    preview: (doc, { req }) => previewUrl(doc, req),
    // Düzenleyicinin yanında site önizlemesi; kaydedince iframe yenilenir (apps/web önizleme betiği).
    livePreview: {
      url: ({ data, req }) => previewUrl(data, req),
      breakpoints: [
        { name: 'mobile', label: 'Mobil', width: 390, height: 844 },
        { name: 'tablet', label: 'Tablet', width: 820, height: 1180 },
        { name: 'desktop', label: 'Masaüstü', width: 1440, height: 900 },
      ],
    },
  },
  // Taslaklar da doğrulanır: aksi hâlde ör. `javascript:` bağlantısı taslakta saklanıp önizlemede çizilirdi.
  versions: { drafts: { validate: true }, maxPerDoc: 50 },
  // Kiracı kısıtını multi-tenant eklentisi ekler; ziyaretçiler sayfaları /api/render ile okur.
  access: {
    read: authenticated,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  hooks: {
    beforeChange: [enforcePageLimit],
    afterChange: [
      ({ doc, previousDoc, req }) => {
        // Yalnızca yayındaki içerik önbellekte: yayınlama, geri çekme ve yol değişimi.
        if (doc._status !== 'published' && previousDoc?._status !== 'published') return
        const paths = new Set([doc.path, previousDoc?.path].filter(Boolean) as string[])
        // Sayfa listesi değişir: site dosyaları da tazelensin (IndexNow'a yalnızca sayfalar gider).
        const files = ['/sitemap.xml', '/llms.txt']
        return Promise.all([
          purgePageCache(req, idOf(doc.tenant), [...paths, ...files]),
          notifyIndexNow(req, idOf(doc.tenant), [...paths]),
        ]).then(() => doc)
      },
    ],
    afterDelete: [
      ({ doc, req }) => purgePageCache(req, idOf(doc.tenant), [doc.path]).then(() => doc),
    ],
  },
  fields: [
    { name: 'title', label: 'Başlık', type: 'text', required: true },
    {
      name: 'path',
      label: 'Yol',
      type: 'text',
      required: true,
      index: true,
      defaultValue: '/',
      validate: validatePath,
      admin: { description: 'Ana sayfa için /' },
    },
    {
      type: 'tabs',
      tabs: [
        {
          label: 'İçerik',
          fields: [
            { name: 'layout', label: 'İçerik', type: 'blocks', blocks, filterOptions: planBlocks },
          ],
        },
        {
          label: 'SEO',
          fields: [
            {
              name: 'seoAudit',
              type: 'ui',
              admin: { components: { Field: '/components/SeoAudit#SeoAudit' } },
            },
            {
              name: 'seo',
              type: 'group',
              label: false,
              fields: [
                {
                  name: 'title',
                  label: 'SEO başlığı',
                  type: 'text',
                  maxLength: 70,
                  admin: {
                    description: 'Boşsa "Sayfa başlığı | Site adı". 30–60 karakter önerilir.',
                  },
                },
                {
                  name: 'description',
                  label: 'Açıklama',
                  type: 'textarea',
                  maxLength: 200,
                  admin: { description: 'Arama sonucunda görünen özet. 70–160 karakter önerilir.' },
                },
                imageField('image', 'Paylaşım görseli (boşsa otomatik üretilir)'),
                {
                  name: 'type',
                  label: 'Sayfa türü',
                  type: 'select',
                  defaultValue: 'page',
                  options: [
                    { label: 'Sayfa', value: 'page' },
                    { label: 'Makale / yazı', value: 'article' },
                  ],
                },
                {
                  name: 'noindex',
                  label: 'Arama motorlarından gizle (noindex)',
                  type: 'checkbox',
                  defaultValue: false,
                },
              ],
            },
          ],
        },
      ],
    },
  ],
}
