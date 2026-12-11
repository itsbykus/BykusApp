import type { PayloadRequest } from 'payload'

/**
 * Değişen adresleri IndexNow'a (Bing, Yandex, Seznam...) bildirir. INDEXNOW_ENABLED=true değilse
 * (yerel, test) hiçbir şey yapmaz. Anahtar sitenin /<anahtar>.txt adresinde yayınlanır (apps/web).
 * Hata kaydı tutar, fırlatmaz: kayıt işlemi bildirim yüzünden başarısız olmasın.
 */
export const notifyIndexNow = async (req: PayloadRequest, tenant: unknown, paths: string[]) => {
  if (process.env.INDEXNOW_ENABLED !== 'true' || !tenant || paths.length === 0) return
  try {
    const [settings, domain] = await Promise.all([
      req.payload.find({
        collection: 'site-settings',
        where: { tenant: { equals: tenant } },
        depth: 0,
        limit: 1,
        overrideAccess: true,
        req,
      }),
      req.payload.find({
        collection: 'domains',
        where: { tenant: { equals: tenant } },
        sort: '-primary',
        depth: 0,
        limit: 1,
        overrideAccess: true,
        req,
      }),
    ])
    const key = settings.docs[0]?.indexNowKey
    const host = domain.docs[0]?.hostname
    if (!key || !host || host.endsWith('.localhost')) return
    const res = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host,
        key,
        keyLocation: `https://${host}/${key}.txt`,
        urlList: paths.map((p) => `https://${host}${p}`),
      }),
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok && res.status !== 202) throw new Error(`IndexNow ${res.status}`)
  } catch (err) {
    req.payload.logger.error({ err, tenant, paths }, 'IndexNow bildirimi başarısız')
  }
}
