// Sayfa SEO denetimi: panelde canlı ve MCP'de (seo_audit) aynı kurallar.

export type AuditInput = {
  siteName: string
  path: string
  title?: string | null
  seo?: {
    title?: string | null
    description?: string | null
    image?: unknown
    noindex?: boolean | null
  } | null
  layout?: { blockType: string; [k: string]: unknown }[] | null
  /** Sitedeki diğer sayfaların başlıkları (yinelenen başlık kontrolü). */
  otherTitles?: string[]
}

export type Issue = { level: 'error' | 'warning' | 'ok'; message: string }

const len = (s?: string | null) => (s ?? '').trim().length

/** Görsel alanlarında alt metni olmayan medyalar (doldurulmuş nesneler). */
const missingAlt = (value: unknown): number => {
  if (Array.isArray(value)) return value.reduce((n, v) => n + missingAlt(v), 0)
  if (!value || typeof value !== 'object') return 0
  const o = value as Record<string, unknown>
  if (
    typeof o.url === 'string' &&
    typeof o.mimeType === 'string' &&
    o.mimeType.startsWith('image/')
  ) {
    return len(o.alt as string) ? 0 : 1
  }
  return Object.values(o).reduce<number>((n, v) => n + missingAlt(v), 0)
}

// Görünen metin olmayan anahtarlar (kimlik, adres, Lexical biçim alanları).
const SKIP = new Set([
  'id',
  'blockType',
  'blockName',
  'url',
  'mimeType',
  'filename',
  'type',
  'format',
  'direction',
  'mode',
  'style',
])

/** Bloklardaki görünen metin (Lexical JSON dahil). */
const textOf = (v: unknown, key?: string): string => {
  if (typeof v === 'string') return key && SKIP.has(key) ? '' : v
  if (Array.isArray(v)) return v.map((x) => textOf(x)).join(' ')
  if (v && typeof v === 'object')
    return Object.entries(v)
      .map(([k, x]) => textOf(x, k))
      .join(' ')
  return ''
}

export const auditPage = (p: AuditInput): Issue[] => {
  const issues: Issue[] = []
  const add = (level: Issue['level'], message: string) => issues.push({ level, message })
  const title =
    p.seo?.title?.trim() || (p.path === '/' ? p.siteName : `${p.title ?? ''} | ${p.siteName}`)
  const desc = len(p.seo?.description)
  const layout = p.layout ?? []

  if (p.seo?.noindex) add('warning', 'Sayfa arama motorlarına kapalı (noindex).')

  if (title.length > 60)
    add('warning', `Başlık ${title.length} karakter; 60'ı aşan kısım arama sonucunda kesilir.`)
  else if (title.length < 20)
    add('warning', `Başlık kısa (${title.length} karakter); 30–60 önerilir.`)
  else add('ok', `Başlık uzunluğu iyi (${title.length}).`)

  if (!desc)
    add('error', 'Açıklama (meta description) yok; arama sonucunda rastgele metin görünür.')
  else if (desc < 70) add('warning', `Açıklama kısa (${desc} karakter); 70–160 önerilir.`)
  else if (desc > 160) add('warning', `Açıklama ${desc} karakter; 160'tan sonrası kesilir.`)
  else add('ok', `Açıklama uzunluğu iyi (${desc}).`)

  const h1 = layout.filter((b) => b.blockType === 'hero').length
  if (h1 === 0) add('warning', 'Sayfada ana başlık (Giriş bloğu, H1) yok.')
  else if (h1 > 1) add('warning', `${h1} Giriş bloğu var; sayfada tek H1 olmalı.`)

  const words = textOf(layout)
    .split(/\s+/)
    .filter((w) => /\p{L}/u.test(w)).length
  if (words < 150)
    add('warning', `İçerik az (~${words} kelime); yanıt motorları için 300+ kelime önerilir.`)

  const noAlt = missingAlt(layout)
  if (noAlt) add('error', `${noAlt} görselde alternatif metin yok.`)

  if (!layout.some((b) => b.blockType === 'faq')) {
    add('ok', 'İpucu: SSS bloğu eklemek yanıt motorlarında (AEO) görünürlüğü artırır.')
  }

  if (p.otherTitles?.some((t) => t.trim().toLowerCase() === (p.title ?? '').trim().toLowerCase())) {
    add('warning', 'Aynı başlıkta başka bir sayfa var.')
  }
  return issues
}
