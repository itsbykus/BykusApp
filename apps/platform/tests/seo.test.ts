import { createLocalReq, type Endpoint, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest'
import { ogEndpoint, wrap } from '@/og'
import type { Tenant } from '@/payload-types'
import { renderEndpoint, siteIndexEndpoint } from '@/render'

// Faz 6: SEO verisi, içerik haritası, yönlendirme, 404 kaydı, site dizini, OG görseli, IndexNow.
let payload: Payload
let tenant: Tenant

const call = async (endpoint: Endpoint, query: Record<string, string>) => {
  const req = await createLocalReq({}, payload)
  Object.assign(req, { url: `http://platform.test/api/x?${new URLSearchParams(query)}` })
  return endpoint.handler(req)
}
const render = async (path: string) => {
  const res = await call(renderEndpoint, { host: 's.example.test', path })
  return { status: res.status, body: await res.json() }
}
const page = (data: Record<string, unknown>) =>
  payload.create({
    collection: 'pages',
    data: { tenant: tenant.id, _status: 'published', ...data } as never,
  })

beforeAll(async () => {
  process.env.DATABASE_URL = inject('databaseUrl')
  process.env.PAYLOAD_SECRET = 'test-secret-only-for-tests'
  const { getPayload } = await import('payload')
  payload = await getPayload({ config: (await import('@/payload.config')).default })
  tenant = await payload.create({
    collection: 'tenants',
    data: { name: 'S Firma', slug: 's-firma', status: 'active' },
  })
  await payload.create({
    collection: 'domains',
    data: { hostname: 'www.s.example.test', tenant: tenant.id },
  })
  await payload.create({
    collection: 'domains',
    data: { hostname: 's.example.test', tenant: tenant.id, primary: true },
  })
  await page({ title: 'Ana sayfa', path: '/' })
  await page({ title: 'Hizmetler', path: '/hizmetler' })
  await page({
    title: 'Web tasarım',
    path: '/hizmetler/web',
    seo: { title: 'Web tasarım hizmeti', description: 'Hızlı siteler.', type: 'article' },
  })
  await page({ title: 'Gizli', path: '/gizli', seo: { noindex: true } })
  await page({ title: 'Taslak', path: '/taslak', _status: 'draft' })
})

afterAll(async () => {
  vi.unstubAllGlobals()
  delete process.env.INDEXNOW_ENABLED
  await payload?.destroy()
})

describe('render SEO verisi', () => {
  it('SEO alanları, birincil alan adı ve içerik haritası', async () => {
    const { body } = await render('/hizmetler/web')
    expect(body.site.primaryHost).toBe('s.example.test')
    expect(body.page.seo).toMatchObject({
      title: 'Web tasarım hizmeti',
      description: 'Hızlı siteler.',
      type: 'article',
      noindex: false,
    })
    expect(body.page.breadcrumbs).toEqual([
      { name: 'Ana sayfa', path: '/' },
      { name: 'Hizmetler', path: '/hizmetler' },
      { name: 'Web tasarım', path: '/hizmetler/web' },
    ])
  })

  it('ayarlar kaydedilince IndexNow anahtarı üretilir ve işletme bilgisi döner', async () => {
    await payload.create({
      collection: 'site-settings',
      data: {
        tenant: tenant.id,
        business: {
          type: 'LocalBusiness',
          phone: '+90 000',
          address: { city: 'İstanbul' },
          sameAs: [{ url: 'https://instagram.com/s' }],
        },
      },
    })
    const { body } = await render('/')
    expect(body.site.indexNowKey).toMatch(/^[0-9a-f]{32}$/)
    expect(body.site.business).toMatchObject({
      type: 'LocalBusiness',
      phone: '+90 000',
      sameAs: ['https://instagram.com/s'],
    })
  })
})

describe('yönlendirme ve 404', () => {
  it('sayfa yoksa yönlendirme döner; sondaki / kırpılır; güvensiz hedef reddedilir', async () => {
    await payload.create({
      collection: 'redirects',
      data: { tenant: tenant.id, from: '/eski-hizmet/', to: '/hizmetler', type: '301' },
    })
    const { status, body } = await render('/eski-hizmet')
    expect(status).toBe(200)
    expect(body.redirect).toEqual({ to: '/hizmetler', status: 301 })
    await expect(
      payload.create({
        collection: 'redirects',
        data: { tenant: tenant.id, from: '/x', to: 'javascript:alert(1)', type: '301' },
      }),
    ).rejects.toThrow()
    await expect(
      payload.create({
        collection: 'redirects',
        data: { tenant: tenant.id, from: '/eski-hizmet', to: '/a', type: '302' },
      }),
    ).rejects.toThrow(/Eski yol/)
  })

  it('bulunamayan yol sayılır', async () => {
    await render('/yok-boyle')
    await render('/yok-boyle')
    const logs = await payload.find({
      collection: 'not-found',
      where: { tenant: { equals: tenant.id } },
    })
    expect(logs.docs).toEqual([expect.objectContaining({ path: '/yok-boyle', hits: 2 })])
  })
})

describe('site dizini', () => {
  it('yalnızca yayındaki ve indekslenebilir sayfalar', async () => {
    const res = await call(siteIndexEndpoint, { host: 'www.s.example.test' })
    const body = await res.json()
    expect(body.site).toMatchObject({ name: 'S Firma', primaryHost: 's.example.test' })
    expect(body.pages.map((p: { path: string }) => p.path)).toEqual([
      '/',
      '/hizmetler',
      '/hizmetler/web',
    ])
    expect(body.pages[2].description).toBe('Hızlı siteler.')
  })
})

describe('OG görseli', () => {
  it('PNG üretir, önbelleklenir', async () => {
    const res = await call(ogEndpoint, { host: 's.example.test', path: '/hizmetler' })
    expect(res.headers.get('content-type')).toBe('image/png')
    expect(res.headers.get('cache-control')).toContain('max-age=86400')
    const bytes = new Uint8Array(await res.arrayBuffer())
    expect([...bytes.slice(1, 4)].map((b) => String.fromCharCode(b)).join('')).toBe('PNG')
    expect((await call(ogEndpoint, { host: 'yok.example.test' })).status).toBe(404)
  })

  it('uzun başlık satırlara bölünür ve kesilir', () => {
    expect(wrap('bir iki üç dört beş altı', 9, 2)).toEqual(['bir iki', 'üç dört…'])
  })
})

describe('IndexNow', () => {
  it('yayınlanınca birincil alan adıyla bildirir', async () => {
    process.env.INDEXNOW_ENABLED = 'true'
    const fetch = vi.fn(async () => new Response(null, { status: 202 }))
    vi.stubGlobal('fetch', fetch)
    try {
      await page({ title: 'Yeni', path: '/yeni' })
      const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
      expect(url).toBe('https://api.indexnow.org/indexnow')
      const body = JSON.parse(init.body as string)
      expect(body).toMatchObject({
        host: 's.example.test',
        urlList: ['https://s.example.test/yeni'],
      })
      expect(body.keyLocation).toBe(`https://s.example.test/${body.key}.txt`)
    } finally {
      delete process.env.INDEXNOW_ENABLED
      vi.unstubAllGlobals()
    }
  })
})
