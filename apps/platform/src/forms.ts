import { clientIp, createRateLimiter } from '@bykus/sdk'
import { type Endpoint, ValidationError } from 'payload'
import { activeTenantByHost, json, normalizeHost } from './render'
import { verifyTurnstile } from './turnstile'

// Sitelerdeki iletişim formu (apps/web /api/form üzerinden):
//   POST /api/forms/submit  { host, path, name, email, phone?, message, website, turnstile? }
// `website` bal küpü: botlar doldurur, insanlar görmez. Doluysa kaydetmeden başarı döner.
// Uç nokta herkese açık (web'i atlayıp doğrudan çağrılabilir): sınır ve Turnstile burada da uygulanır.
// Web üzerinden gelen istekler web sunucusunun IP'siyle gelir: sınır IP + site (kimliği) başına;
// rastgele host yeni sayaç açamaz (önce site bulunur).

const allowSubmit = createRateLimiter(30, 10 * 60_000)

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export const formSubmitEndpoint: Endpoint = {
  path: '/forms/submit',
  method: 'post',
  handler: async (req) => {
    const body = (await req.json?.().catch(() => null)) as Record<string, unknown> | null
    if (!body || typeof body !== 'object') return json(400, { error: 'Geçersiz istek' })
    if (str(body.website, 200)) return json(201, { ok: true })
    const tenant = await activeTenantByHost(req, normalizeHost(str(body.host, 253)))
    if (!tenant) return json(404, { error: 'Site bulunamadı' })
    if (!allowSubmit(`${clientIp(req.headers) ?? 'yerel'}:${tenant.id}`)) {
      return json(429, { error: 'Çok fazla istek. Biraz sonra deneyin.' })
    }
    if (!(await verifyTurnstile(body.turnstile))) {
      return json(400, { error: 'Doğrulama başarısız', fields: ['turnstile'] })
    }

    try {
      await req.payload.create({
        collection: 'form-submissions',
        data: {
          tenant: tenant.id,
          // Uzun değerler kesilmez, doğrulamada reddedilir (maxLength).
          name: str(body.name, 10_000),
          email: str(body.email, 10_000),
          phone: str(body.phone, 10_000) || undefined,
          message: str(body.message, 100_000),
          path: str(body.path, 200) || '/',
          status: 'new',
        },
        overrideAccess: true,
        req,
      })
    } catch (err) {
      if (err instanceof ValidationError) {
        return json(400, {
          error: 'Eksik ya da hatalı alan',
          fields: err.data.errors.map((e) => e.path),
        })
      }
      throw err
    }
    return json(201, { ok: true })
  },
}
