import type { BlockData, Link, Media } from '@bykus/sdk'
import type { Business } from '@bykus/seo'

export type Site = {
  name: string
  theme: string
  description?: string | null
  logo?: Media | null
  menus?: { header: Link[]; footer: Link[] }
  /** Birincil alan adı: canonical, sitemap ve JSON-LD adresleri buna göre. */
  primaryHost?: string
  ogImage?: Media | null
  business?: Business | null
  indexNowKey?: string | null
  /** Web'in ortamından (platformdan değil): iletişim formunda Turnstile parçacığı için. */
  turnstileSiteKey?: string
}

export type PageData = {
  title: string
  path: string
  createdAt?: string
  updatedAt: string
  draft: boolean
  layout: BlockData[]
  seo?: {
    title?: string | null
    description?: string | null
    image?: Media | null
    type?: 'page' | 'article'
    noindex?: boolean
  }
  breadcrumbs?: { name: string; path: string }[]
}

export type RenderResult = {
  site: Site | null
  page: PageData | null
  redirect?: { to: string; status: number } | null
}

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
    redirect: body.redirect ?? null,
  }
}

export type SiteIndex = {
  site: {
    name: string
    description?: string | null
    primaryHost: string
    indexNowKey?: string | null
  }
  pages: { path: string; title: string; description?: string | null; updatedAt?: string | null }[]
}

/** Sitemap/llms.txt için yayındaki sayfalar; site yoksa null. */
export const fetchSiteIndex = async (platformUrl: string, host: string) => {
  const res = await fetch(`${platformUrl}/api/site-index?${new URLSearchParams({ host })}`, {
    signal: AbortSignal.timeout(5_000),
  })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`Platform site-index ${res.status}`)
  return (await res.json()) as SiteIndex
}

/**
 * Sitenin kanonik kökeni: birincil alan adı, https. Yerelde (*.localhost) istek şeması ve portu.
 */
export const siteOrigin = (primaryHost: string | undefined, url: URL) => {
  const host = primaryHost || url.hostname
  return host.endsWith('.localhost') || host === 'localhost'
    ? `${url.protocol}//${host}${url.port ? `:${url.port}` : ''}`
    : `https://${host}`
}

/** Site dosyaları (sitemap, robots, llms.txt): CDN'de önbelleklenir; yayınlanınca temizlenir. */
export const textHeaders = (type: string) => ({
  'Content-Type': `${type}; charset=utf-8`,
  'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
  'X-Content-Type-Options': 'nosniff',
})

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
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
    // CSP frame-ancestors'a ek (eski tarayıcılar). Önizleme panelde çerçevelendiği için orada yok.
    'X-Frame-Options': 'SAMEORIGIN',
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
