import { afterEach, describe, expect, it, vi } from 'vitest'
import { adminCsp } from '@/proxy'

// Faz 7.2: panel CSP'si.
describe('panel CSP', () => {
  it('betikler yalnızca nonce ile; satır içi betik, eval (üretimde) ve çerçeveleme kapalı', () => {
    const csp = adminCsp('abc123')
    const script = csp.split('; ').find((d) => d.startsWith('script-src')) ?? ''
    expect(script).toContain("'nonce-abc123'")
    expect(script).toContain("'strict-dynamic'")
    expect(script).not.toContain("'unsafe-inline'")
    expect(csp).toContain("object-src 'none'")
    expect(csp).toContain("base-uri 'self'")
    expect(csp).toContain("frame-ancestors 'self'")
  })
})

describe('hız sınırı ve Turnstile', () => {
  // Site araması sahte: aktif site 1 (sınır siteden sonra uygulanır).
  const payload = { find: async () => ({ docs: [{ tenant: { id: 1, status: 'active' } }] }) }
  const fakeReq = (body: unknown, ip: string) =>
    ({ json: async () => body, headers: new Headers({ 'x-forwarded-for': ip }), payload }) as never

  afterEach(() => {
    vi.unstubAllGlobals()
    delete process.env.TURNSTILE_SECRET_KEY
  })

  it('form: Turnstile açıkken belirteçsiz/geçersiz istek reddedilir, IP+site başına sınır', async () => {
    const { formSubmitEndpoint } = await import('@/forms')
    process.env.TURNSTILE_SECRET_KEY = 'test'
    const verify = vi.fn(async () => Response.json({ success: false }))
    vi.stubGlobal('fetch', verify)
    const body = { host: 'a.example.test', name: 'A', email: 'a@example.test', message: 'x' }
    const first = await formSubmitEndpoint.handler(fakeReq(body, '7.7.7.7'))
    expect(first.status).toBe(400)
    expect(verify).not.toHaveBeenCalled() // belirteç yok: Cloudflare'e sorulmaz
    const withToken = await formSubmitEndpoint.handler(
      fakeReq({ ...body, turnstile: 't' }, '7.7.7.7'),
    )
    expect(withToken.status).toBe(400)
    expect(verify).toHaveBeenCalledOnce()
    let status = 0
    for (let i = 0; i < 30; i++) {
      status = (await formSubmitEndpoint.handler(fakeReq(body, '7.7.7.7'))).status
    }
    expect(status).toBe(429)
    // Başka IP etkilenmez.
    expect((await formSubmitEndpoint.handler(fakeReq(body, '8.8.8.8'))).status).toBe(400)
  })

  it('giriş: IP başına sınır (Local API IP taşımaz, sınırlanmaz)', async () => {
    const { Users } = await import('@/collections/Users')
    const hook = Users.hooks?.beforeOperation?.[0]
    const run = (ip?: string) =>
      hook?.({
        args: {},
        operation: 'login',
        req: { headers: new Headers(ip ? { 'x-forwarded-for': ip } : {}) },
      } as never)
    for (let i = 0; i < 20; i++) await run('5.5.5.5')
    await expect(Promise.resolve().then(() => run('5.5.5.5'))).rejects.toThrow(/Çok fazla/)
    await expect(Promise.resolve().then(() => run())).resolves.toBeDefined()
  })
})
