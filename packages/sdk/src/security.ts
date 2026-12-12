// Sunucu tarafı kötüye kullanım önlemleri (platform, web, MCP ortak).

type HeaderGetter = { get(name: string): string | null }

/**
 * İstemci IP'si: Cloudflare'in `CF-Connecting-IP` başlığı, yoksa bizim ters vekilin (Traefik)
 * eklediği son `X-Forwarded-For` girdisi. İkisi de yoksa (yerel geliştirme, Local API) null.
 * Not: CF-Connecting-IP'ye güvenmek için sunucu yalnızca Cloudflare'den erişilebilir olmalı (Faz 9).
 */
export const clientIp = (headers: HeaderGetter): string | null =>
  headers.get('cf-connecting-ip')?.trim() ||
  headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() ||
  null

const MAX_KEYS = 10_000

/**
 * Sabit pencereli hız sınırı: anahtar başına `windowMs` içinde en çok `limit` istek. İzinliyse true.
 * shortcut: sayaç süreç belleğinde; birden çok örnek (yatay ölçek) paylaşmaz, o zaman Postgres/Redis'e taşı.
 */
export const createRateLimiter = (limit: number, windowMs: number) => {
  const hits = new Map<string, { count: number; reset: number }>()
  return (key: string, now = Date.now()): boolean => {
    const entry = hits.get(key)
    if (entry && entry.reset > now) {
      entry.count++
      return entry.count <= limit
    }
    hits.delete(key)
    if (hits.size >= MAX_KEYS) {
      for (const [k, v] of hits) if (v.reset <= now) hits.delete(k)
      // Hâlâ doluysa en eski anahtarlar düşer (Map ekleme sırasını korur): bellek sınırlı kalır.
      for (const k of hits.keys()) {
        if (hits.size < MAX_KEYS) break
        hits.delete(k)
      }
    }
    hits.set(key, { count: 1, reset: now + windowMs })
    return true
  }
}
