import { createLocalReq, type Endpoint, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import type { User } from '@/payload-types'
import {
  base32Decode,
  base32Encode,
  hotp,
  openSecret,
  sealSecret,
  totpDisableEndpoint,
  totpEnableEndpoint,
  totpSetupEndpoint,
  verifyTotp,
} from '@/totp'

// Faz 7.1: iki adımlı doğrulama (TOTP).
let payload: Payload
let admin: User
let alice: User

const PASSWORD = 'Test-12345!'
const as = (user: User) => ({ ...user, collection: 'users' as const })
const step = () => Math.floor(Date.now() / 30_000)
const codeAt = (secret: string, s: number) => hotp(base32Decode(secret), s)

const call = async (endpoint: Endpoint, user: User | null, body: unknown = {}) => {
  // Gerçek istekte req.user veritabanından gelir: güncel hali.
  const fresh = user && (await payload.findByID({ collection: 'users', id: user.id }))
  const req = await createLocalReq(fresh ? { user: as(fresh) } : {}, payload)
  Object.assign(req, { json: async () => body })
  const res = await endpoint.handler(req)
  return { status: res.status, body: await res.json() }
}

const login = (email: string, totp?: string) =>
  payload.login({
    collection: 'users',
    data: { email, password: PASSWORD },
    req: { data: totp === undefined ? {} : { totp } },
  })

const stored = (user: User) =>
  payload.findByID({ collection: 'users', id: user.id, showHiddenFields: true })

describe('TOTP', () => {
  it('RFC 6238 test vektörü (SHA-1, T=59 sn)', () => {
    expect(hotp(Buffer.from('12345678901234567890'), 1, 8)).toBe('94287082')
    expect(hotp(Buffer.from('12345678901234567890'), 37037036, 8)).toBe('07081804')
  })

  it('base32 gidiş-dönüş; ±1 adım kabul, tekrar kullanılan kod red', () => {
    const raw = Buffer.from('12345678901234567890')
    const secret = base32Encode(raw)
    expect(secret).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')
    expect(base32Decode(secret).equals(raw)).toBe(true)
    const now = 1_700_000_000_000
    const t = Math.floor(now / 30_000)
    expect(verifyTotp(secret, hotp(raw, t - 1), -1, now)).toBe(t - 1)
    expect(verifyTotp(secret, hotp(raw, t + 2), -1, now)).toBeNull()
    expect(verifyTotp(secret, hotp(raw, t), t, now)).toBeNull()
    expect(verifyTotp(secret, 'abcdef', -1, now)).toBeNull()
  })

  it('gizli anahtar şifreli saklanır', () => {
    process.env.PAYLOAD_SECRET ??= 'test-secret-only-for-tests'
    const sealed = sealSecret('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')
    expect(sealed).not.toContain('GEZDGNBV')
    expect(openSecret(sealed)).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')
  })
})

describe('2FA akışı', () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = inject('databaseUrl')
    process.env.PAYLOAD_SECRET = 'test-secret-only-for-tests'
    const { getPayload } = await import('payload')
    payload = await getPayload({ config: (await import('@/payload.config')).default })
    admin = await payload.create({
      collection: 'users',
      data: { email: 'admin-2fa@example.test', password: PASSWORD, roles: ['superadmin'] },
    })
    alice = await payload.create({
      collection: 'users',
      data: { email: 'alice-2fa@example.test', password: PASSWORD, roles: ['user'] },
    })
  })

  afterAll(async () => {
    await payload?.destroy()
  })

  let secret = ''
  let usedCode = ''

  it('kurulum kod doğrulanmadan bir şey kaydetmez', async () => {
    expect((await call(totpSetupEndpoint, null)).status).toBe(401)
    const setup = await call(totpSetupEndpoint, alice)
    expect(setup.status).toBe(200)
    expect(setup.body.uri).toContain('otpauth://totp/')
    expect(setup.body.qr).toContain('<svg')
    secret = setup.body.secret
    expect((await call(totpEnableEndpoint, alice, { secret, code: '000000' })).status).toBe(400)
    expect((await stored(alice)).totpEnabled).toBe(false)
    expect((await login(alice.email)).token).toBeTruthy()
  })

  it('etkinleştirince girişte kod şart; kod tekrar kullanılamaz', async () => {
    const enable = await call(totpEnableEndpoint, alice, { secret, code: codeAt(secret, step()) })
    expect(enable.status).toBe(200)
    const doc = await stored(alice)
    expect(doc.totpEnabled).toBe(true)
    expect(doc.totpSecret).not.toContain(secret)

    await expect(login(alice.email)).rejects.toThrow(/doğrulama/i)
    await expect(login(alice.email, '000000')).rejects.toThrow(/hatalı/)
    // Etkinleştirmede kullanılan adım geçti: sonraki adımın kodu (saat kayması payı) geçerli.
    const next = codeAt(secret, step() + 1)
    usedCode = next
    expect((await login(alice.email, next)).token).toBeTruthy()
    await expect(login(alice.email, next)).rejects.toThrow(/hatalı/)
  })

  it('kullanıcı 2FA alanlarını istekle değiştiremez, gizli anahtarı okuyamaz', async () => {
    await payload.update({
      collection: 'users',
      id: alice.id,
      data: { totpEnabled: false, totpSecret: 'X' } as Partial<User>,
      user: as(alice),
      overrideAccess: false,
    })
    const doc = await stored(alice)
    expect(doc.totpEnabled).toBe(true)
    expect(doc.totpSecret).not.toBe('X')
    const self = await payload.findByID({
      collection: 'users',
      id: alice.id,
      user: as(alice),
      overrideAccess: false,
    })
    expect(self.totpEnabled).toBe(true)
    expect(self.totpSecret).toBeUndefined()
    expect((await call(totpSetupEndpoint, alice)).status).toBe(409)
    // Açıkken anahtar değiştirilemez (çalınan oturum 2FA'yı ele geçiremez).
    const other = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
    const swap = await call(totpEnableEndpoint, alice, {
      secret: other,
      code: codeAt(other, step()),
    })
    expect(swap.status).toBe(409)
  })

  it('kapatmak geçerli kod ister', async () => {
    expect((await call(totpDisableEndpoint, alice, { code: '000000' })).status).toBe(400)
    // Girişte kullanılan kod kapatmada da geçmez.
    expect((await call(totpDisableEndpoint, alice, { code: usedCode })).status).toBe(400)
  })

  it('süper yönetici kapatınca anahtar silinir ve kodsuz giriş açılır', async () => {
    await payload.update({
      collection: 'users',
      id: alice.id,
      data: { totpEnabled: false },
      user: as(admin),
      overrideAccess: false,
    })
    const doc = await stored(alice)
    expect(doc.totpEnabled).toBe(false)
    expect(doc.totpSecret).toBeNull()
    expect((await login(alice.email)).token).toBeTruthy()
    // Anahtarsız yeniden açılamaz.
    await payload.update({
      collection: 'users',
      id: alice.id,
      data: { totpEnabled: true },
      user: as(admin),
      overrideAccess: false,
    })
    expect((await stored(alice)).totpEnabled).toBe(false)
  })

  it('hatalı giriş kodu deneme sayacını artırır (REST afterError)', async () => {
    const { Users } = await import('@/collections/Users')
    const setup = await call(totpSetupEndpoint, admin)
    const s = setup.body.secret as string
    await call(totpEnableEndpoint, admin, { secret: s, code: codeAt(s, step()) })
    const context: Record<string, unknown> = {}
    await expect(
      payload.login({
        collection: 'users',
        data: { email: admin.email, password: PASSWORD },
        context,
        req: { data: { totp: '000000' } },
      }),
    ).rejects.toThrow(/hatalı/)
    const req = await createLocalReq({ context }, payload)
    for (const hook of Users.hooks?.afterError ?? []) {
      await hook({
        req,
        context,
        collection: payload.collections.users.config,
        error: new Error('x'),
        result: undefined,
      })
    }
    const raw = await payload.db.findOne<{ id: number; loginAttempts?: number }>({
      collection: 'users',
      where: { id: { equals: admin.id } },
    })
    expect(raw?.loginAttempts).toBe(1)
  })

  it('kapatmada hatalı kod seli kilidi atlayamaz', async () => {
    const results = await Promise.all(
      Array.from({ length: 12 }, () => call(totpDisableEndpoint, admin, { code: '000000' })),
    )
    const statuses = results.map((r) => r.status)
    // En çok maxLoginAttempts (5) deneme koda ulaşır; gerisi 429.
    expect(statuses.filter((s) => s === 400).length).toBeLessThanOrEqual(4)
    expect(statuses).toContain(429)
    await expect(login(admin.email)).rejects.toThrow()
    await payload.db.updateOne({
      collection: 'users',
      id: admin.id,
      data: { loginAttempts: 0, lockUntil: null },
    })
  })

  it('kullanıcı kendi koduyla kapatır', async () => {
    const setup = await call(totpSetupEndpoint, alice)
    const s = setup.body.secret as string
    await call(totpEnableEndpoint, alice, { secret: s, code: codeAt(s, step()) })
    const off = await call(totpDisableEndpoint, alice, { code: codeAt(s, step() + 1) })
    expect(off.status).toBe(200)
    expect((await stored(alice)).totpSecret).toBeNull()
  })
})
