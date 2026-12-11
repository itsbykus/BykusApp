import { isSafeUrl } from '@bykus/sdk'
import { convertLexicalToHTML } from '@payloadcms/richtext-lexical/html'
import type { Endpoint, PayloadRequest } from 'payload'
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

/** Tema, logo, açıklama ve menüler. Paketin izin vermediği tema temel temaya düşer. */
const siteInfo = async (req: PayloadRequest, tenant: Tenant) => {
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
  const logo = settings?.logo as Media | number | null | undefined
  return {
    name: tenant.name,
    theme,
    description: settings?.description ?? null,
    logo:
      logo && typeof logo === 'object' && logo.url
        ? { url: logo.url, alt: logo.alt, width: logo.width, height: logo.height }
        : null,
    menus: {
      header: links(settings?.headerMenu).filter((l) => isSafeUrl(l.url)),
      footer: links(settings?.footerMenu).filter((l) => isSafeUrl(l.url)),
    },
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

    const site = await siteInfo(req, tenant)
    const page: Page | null = await findPage(req, tenant, path, preview)
    if (!page) return json(404, { site, page: null })

    const plan = tenant.plan as Plan | null | undefined
    const layout = allowedBlocks(page.layout ?? [], plan?.plugins ?? [])
    return json(200, {
      site,
      page: {
        title: page.title,
        path: page.path,
        updatedAt: page.updatedAt,
        draft: page._status !== 'published',
        layout: richTextToHtml(layout),
      },
    })
  },
}
