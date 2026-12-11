import type { PayloadRequest } from 'payload'

const BATCH = 30 // Cloudflare: istek başına en fazla 30 URL

/**
 * Sitenin tüm alan adlarında verilen yolları Cloudflare önbelleğinden siler.
 * CLOUDFLARE_ZONE_ID / CLOUDFLARE_API_TOKEN yoksa (yerel) hiçbir şey yapmaz.
 * Hata kaydı tutar ama fırlatmaz: kayıt işlemi önbellek yüzünden başarısız olmasın.
 */
export const purgePageCache = async (req: PayloadRequest, tenant: unknown, paths: string[]) => {
  const zone = process.env.CLOUDFLARE_ZONE_ID
  const token = process.env.CLOUDFLARE_API_TOKEN
  if (!zone || !token || !tenant || paths.length === 0) return

  try {
    const domains = await req.payload.find({
      collection: 'domains',
      where: { tenant: { equals: tenant } },
      depth: 0,
      pagination: false,
      req,
    })
    const files = domains.docs.flatMap((d) => paths.map((p) => `https://${d.hostname}${p}`))
    for (let i = 0; i < files.length; i += BATCH) {
      const res = await fetch(`https://api.cloudflare.com/client/v4/zones/${zone}/purge_cache`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ files: files.slice(i, i + BATCH) }),
        signal: AbortSignal.timeout(10_000),
      })
      if (!res.ok) throw new Error(`Cloudflare purge ${res.status}: ${await res.text()}`)
    }
  } catch (err) {
    req.payload.logger.error({ err, tenant, paths }, 'Önbellek temizlenemedi')
  }
}
