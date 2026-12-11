// Renderer'a gelen blok verisi (render uç noktası, depth=1). Şema: ./index.ts. Alan eklerken ikisini
// birlikte güncelleyin. Rich text alanları sunucuda HTML'e çevrilir: { html: string }.

export type Media = {
  url: string
  alt: string
  width?: number | null
  height?: number | null
  /** Platformun ürettiği WebP boyutları (sm 640, md 1024, lg 1600); küçük görselde boş olabilir. */
  sizes?: Record<string, { url?: string | null; width?: number | null } | undefined> | null
}

/** `srcset` değeri: WebP boyutları, genişliğe göre sıralı. Boyut yoksa undefined. */
export const srcSet = (media: Media) => {
  const entries = Object.values(media.sizes ?? {})
    .filter((s): s is { url: string; width: number } => Boolean(s?.url && s.width))
    .sort((a, b) => a.width - b.width)
  return entries.length ? entries.map((s) => `${s.url} ${s.width}w`).join(', ') : undefined
}

export type Link = { label?: string | null; url?: string | null }

export type RichTextHtml = { html: string }

type Base<T extends string> = { blockType: T; id?: string | null; blockName?: string | null }

/** Yüklenemeyen/silinmiş görsel null ya da yalnızca id olarak gelebilir. */
type Img = Media | number | null | undefined

export type HeroBlockData = Base<'hero'> & {
  heading: string
  intro?: string | null
  image?: Img
  primaryAction?: Link
  secondaryAction?: Link
}

export type TextBlockData = Base<'text'> & { content: RichTextHtml }

export type FeaturesBlockData = Base<'features'> & {
  heading?: string | null
  intro?: string | null
  items?: { id?: string | null; title: string; text?: string | null; icon?: Img }[] | null
}

export type GalleryBlockData = Base<'gallery'> & {
  heading?: string | null
  images?: { id?: string | null; image: Img; caption?: string | null }[] | null
}

export type PricingBlockData = Base<'pricing'> & {
  heading?: string | null
  intro?: string | null
  plans?:
    | {
        id?: string | null
        name: string
        price: string
        period?: string | null
        features?: string[] | null
        highlighted?: boolean | null
        action?: Link
      }[]
    | null
}

export type FaqBlockData = Base<'faq'> & {
  heading?: string | null
  items?: { id?: string | null; question: string; answer: string }[] | null
}

export type CtaBlockData = Base<'cta'> & { heading: string; intro?: string | null; action: Link }

export type ContactBlockData = Base<'contact'> & {
  heading?: string | null
  intro?: string | null
  email?: string | null
  phone?: string | null
  address?: string | null
  showForm?: boolean | null
}

/** Görsel nesnesi dolu mu? (id veya null değil) */
export const isMedia = (value: unknown): value is Media =>
  typeof value === 'object' && value !== null && typeof (value as Media).url === 'string'
