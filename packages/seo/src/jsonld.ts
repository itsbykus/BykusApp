// Schema.org JSON-LD. Arama motorları ve yanıt motorları (AEO) için yapılandırılmış veri.

type Thing = Record<string, unknown>

const compact = <T extends Thing>(o: T): T =>
  Object.fromEntries(
    Object.entries(o).filter(
      ([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0),
    ),
  ) as T

export type Business = {
  type?: 'Organization' | 'LocalBusiness' | null
  phone?: string | null
  email?: string | null
  address?: {
    street?: string | null
    city?: string | null
    region?: string | null
    postalCode?: string | null
    country?: string | null
  } | null
  sameAs?: string[] | null
}

export const website = (name: string, origin: string, description?: string | null): Thing =>
  compact({
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name,
    url: `${origin}/`,
    description,
  })

export const organization = (
  name: string,
  origin: string,
  b: Business | null | undefined,
  logo?: string | null,
): Thing => {
  const a = b?.address
  const address =
    a && (a.street || a.city)
      ? compact({
          '@type': 'PostalAddress',
          streetAddress: a.street,
          addressLocality: a.city,
          addressRegion: a.region,
          postalCode: a.postalCode,
          addressCountry: a.country,
        })
      : undefined
  return compact({
    '@context': 'https://schema.org',
    '@type': b?.type ?? 'Organization',
    name,
    url: `${origin}/`,
    logo,
    // LocalBusiness görseli ister; logo yoksa yok.
    image: b?.type === 'LocalBusiness' ? logo : undefined,
    telephone: b?.phone,
    email: b?.email,
    address,
    sameAs: b?.sameAs ?? undefined,
  })
}

export const breadcrumbs = (origin: string, items: { name: string; path: string }[]): Thing => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map((it, i) => ({
    '@type': 'ListItem',
    position: i + 1,
    name: it.name,
    item: `${origin}${it.path}`,
  })),
})

export const faqPage = (items: { question: string; answer: string }[]): Thing => ({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: items.map((q) => ({
    '@type': 'Question',
    name: q.question,
    acceptedAnswer: { '@type': 'Answer', text: q.answer },
  })),
})

export const article = (a: {
  headline: string
  url: string
  description?: string | null
  image?: string | null
  publishedAt?: string | null
  modifiedAt?: string | null
  publisher: string
}): Thing =>
  compact({
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: a.headline,
    url: a.url,
    mainEntityOfPage: a.url,
    description: a.description,
    image: a.image,
    datePublished: a.publishedAt,
    dateModified: a.modifiedAt,
    author: { '@type': 'Organization', name: a.publisher },
    publisher: { '@type': 'Organization', name: a.publisher },
  })

export { jsonLdString } from './jsonld-escape'
