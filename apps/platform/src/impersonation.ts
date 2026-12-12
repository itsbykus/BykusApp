import { createHmac, timingSafeEqual } from 'node:crypto'
import { type AuthStrategy, type Endpoint, JWTAuthentication, type PayloadRequest } from 'payload'
import { isSuperAdmin } from './access'
import { writeAudit } from './collections/AuditLogs'
import type { User } from './payload-types'

// Süper yönetici bir müşteri hesabı olarak panele girer ("gir" / impersonate).
// - Ayrı, imzalı, kısa ömürlü çerez: `<hedef>.<süperYönetici>.<bitiş>.<imza>`.
// - Strateji, süper yöneticinin kendi oturumu (payload-token) hâlâ geçerliyse çalışır: çıkış yapınca ya
//   da oturum bitince "giriş" de biter. Süper yönetici hesabına girilemez.
// - Başlangıç/bitiş ve bu sırada yapılan her değişiklik denetim kaydında `impersonatedBy` ile görünür.

export const IMPERSONATE_COOKIE = 'bykus-impersonate'
const TTL_SECONDS = 60 * 60

const sign = (secret: string, body: string) =>
  createHmac('sha256', secret).update(`impersonate:${body}`).digest('base64url')

export const createImpersonationToken = (
  secret: string,
  target: number,
  by: number,
  now = Date.now(),
) => {
  const body = `${target}.${by}.${Math.floor(now / 1000) + TTL_SECONDS}`
  return `${body}.${sign(secret, body)}`
}

export const verifyImpersonationToken = (secret: string, token: string, now = Date.now()) => {
  const [target, by, exp, mac] = token.split('.')
  if (!target || !by || !exp || !mac) return null
  const expected = Buffer.from(sign(secret, `${target}.${by}.${exp}`))
  const given = Buffer.from(mac)
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
  if (Number(exp) * 1000 < now) return null
  return { target: Number(target), by: Number(by) }
}

const cookieOf = (headers: Headers) =>
  headers
    .get('cookie')
    ?.split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${IMPERSONATE_COOKIE}=`))
    ?.slice(IMPERSONATE_COOKIE.length + 1)

const cookie = (value: string, maxAge: number) =>
  [
    `${IMPERSONATE_COOKIE}=${value}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
    ...(process.env.PLATFORM_URL?.startsWith('https://') ? ['Secure'] : []),
  ].join('; ')

export type ImpersonatedUser = User & {
  collection: 'users'
  _strategy: 'impersonation'
  impersonatedBy: number
}

export const impersonationStrategy: AuthStrategy = {
  name: 'impersonation',
  authenticate: async (args) => {
    const token = cookieOf(args.headers)
    const claim = token && verifyImpersonationToken(args.payload.secret, token)
    if (!claim) return { user: null }
    const real = await JWTAuthentication(args)
    if (!real.user || real.user.id !== claim.by || !isSuperAdmin(real.user as User)) {
      return { user: null }
    }
    const target = await args.payload
      .findByID({ collection: 'users', id: claim.target, depth: 0, overrideAccess: true })
      .catch(() => null)
    if (!target || isSuperAdmin(target)) return { user: null }
    const user: ImpersonatedUser = {
      ...target,
      collection: 'users',
      _strategy: 'impersonation',
      impersonatedBy: claim.by,
    }
    return { user }
  },
}

const json = (body: unknown, status: number, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } })

const impersonator = (req: PayloadRequest) =>
  (req.user as Partial<ImpersonatedUser> | null)?.impersonatedBy

/**
 * Giriş modunda kalıcı kimlik bilgisi üretilemez (API anahtarı, 2FA, şifre/e-posta): giriş bitince
 * müşteri adına erişim kalmasın.
 */
export const isImpersonating = (req: PayloadRequest) => Boolean(impersonator(req))
export const IMPERSONATION_DENIED = 'Başka kullanıcı olarak girmişken bu işlem yapılamaz.'

/** POST /api/users/:id/impersonate: süper yönetici, süper yönetici olmayan hesaba girer. */
export const impersonateEndpoint: Endpoint = {
  path: '/:id/impersonate',
  method: 'post',
  handler: async (req) => {
    if (!isSuperAdmin(req.user) || impersonator(req)) {
      return json({ error: 'Yalnızca süper yönetici' }, 403)
    }
    const id = Number(req.routeParams?.id)
    const target = await req.payload
      .findByID({ collection: 'users', id, depth: 0, overrideAccess: true, req })
      .catch(() => null)
    if (!target) return json({ error: 'Kullanıcı bulunamadı' }, 404)
    if (isSuperAdmin(target)) return json({ error: 'Süper yönetici hesabına girilemez' }, 403)
    const by = req.user?.id as number
    await writeAudit(req, 'impersonate-start', 'users', { id: target.id })
    return json({ ok: true }, 200, {
      'Set-Cookie': cookie(
        createImpersonationToken(req.payload.secret, target.id, by),
        TTL_SECONDS,
      ),
    })
  },
}

/** POST /api/users/impersonate/exit: girişi bitirir (süper yönetici kendi hesabına döner). */
export const exitImpersonationEndpoint: Endpoint = {
  path: '/impersonate/exit',
  method: 'post',
  handler: async (req) => {
    if (impersonator(req) && req.user) {
      await writeAudit(req, 'impersonate-end', 'users', { id: req.user.id })
    }
    return json({ ok: true }, 200, { 'Set-Cookie': cookie('', 0) })
  },
}

/** GET /api/users/impersonate/status → { impersonating, email } (panel şeridi için). */
export const impersonationStatusEndpoint: Endpoint = {
  path: '/impersonate/status',
  method: 'get',
  handler: async (req) =>
    json({ impersonating: Boolean(impersonator(req)), email: req.user?.email ?? null }, 200),
}
