import { createHmac, timingSafeEqual } from 'node:crypto'

// Taslak önizleme bağlantısı: `<sayfaId>.<bitiş>.<imza>`. Renderer belirteci olduğu gibi platforma iletir;
// doğrulama yalnızca platformda (sır web'e gitmez).
const TTL_SECONDS = 2 * 60 * 60

const sign = (secret: string, body: string) =>
  createHmac('sha256', secret).update(`preview:${body}`).digest('base64url')

export const createPreviewToken = (secret: string, pageId: number | string, now = Date.now()) => {
  const body = `${pageId}.${Math.floor(now / 1000) + TTL_SECONDS}`
  return `${body}.${sign(secret, body)}`
}

/** Geçerliyse sayfa kimliğini, değilse null döner. */
export const verifyPreviewToken = (secret: string, token: string, now = Date.now()) => {
  const [id, exp, mac] = token.split('.')
  if (!id || !exp || !mac) return null
  const expected = Buffer.from(sign(secret, `${id}.${exp}`))
  const given = Buffer.from(mac)
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
  if (Number(exp) * 1000 < now) return null
  return id
}
