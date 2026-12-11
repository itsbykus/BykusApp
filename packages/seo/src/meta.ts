// Sayfa başı meta etiketleri: başlık, açıklama, canonical, robots, Open Graph, Twitter, hreflang.

export type SeoImage = { url: string; width?: number | null; height?: number | null; alt?: string }

export type MetaInput = {
  siteName: string
  /** Kanonik köken, ör. https://ornek.com (birincil alan adı). */
  origin: string
  path: string
  pageTitle?: string | null
  /** Sayfanın SEO başlığı; yoksa "Sayfa | Site", ana sayfada site adı. */
  metaTitle?: string | null
  description?: string | null
  image?: SeoImage | null
  noindex?: boolean | null
  type?: 'website' | 'article'
  /** og:locale, ör. tr_TR */
  locale?: string
  /** Dil alternatifleri; boşsa sayfanın kendisi (hreflang=tr + x-default). */
  alternates?: { hreflang: string; href: string }[]
  lang?: string
  publishedAt?: string | null
  modifiedAt?: string | null
}

export type Meta = {
  title: string
  description: string | null
  canonical: string
  robots: string
  alternates: { hreflang: string; href: string }[]
  /** property/name → içerik; sıralı (tekrarlanan anahtarlar olabilir). */
  tags: { property?: string; name?: string; content: string }[]
}

/** Göreli yolu kökene ekler; mutlak adresi olduğu gibi bırakır. */
export const absoluteUrl = (origin: string, pathOrUrl: string) =>
  /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : `${origin.replace(/\/$/, '')}${pathOrUrl}`

export const pageTitle = (
  siteName: string,
  path: string,
  title?: string | null,
  metaTitle?: string | null,
) => metaTitle?.trim() || (path === '/' || !title ? siteName : `${title} | ${siteName}`)

export const buildMeta = (i: MetaInput): Meta => {
  const title = pageTitle(i.siteName, i.path, i.pageTitle, i.metaTitle)
  const canonical = absoluteUrl(i.origin, i.path)
  const description = i.description?.trim() || null
  const lang = i.lang ?? 'tr'
  const alternates = i.alternates?.length
    ? i.alternates
    : [
        { hreflang: lang, href: canonical },
        { hreflang: 'x-default', href: canonical },
      ]
  const tags: Meta['tags'] = [
    { property: 'og:type', content: i.type ?? 'website' },
    { property: 'og:site_name', content: i.siteName },
    { property: 'og:title', content: title },
    { property: 'og:url', content: canonical },
    { property: 'og:locale', content: i.locale ?? 'tr_TR' },
  ]
  if (description) tags.push({ property: 'og:description', content: description })
  if (i.image) {
    tags.push({ property: 'og:image', content: absoluteUrl(i.origin, i.image.url) })
    if (i.image.width) tags.push({ property: 'og:image:width', content: String(i.image.width) })
    if (i.image.height) tags.push({ property: 'og:image:height', content: String(i.image.height) })
    if (i.image.alt) tags.push({ property: 'og:image:alt', content: i.image.alt })
  }
  if (i.type === 'article') {
    if (i.publishedAt) tags.push({ property: 'article:published_time', content: i.publishedAt })
    if (i.modifiedAt) tags.push({ property: 'article:modified_time', content: i.modifiedAt })
  }
  tags.push({ name: 'twitter:card', content: i.image ? 'summary_large_image' : 'summary' })
  return {
    title,
    description,
    canonical,
    robots: i.noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large',
    alternates,
    tags,
  }
}
