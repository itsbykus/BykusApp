import type { Payload } from 'payload'
import { afterAll, afterEach, beforeAll, describe, expect, inject, it, vi } from 'vitest'
import type { Tenant } from '@/payload-types'

// Faz 9.2: Cloudflare for SaaS özel hostname senkronu (Domains kancaları).
let payload: Payload
let allowed: Tenant
let basic: Tenant

const API = 'https://api.cloudflare.com/client/v4/zones/zone/custom_hostnames'
const ok = (result: unknown) => new Response(JSON.stringify({ success: true, result }))

beforeAll(async () => {
  process.env.DATABASE_URL = inject('databaseUrl')
  process.env.PAYLOAD_SECRET = 'test-secret-only-for-tests'
  const { getPayload } = await import('payload')
  payload = await getPayload({ config: (await import('@/payload.config')).default })
  const [withCustom, without] = await Promise.all([
    payload.create({
      collection: 'plans',
      data: { name: 'Pro', slug: 'pro-92', themes: ['base'], limits: { customDomain: true } },
    }),
    payload.create({
      collection: 'plans',
      data: { name: 'Temel', slug: 'temel-92', themes: ['base'] },
    }),
  ])
  ;[allowed, basic] = await Promise.all([
    payload.create({
      collection: 'tenants',
      data: { name: 'Özel', slug: 'ozel-92', status: 'active', plan: withCustom.id },
    }),
    payload.create({
      collection: 'tenants',
      data: { name: 'Temel', slug: 'temel-92', status: 'active', plan: without.id },
    }),
  ])
  process.env.PLATFORM_DOMAIN = 'platform.test'
  process.env.CLOUDFLARE_ZONE_ID = 'zone'
  process.env.CLOUDFLARE_API_TOKEN = 'token'
})

afterEach(() => vi.unstubAllGlobals())

afterAll(() => {
  delete process.env.PLATFORM_DOMAIN
  delete process.env.CLOUDFLARE_ZONE_ID
  delete process.env.CLOUDFLARE_API_TOKEN
})

describe('özel alan adı (Cloudflare for SaaS)', () => {
  it("platform alt alan adı Cloudflare'e gitmez ve paket sınırına takılmaz", async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const d = await payload.create({
      collection: 'domains',
      data: { hostname: 'temel-92.platform.test', tenant: basic.id },
    })
    expect(fetch).not.toHaveBeenCalled()
    expect(d.cloudflareId ?? null).toBeNull()
  })

  it('paketi izin vermeyen sitede özel alan adı reddedilir', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    await expect(
      payload.create({
        collection: 'domains',
        data: { hostname: 'temel.example', tenant: basic.id },
      }),
    ).rejects.toThrow(/özel alan adına izin vermiyor/)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('oluşturur, kayıtta durumu yeniler, değişince yenisini açıp eskisini, silinince kaldırır', async () => {
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        const { hostname } = JSON.parse(init.body as string)
        return ok({ id: `cf-${hostname}`, status: 'pending', ssl: { status: 'initializing' } })
      }
      if (init?.method === 'DELETE') return ok({ id: url.split('/').pop() })
      return ok({ id: url.split('/').pop(), status: 'active', ssl: { status: 'active' } })
    })
    vi.stubGlobal('fetch', fetch)

    const d = await payload.create({
      collection: 'domains',
      data: { hostname: 'ozel.example', tenant: allowed.id },
    })
    expect(d.cloudflareId).toBe('cf-ozel.example')
    expect(d.sslStatus).toBe('pending / SSL: initializing')
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(API)
    expect(JSON.parse(init.body as string)).toEqual({
      hostname: 'ozel.example',
      ssl: { method: 'http', type: 'dv' },
    })

    fetch.mockClear()
    const refreshed = await payload.update({
      collection: 'domains',
      id: d.id,
      data: { primary: true },
    })
    expect(fetch).toHaveBeenCalledWith(`${API}/cf-ozel.example`, expect.anything())
    expect(refreshed.sslStatus).toBe('active / SSL: active')

    fetch.mockClear()
    const renamed = await payload.update({
      collection: 'domains',
      id: d.id,
      data: { hostname: 'yeni.example' },
    })
    expect(renamed.cloudflareId).toBe('cf-yeni.example')
    expect(fetch.mock.calls.map(([u, i]) => `${(i as RequestInit).method} ${u}`)).toEqual([
      `POST ${API}`,
      `DELETE ${API}/cf-ozel.example`,
    ])

    fetch.mockClear()
    await payload.delete({ collection: 'domains', id: d.id })
    expect(fetch).toHaveBeenCalledWith(
      `${API}/cf-yeni.example`,
      expect.objectContaining({ method: 'DELETE' }),
    )
  })

  it('Cloudflare hatasında alan adı kaydedilmez', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ success: false, errors: [{ code: 1406 }] }), {
            status: 409,
          }),
      ),
    )
    await expect(
      payload.create({
        collection: 'domains',
        data: { hostname: 'hata.example', tenant: allowed.id },
      }),
    ).rejects.toThrow(/Cloudflare/)
    const { totalDocs } = await payload.count({
      collection: 'domains',
      where: { hostname: { equals: 'hata.example' } },
    })
    expect(totalDocs).toBe(0)
  })
})
