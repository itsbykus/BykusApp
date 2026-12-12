// Cloudflare Turnstile: TURNSTILE_SECRET_KEY tanımlıysa doğrulama zorunlu, değilse kapalı (yerel, test).

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'

export const turnstileEnabled = () => Boolean(process.env.TURNSTILE_SECRET_KEY)

/** Belirteç tek kullanımlıktır; Cloudflare'e ulaşılamazsa reddedilir. */
export const verifyTurnstile = async (token: unknown, ip?: string | null): Promise<boolean> => {
  const secret = process.env.TURNSTILE_SECRET_KEY
  if (!secret) return true
  if (typeof token !== 'string' || !token || token.length > 2048) return false
  const body = new URLSearchParams({ secret, response: token })
  if (ip) body.set('remoteip', ip)
  const res = await fetch(VERIFY_URL, {
    method: 'POST',
    body,
    signal: AbortSignal.timeout(5_000),
  }).catch(() => null)
  const data = (await res?.json().catch(() => null)) as { success?: boolean } | null
  return data?.success === true
}
