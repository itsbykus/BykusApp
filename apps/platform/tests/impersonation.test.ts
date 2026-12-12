import { createLocalReq, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import { generateEndpoint } from '@/collections/ApiKeys'
import {
  createImpersonationToken,
  exitImpersonationEndpoint,
  IMPERSONATE_COOKIE,
  impersonateEndpoint,
  verifyImpersonationToken,
} from '@/impersonation'
import type { Tenant, User } from '@/payload-types'
import { totpSetupEndpoint } from '@/totp'

// Faz 8.2: süper yönetici müşteri hesabına girer (denetim kaydıyla).
let payload: Payload
let superadmin: User
let otherAdmin: User
let owner: User
let tenant: Tenant
let adminToken: string

const PASSWORD = 'Test-12345!'
const as = (user: User) => ({ ...user, collection: 'users' as const })

const auth = (cookies: Record<string, string>) =>
  payload.auth({
    headers: new Headers({
      cookie: Object.entries(cookies)
        .map(([k, v]) => `${k}=${v}`)
        .join('; '),
    }),
  })

const callAs = async (
  endpoint: typeof impersonateEndpoint,
  user: unknown,
  params: Record<string, string> = {},
) => {
  const req = await createLocalReq({ user: user as never }, payload)
  Object.assign(req, { routeParams: params, json: async () => ({}) })
  return endpoint.handler(req)
}

beforeAll(async () => {
  process.env.DATABASE_URL = inject('databaseUrl')
  process.env.PAYLOAD_SECRET = 'test-secret-only-for-tests'
  const { getPayload } = await import('payload')
  payload = await getPayload({ config: (await import('@/payload.config')).default })
  tenant = await payload.create({
    collection: 'tenants',
    data: { name: 'Giriş Firma', slug: 'giris-firma', status: 'active' },
  })
  superadmin = await payload.create({
    collection: 'users',
    data: { email: 'sa-imp@example.test', password: PASSWORD, roles: ['superadmin'] },
  })
  otherAdmin = await payload.create({
    collection: 'users',
    data: { email: 'sa2-imp@example.test', password: PASSWORD, roles: ['superadmin'] },
  })
  owner = await payload.create({
    collection: 'users',
    data: {
      email: 'owner-imp@example.test',
      password: PASSWORD,
      roles: ['user'],
      tenants: [{ tenant: tenant.id, roles: ['owner'] }],
    },
  })
  adminToken = (
    await payload.login({
      collection: 'users',
      data: { email: superadmin.email, password: PASSWORD },
    })
  ).token as string
})

afterAll(async () => {
  await payload?.destroy()
})

describe('giriş belirteci', () => {
  it('imzalı ve süreli; değiştirilemez', () => {
    const s = 'gizli'
    const t = createImpersonationToken(s, 5, 1, 0)
    expect(verifyImpersonationToken(s, t, 1000)).toEqual({ target: 5, by: 1 })
    expect(verifyImpersonationToken(s, t, 3601_000)).toBeNull()
    expect(verifyImpersonationToken(s, t.replace(/^5\./, '6.'), 1000)).toBeNull()
    expect(verifyImpersonationToken('baska', t, 1000)).toBeNull()
  })
})

describe('strateji', () => {
  it('süper yöneticinin geçerli oturumuyla hedef kullanıcı olunur', async () => {
    const imp = createImpersonationToken(payload.secret, owner.id, superadmin.id)
    const { user } = await auth({ 'payload-token': adminToken, [IMPERSONATE_COOKIE]: imp })
    expect(user?.email).toBe(owner.email)
    expect((user as unknown as { impersonatedBy: number }).impersonatedBy).toBe(superadmin.id)
  })

  it('oturum yoksa, başkasının belirteciyse ya da hedef süper yöneticiyse geçmez', async () => {
    const imp = createImpersonationToken(payload.secret, owner.id, superadmin.id)
    expect((await auth({ [IMPERSONATE_COOKIE]: imp })).user).toBeNull()
    // Belirteç başka süper yöneticiye ait: kendi oturumuyla devam eder.
    const foreign = createImpersonationToken(payload.secret, owner.id, otherAdmin.id)
    const self = await auth({ 'payload-token': adminToken, [IMPERSONATE_COOKIE]: foreign })
    expect(self.user?.email).toBe(superadmin.email)
    const toAdmin = createImpersonationToken(payload.secret, otherAdmin.id, superadmin.id)
    const blocked = await auth({ 'payload-token': adminToken, [IMPERSONATE_COOKIE]: toAdmin })
    expect(blocked.user?.email).toBe(superadmin.email)
  })
})

describe('uç noktalar ve denetim', () => {
  it('yalnızca süper yönetici, yalnızca süper yönetici olmayan hesaba; başlangıç kaydedilir', async () => {
    expect((await callAs(impersonateEndpoint, as(owner), { id: String(owner.id) })).status).toBe(
      403,
    )
    expect(
      (await callAs(impersonateEndpoint, as(superadmin), { id: String(otherAdmin.id) })).status,
    ).toBe(403)
    const res = await callAs(impersonateEndpoint, as(superadmin), { id: String(owner.id) })
    expect(res.status).toBe(200)
    expect(res.headers.get('set-cookie')).toMatch(/bykus-impersonate=.+HttpOnly; SameSite=Lax/)
    const log = await payload.find({
      collection: 'audit-logs',
      where: { action: { equals: 'impersonate-start' }, docId: { equals: String(owner.id) } },
    })
    expect(log.totalDocs).toBe(1)
  })

  it('giriş sırasında yapılan değişiklik asıl kullanıcıyla kaydedilir', async () => {
    const imp = createImpersonationToken(payload.secret, owner.id, superadmin.id)
    const { user } = await auth({ 'payload-token': adminToken, [IMPERSONATE_COOKIE]: imp })
    const page = await payload.create({
      collection: 'pages',
      data: { tenant: tenant.id, title: 'Destek düzeltmesi', path: '/destek' },
      user: user as never,
      overrideAccess: false,
    })
    const log = await payload.find({
      collection: 'audit-logs',
      where: { targetCollection: { equals: 'pages' }, docId: { equals: String(page.id) } },
      depth: 0,
    })
    expect(log.docs[0]).toMatchObject({ user: owner.id, impersonatedBy: superadmin.id })
    const end = await callAs(exitImpersonationEndpoint, user)
    expect(end.headers.get('set-cookie')).toContain('Max-Age=0')
  })

  it('giriş modunda kalıcı kimlik bilgisi üretilemez', async () => {
    const imp = createImpersonationToken(payload.secret, owner.id, superadmin.id)
    const { user } = await auth({ 'payload-token': adminToken, [IMPERSONATE_COOKIE]: imp })
    await expect(
      payload.update({
        collection: 'users',
        id: owner.id,
        data: { password: 'Yeni-12345!' },
        user: user as never,
        overrideAccess: false,
      }),
    ).rejects.toThrow(/girmişken/)
    expect((await callAs(totpSetupEndpoint, user)).status).toBe(403)
    const key = await payload.create({
      collection: 'api-keys',
      data: { name: 'x', tenant: tenant.id, scopes: ['content:read'], user: owner.id },
    })
    expect((await callAs(generateEndpoint, user, { id: String(key.id) })).status).toBe(403)
  })
})
