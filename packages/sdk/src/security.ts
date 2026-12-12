// Sunucu tarafı kötüye kullanım önlemleri (platform, web, MCP ortak).

type HeaderGetter = { get(name: string): string | null }

/**
 * İstemci IP'si, güvenilen başlıktan (dağıtım ayarı `CLIENT_IP_HEADER`):
 * - varsayılan `x-forwarded-for`: bizim ters vekilin (Traefik) eklediği SON girdi; istemcinin
 *   yazdığı önceki girdiler yok sayılır.
 * - `cf-connecting-ip`: yalnızca sunucu yalnızca Cloudflare'den erişilebilirse (Faz 9 güvenlik
 *   duvarı), aksi halde taklit edilir.
 * Başlık yoksa (yerel geliştirme, Local API) null.
 */
export const clientIp = (
  headers: HeaderGetter,
  trusted = process.env.CLIENT_IP_HEADER || 'x-forwarded-for',
): string | null => {
  const value = headers.get(trusted.toLowerCase())
  return (
    (trusted.toLowerCase() === 'x-forwarded-for' ? value?.split(',').at(-1) : value)?.trim() || null
  )
}

// Sayaç sayısı tavanı. Doluysa önce süresi bitenler, sonra en eskiler düşer: kapanmak (herkesi
// reddetmek) tek saldırganın tüm siteyi kilitlemesine izin verirdi; bu kadar çok IP'si olan saldırgan
// zaten IP başına sınırın kat kat fazlasını alır.
const MAX_KEYS = 50_000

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
