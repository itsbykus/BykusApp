import type { BlockData, Link, Media } from '@bykus/sdk'

export type Site = {
  name: string
  theme: string
  description?: string | null
  logo?: Media | null
  menus?: { header: Link[]; footer: Link[] }
}

export type PageData = {
  title: string
  path: string
  updatedAt: string
  draft: boolean
  layout: BlockData[]
}

export type RenderResult = { site: Site | null; page: PageData | null }

/** Göreli medya adreslerini (/api/media/...) platform adresiyle tamamlar. */
export const absolutizeMedia = <T>(value: T, base: string): T => {
  if (Array.isArray(value)) return value.map((v) => absolutizeMedia(v, base)) as T
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        k,
        k === 'url' && typeof v === 'string' && v.startsWith('/api/media/')
          ? `${base}${v}`
          : absolutizeMedia(v, base),
      ]),
    ) as T
  }
  return value
}

/** Platformdan site + sayfa çeker. 200/404 dışındaki yanıtlar hatadır (önbelleğe 5xx girmesin). */
export const fetchRender = async (
  platformUrl: string,
  host: string,
  path: string,
  preview?: string,
): Promise<RenderResult> => {
  const query = new URLSearchParams({ host, path })
  if (preview) query.set('preview', preview)
  const res = await fetch(`${platformUrl}/api/render?${query}`, {
    signal: AbortSignal.timeout(5_000),
  })
  if (res.status !== 200 && res.status !== 404) {
    throw new Error(`Platform render ${res.status}`)
  }
  const body = (await res.json()) as Partial<RenderResult>
  return {
    site: body.site ? absolutizeMedia(body.site, platformUrl) : null,
    page: body.page ? absolutizeMedia(body.page, platformUrl) : null,
  }
}

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
}

/**
 * Yayındaki sayfa CDN'de (Cloudflare) önbelleklenir, tarayıcıda değil: yayınlanınca platform
 * purge eder. Önizleme hiçbir yerde saklanmaz ve indekslenmez.
 */
export const cacheHeaders = (status: number, preview: boolean): Record<string, string> => {
  if (preview) {
    return {
      ...SECURITY_HEADERS,
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex',
      // Belirteç Referer ile dışarı sızmasın.
      'Referrer-Policy': 'no-referrer',
    }
  }
  return {
    ...SECURITY_HEADERS,
    'Cache-Control':
      status === 200
        ? 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400, stale-if-error=86400'
        : 'public, max-age=0, s-maxage=60',
  }
}

/**
 * /hakkimizda/ → /hakkimizda; kök / kalır. Ardışık eğik çizgiler teke iner: `//kotu.com/`
 * yönlendirmesi `Location: //kotu.com` (başka siteye açık yönlendirme) olmasın.
 */
export const normalizePath = (pathname: string) =>
  pathname.replace(/\/{2,}/g, '/').replace(/\/+$/, '') || '/'
