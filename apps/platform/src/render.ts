import { isSafeUrl } from '@bykus/sdk'
import { convertLexicalToHTML } from '@payloadcms/richtext-lexical/html'
import type { Endpoint, PayloadRequest, Where } from 'payload'
import { NOT_FOUND_LIMIT, NOT_FOUND_SLUG } from './collections/NotFound'
import { FALLBACK_THEME, themeAllowed } from './collections/SiteSettings'
import type { Media, Page, Plan, SiteSetting, Tenant } from './payload-types'
import { blockAllowed } from './plan'
import { verifyPreviewToken } from './preview'

// Renderer'ın (apps/web) tek veri kaynağı. Ziyaretçiye açık içerik döner; domains ve pages
// koleksiyonları herkese açılmaz, alan adı listesi dökülemez.
//   GET /api/render?host=ornek.com&path=/hakkimizda[&preview=<belirteç>]

/** Paket sonradan daraltılırsa kayıtlı eklenti blokları da ziyaretçiye gösterilmez. */
export const allowedBlocks = <T extends { blockType: string }>(layout: T[], pluginIds: string[]) =>
  layout.filter((b) => blockAllowed(b.blockType, pluginIds))

type Lexical = Parameters<typeof convertLexicalToHTML>[0]['data']

const isLexical = (v: unknown): v is Lexical =>
  typeof v === 'object' && v !== null && (v as { root?: { type?: string } }).root?.type === 'root'

/**
 * Lexical JSON'ları { html } ile değiştirir (renderer'da Lexical gerekmez; URL'ler temizlenir).
 * Ayrıca her `url` alanı güvenli değilse null olur: kayıt doğrulamasını atlamış eski/elle yazılmış
 * veri (ör. `javascript:`) hiçbir temada bağlantıya dönüşmez.
 */
export const richTextToHtml = (value: unknown): unknown => {
  if (isLexical(value)) return { html: convertLexicalToHTML({ data: value }) }
  if (Array.isArray(value)) return value.map(richTextToHtml)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        k,
        k === 'url' && typeof v === 'string' ? (isSafeUrl(v) ? v : null) : richTextToHtml(v),
      ]),
    )
  }
  return value
}

export const normalizeHost = (host: string | null) =>
  (host ?? '').trim().toLowerCase().replace(/\.$/, '')

/** Alan adına bağlı, aktif site (plan dolu); yoksa null. */
export const activeTenantByHost = async (req: PayloadRequest, host: string) => {
  const domain = (
    await req.payload.find({
      collection: 'domains',
      where: { hostname: { equals: host } },
      depth: 2,
      limit: 1,
      overrideAccess: true,
      req,
    })
  ).docs[0]
  const tenant = domain?.tenant as Tenant | undefined
  return tenant && typeof tenant === 'object' && tenant.status === 'active' ? tenant : null
}

export const json = (status: number, body: unknown) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

type MenuRow = { label: string; url: string }
const links = (rows: MenuRow[] | null | undefined) =>
  (rows ?? []).map(({ label, url }) => ({ label, url }))

const mediaView = (m: unknown) =>
  m && typeof m === 'object' && typeof (m as Media).url === 'string'
    ? {
        url: (m as Media).url as string,
        alt: (m as Media).alt,
        width: (m as Media).width ?? null,
        height: (m as Media).height ?? null,
      }
    : null

/** Sitenin birincil alan adı (canonical, sitemap); yoksa istekteki alan adı. */
const primaryHost = async (req: PayloadRequest, tenant: Tenant, fallback: string) =>
  (
    await req.payload.find({
      collection: 'domains',
      where: { tenant: { equals: tenant.id } },
      sort: '-primary',
      depth: 0,
      limit: 1,
      overrideAccess: true,
      req,
    })
  ).docs[0]?.hostname ?? fallback

/** Tema, logo, açıklama, menüler ve SEO bilgileri. Paketin izin vermediği tema temel temaya düşer. */
export const siteInfo = async (req: PayloadRequest, tenant: Tenant, host: string) => {
  const settings: SiteSetting | undefined = (
    await req.payload.find({
      collection: 'site-settings',
      where: { tenant: { equals: tenant.id } },
      depth: 1,
      limit: 1,
      overrideAccess: true,
      req,
    })
  ).docs[0]
  const plan = tenant.plan as Plan | null | undefined
  const theme =
    settings?.theme && themeAllowed(plan, settings.theme) ? settings.theme : FALLBACK_THEME
  const b = settings?.business
  return {
    name: tenant.name,
    theme,
    description: settings?.description ?? null,
    logo: mediaView(settings?.logo),
    menus: {
      header: links(settings?.headerMenu).filter((l) => isSafeUrl(l.url)),
      footer: links(settings?.footerMenu).filter((l) => isSafeUrl(l.url)),
    },
    primaryHost: await primaryHost(req, tenant, host),
    ogImage: mediaView(settings?.ogImage),
    business: b
      ? {
          type: b.type ?? 'Organization',
          phone: b.phone ?? null,
          email: b.email ?? null,
          address: b.address ?? null,
          sameAs: (b.sameAs ?? []).map((s) => s.url).filter((u) => isSafeUrl(u)),
        }
      : null,
    indexNowKey: settings?.indexNowKey ?? null,
  }
}

/** Ana sayfadan bu sayfaya kadar yayında olan ata sayfalar: [{ name, path }]. */
const breadcrumbTrail = async (req: PayloadRequest, tenant: Tenant, page: Page) => {
  const parts = page.path.split('/').filter(Boolean)
  const ancestors = [
    '/',
    ...parts.slice(0, -1).map((_, i) => `/${parts.slice(0, i + 1).join('/')}`),
  ]
  if (page.path === '/') return [{ name: page.title, path: '/' }]
  const res = await req.payload.find({
    collection: 'pages',
    where: {
      and: [
        { tenant: { equals: tenant.id } },
        { path: { in: ancestors } },
        { _status: { equals: 'published' } },
      ],
    },
    select: { title: true, path: true },
    depth: 0,
    pagination: false,
    overrideAccess: true,
    req,
  })
  const byPath = new Map(res.docs.map((d) => [d.path, d.title]))
  return [
    ...ancestors.flatMap((p) =>
      byPath.has(p) ? [{ name: byPath.get(p) as string, path: p }] : [],
    ),
    { name: page.title, path: page.path },
  ]
}

const findRedirect = async (req: PayloadRequest, tenant: Tenant, path: string) => {
  const r = (
    await req.payload.find({
      collection: 'redirects',
      where: { and: [{ tenant: { equals: tenant.id } }, { from: { equals: path } }] },
      depth: 0,
      limit: 1,
      overrideAccess: true,
      req,
    })
  ).docs[0]
  return r && isSafeUrl(r.to) ? { to: r.to, status: Number(r.type) } : null
}

/** 404'ü sayar. Hook'suz yazım (denetim kaydı gürültüsü olmasın); site başına sınırlı sayıda yol. */
const logNotFound = async (req: PayloadRequest, tenant: Tenant, path: string) => {
  try {
    const where: Where = { and: [{ tenant: { equals: tenant.id } }, { path: { equals: path } }] }
    const found = (
      await req.payload.find({
        collection: NOT_FOUND_SLUG,
        where,
        depth: 0,
        limit: 1,
        overrideAccess: true,
        req,
      })
    ).docs[0]
    const now = new Date().toISOString()
    if (found) {
      await req.payload.db.updateOne({
        collection: NOT_FOUND_SLUG,
        id: found.id,
        data: { hits: (found.hits ?? 0) + 1, lastSeenAt: now },
        req,
      })
      return
    }
    const { totalDocs } = await req.payload.count({
      collection: NOT_FOUND_SLUG,
      where: { tenant: { equals: tenant.id } },
      overrideAccess: true,
      req,
    })
    if (totalDocs >= NOT_FOUND_LIMIT) return
    await req.payload.db.create({
      collection: NOT_FOUND_SLUG,
      data: { tenant: tenant.id, path: path.slice(0, 300), hits: 1, lastSeenAt: now },
      req,
    })
  } catch (err) {
    req.payload.logger.error({ err }, '404 kaydı yazılamadı')
  }
}

const findPage = async (req: PayloadRequest, tenant: Tenant, path: string, preview: string) => {
  if (preview) {
    const id = verifyPreviewToken(req.payload.secret, preview)
    if (!id) return null
    const page = await req.payload
      .findByID({ collection: 'pages', id, draft: true, depth: 1, overrideAccess: true, req })
      .catch(() => null)
    // Belirteç başka sitenin sayfasını bu alan adında göstermemeli.
    const owner = page && (typeof page.tenant === 'object' ? page.tenant?.id : page.tenant)
    return owner === tenant.id ? page : null
  }
  const res = await req.payload.find({
    collection: 'pages',
    where: {
      and: [
        { tenant: { equals: tenant.id } },
        { path: { equals: path } },
        { _status: { equals: 'published' } },
      ],
    },
    draft: false,
    depth: 1,
    limit: 1,
    overrideAccess: true,
    req,
  })
  return res.docs[0] ?? null
}

export const renderEndpoint: Endpoint = {
  path: '/render',
  method: 'get',
  handler: async (req) => {
    const params = new URL(req.url ?? '', 'http://x').searchParams
    const host = normalizeHost(params.get('host'))
    const path = params.get('path') || '/'
    const preview = params.get('preview') ?? ''
    if (!host) return json(400, { error: 'host gerekli' })

    const tenant = await activeTenantByHost(req, host)
    if (!tenant) return json(404, { error: 'Site bulunamadı' })

    const site = await siteInfo(req, tenant, host)
    const page: Page | null = await findPage(req, tenant, path, preview)
    if (!page) {
      if (!preview) {
        const redirect = await findRedirect(req, tenant, path)
        if (redirect) return json(200, { site, page: null, redirect })
        await logNotFound(req, tenant, path)
      }
      return json(404, { site, page: null })
    }

    const plan = tenant.plan as Plan | null | undefined
    const layout = allowedBlocks(page.layout ?? [], plan?.plugins ?? [])
    return json(200, {
      site,
      page: {
        title: page.title,
        path: page.path,
        createdAt: page.createdAt,
        updatedAt: page.updatedAt,
        draft: page._status !== 'published',
        layout: richTextToHtml(layout),
        seo: {
          title: page.seo?.title ?? null,
          description: page.seo?.description ?? null,
          image: mediaView(page.seo?.image),
          type: page.seo?.type ?? 'page',
          noindex: Boolean(page.seo?.noindex),
        },
        breadcrumbs: await breadcrumbTrail(req, tenant, page),
      },
    })
  },
}

/**
 * Sitemap ve llms.txt için yayındaki, indekslenebilir sayfalar.
 *   GET /api/site-index?host=ornek.com
 */
export const siteIndexEndpoint: Endpoint = {
  path: '/site-index',
  method: 'get',
  handler: async (req) => {
    const host = normalizeHost(new URL(req.url ?? '', 'http://x').searchParams.get('host'))
    if (!host) return json(400, { error: 'host gerekli' })
    const tenant = await activeTenantByHost(req, host)
    if (!tenant) return json(404, { error: 'Site bulunamadı' })
    const site = await siteInfo(req, tenant, host)
    const res = await req.payload.find({
      collection: 'pages',
      where: {
        and: [
          { tenant: { equals: tenant.id } },
          { _status: { equals: 'published' } },
          { 'seo.noindex': { not_equals: true } },
        ],
      },
      select: { title: true, path: true, updatedAt: true, seo: true },
      sort: 'path',
      depth: 0,
      limit: 5000,
      overrideAccess: true,
      req,
    })
    return json(200, {
      site: {
        name: site.name,
        description: site.description,
        primaryHost: site.primaryHost,
        indexNowKey: site.indexNowKey,
      },
      pages: res.docs.map((p) => ({
        path: p.path,
        title: p.title,
        description: p.seo?.description ?? null,
        updatedAt: p.updatedAt,
      })),
    })
  },
}
