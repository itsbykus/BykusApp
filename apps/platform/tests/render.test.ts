import { createLocalReq, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest'
import { Pages } from '@/collections/Pages'
import type { Media, Page, Tenant, User } from '@/payload-types'
import { createPreviewToken, verifyPreviewToken } from '@/preview'
import { allowedBlocks, renderEndpoint, richTextToHtml } from '@/render'

let payload: Payload
let tenantC: Tenant
let tenantD: Tenant
let ownerD: User
let mediaD: Media
let home: Page

const as = (user: User) => ({ ...user, collection: 'users' as const })

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
)

const render = async (query: Record<string, string>) => {
  const req = await createLocalReq({}, payload)
  // Endpoint gerçek istekte URL'yi req.url'den okur; testte yerel isteğe eklenir.
  Object.assign(req, { url: `http://platform.test/api/render?${new URLSearchParams(query)}` })
  const res = await renderEndpoint.handler(req)
  return { status: res.status, body: await res.json(), cache: res.headers.get('cache-control') }
}

beforeAll(async () => {
  process.env.DATABASE_URL = inject('databaseUrl')
  process.env.PAYLOAD_SECRET = 'test-secret-only-for-tests'
  const { getPayload } = await import('payload')
  payload = await getPayload({ config: (await import('@/payload.config')).default })

  tenantC = await payload.create({
    collection: 'tenants',
    data: { name: 'C Firma', slug: 'c-firma', status: 'active' },
  })
  tenantD = await payload.create({
    collection: 'tenants',
    data: { name: 'D Firma', slug: 'd-firma', status: 'active' },
  })
  ownerD = await payload.create({
    collection: 'users',
    data: {
      email: 'd@example.test',
      password: 'Test-12345!',
      roles: ['user'],
      tenants: [{ tenant: tenantD.id, roles: ['owner'] }],
    },
  })
  await payload.create({
    collection: 'domains',
    data: { hostname: 'c.example.test', tenant: tenantC.id, primary: true },
  })
  await payload.create({
    collection: 'domains',
    data: { hostname: 'www.c.example.test', tenant: tenantC.id },
  })
  await payload.create({
    collection: 'domains',
    data: { hostname: 'd.example.test', tenant: tenantD.id },
  })
  mediaD = await payload.create({
    collection: 'media',
    data: { alt: 'D görseli', tenant: tenantD.id },
    file: { data: PNG, mimetype: 'image/png', name: 'd.png', size: PNG.length },
  })

  home = await payload.create({
    collection: 'pages',
    data: {
      tenant: tenantC.id,
      title: 'Ana sayfa',
      path: '/',
      _status: 'published',
      layout: [{ blockType: 'hero', heading: 'Merhaba C' }],
    },
  })
  await payload.create({
    collection: 'pages',
    data: { tenant: tenantC.id, title: 'Taslak', path: '/taslak', _status: 'draft' },
  })
})

afterAll(async () => {
  vi.unstubAllGlobals()
  await payload?.destroy()
})

describe('/api/render', () => {
  it('yayındaki sayfayı alan adına göre döner, önbelleklenmez', async () => {
    const res = await render({ host: 'C.Example.Test.', path: '/' })
    expect(res.status).toBe(200)
    expect(res.cache).toBe('no-store')
    expect(res.body.site).toMatchObject({
      primaryHost: 'c.example.test',
      name: 'C Firma',
      theme: 'base',
      description: null,
      logo: null,
      menus: { header: [], footer: [] },
    })
    expect(res.body.page.layout[0]).toMatchObject({ blockType: 'hero', heading: 'Merhaba C' })
    expect(res.body.page.draft).toBe(false)
  })

  it('bilinmeyen alan adı ve eksik host', async () => {
    expect((await render({ host: 'yok.example.test' })).status).toBe(404)
    expect((await render({})).status).toBe(400)
  })

  it('yalnız taslak sayfa 404 (site bilgisiyle)', async () => {
    const res = await render({ host: 'c.example.test', path: '/taslak' })
    expect(res.status).toBe(404)
    expect(res.body.site.name).toBe('C Firma')
    expect(res.body.page).toBeNull()
  })

  it('yayındaki sayfanın kaydedilmemiş taslağı ziyaretçiye görünmez', async () => {
    await payload.update({
      collection: 'pages',
      id: home.id,
      draft: true,
      data: { layout: [{ blockType: 'hero', heading: 'Yeni taslak' }] },
    })
    const res = await render({ host: 'c.example.test', path: '/' })
    expect(res.body.page.layout[0].heading).toBe('Merhaba C')
  })

  it('önizleme belirteci taslağı gösterir', async () => {
    const preview = createPreviewToken(payload.secret, home.id)
    const res = await render({ host: 'c.example.test', path: '/', preview })
    expect(res.body.page.layout[0].heading).toBe('Yeni taslak')
    expect(res.body.page.draft).toBe(true)
  })

  it('belirteç başka sitenin alan adında ya da değiştirilmişse geçmez', async () => {
    const preview = createPreviewToken(payload.secret, home.id)
    expect((await render({ host: 'd.example.test', path: '/', preview })).body.page).toBeNull()
    const forged = preview.replace(/^\d+/, String(home.id + 1))
    expect((await render({ host: 'c.example.test', path: '/', preview: forged })).status).toBe(404)
  })

  it('askıdaki site 404', async () => {
    await payload.update({ collection: 'tenants', id: tenantD.id, data: { status: 'suspended' } })
    expect((await render({ host: 'd.example.test' })).status).toBe(404)
    await payload.update({ collection: 'tenants', id: tenantD.id, data: { status: 'active' } })
  })
})

describe('sayfalar', () => {
  it('aynı sitede aynı yol reddedilir, başka sitede serbest', async () => {
    await expect(
      payload.create({ collection: 'pages', data: { tenant: tenantC.id, title: 'X', path: '/' } }),
    ).rejects.toThrow(/Yol/)
    const other = await payload.create({
      collection: 'pages',
      data: { tenant: tenantD.id, title: 'D ana', path: '/' },
    })
    expect(other.path).toBe('/')
  })

  it('geçersiz yol reddedilir', async () => {
    await expect(
      payload.create({
        collection: 'pages',
        data: { tenant: tenantC.id, title: 'X', path: '/Hakkımızda' },
      }),
    ).rejects.toThrow(/Yol/)
  })

  it('owner başka sitenin sayfalarını göremez', async () => {
    const res = await payload.find({
      collection: 'pages',
      user: as(ownerD),
      overrideAccess: false,
      draft: true,
    })
    expect(res.docs.every((p) => (p.tenant as Tenant).id === tenantD.id)).toBe(true)
    expect(res.docs.length).toBeGreaterThan(0)
  })

  it('başka sitenin görseli bloğa eklenemez', async () => {
    await expect(
      payload.create({
        collection: 'pages',
        data: {
          tenant: tenantC.id,
          title: 'Görsel',
          path: '/gorsel',
          layout: [{ blockType: 'hero', heading: 'x', image: mediaD.id }],
        },
      }),
    ).rejects.toThrow()
    const ok = await payload.create({
      collection: 'pages',
      data: {
        tenant: tenantD.id,
        title: 'Görsel',
        path: '/gorsel',
        layout: [{ blockType: 'hero', heading: 'x', image: mediaD.id }],
      },
    })
    expect(ok.id).toBeDefined()
  })

  it('yayınlanınca sitenin tüm alan adlarında önbellek temizlenir', async () => {
    process.env.CLOUDFLARE_ZONE_ID = 'zone'
    process.env.CLOUDFLARE_API_TOKEN = 'token'
    const fetch = vi.fn(async () => new Response('{}'))
    vi.stubGlobal('fetch', fetch)
    try {
      await payload.create({
        collection: 'pages',
        data: {
          tenant: tenantC.id,
          title: 'Hakkımızda',
          path: '/hakkimizda',
          _status: 'published',
        },
      })
      expect(fetch).toHaveBeenCalledTimes(1)
      const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
      expect(url).toBe('https://api.cloudflare.com/client/v4/zones/zone/purge_cache')
      expect(JSON.parse(init.body as string).files.sort()).toEqual([
        'https://c.example.test/hakkimizda',
        'https://c.example.test/llms.txt',
        'https://c.example.test/sitemap.xml',
        'https://www.c.example.test/hakkimizda',
        'https://www.c.example.test/llms.txt',
        'https://www.c.example.test/sitemap.xml',
      ])

      fetch.mockClear()
      await payload.create({
        collection: 'pages',
        data: { tenant: tenantC.id, title: 'T', path: '/t', _status: 'draft' },
      })
      expect(fetch).not.toHaveBeenCalled()
    } finally {
      delete process.env.CLOUDFLARE_ZONE_ID
      delete process.env.CLOUDFLARE_API_TOKEN
      vi.unstubAllGlobals()
    }
  })
})

describe('panel önizleme bağlantısı', () => {
  it('birincil alan adına imzalı belirteçle gider', async () => {
    const req = await createLocalReq({}, payload)
    const preview = Pages.admin?.preview as (doc: object, o: object) => Promise<string>
    const url = new URL(await preview({ id: home.id, tenant: tenantC.id, path: '/' }, { req }))
    expect(url.origin).toBe('https://c.example.test')
    expect(verifyPreviewToken(payload.secret, url.searchParams.get('preview') ?? '')).toBe(
      String(home.id),
    )
  })

  it('canlı önizleme aynı adresi kullanır; kaydedilmemiş belge için yok', async () => {
    const req = await createLocalReq({}, payload)
    const live = Pages.admin?.livePreview?.url as (a: object) => Promise<string | null>
    const url = await live({ data: { id: home.id, tenant: tenantC.id, path: '/' }, req })
    expect(url).toMatch(/^https:\/\/c\.example\.test\/\?preview=/)
    expect(await live({ data: { tenant: tenantC.id, path: '/' }, req })).toBeNull()
  })
})

describe('sürümler', () => {
  it('editör taslak kaydeder ve eski sürümü geri yükler; başka site sürümleri görmez', async () => {
    const editorC = await payload.create({
      collection: 'users',
      data: {
        email: 'editor-c@example.test',
        password: 'Test-12345!',
        roles: ['user'],
        tenants: [{ tenant: tenantC.id, roles: ['editor'] }],
      },
    })
    const page = await payload.create({
      collection: 'pages',
      data: { tenant: tenantC.id, title: 'Sürüm 1', path: '/surum', _status: 'published' },
      user: as(editorC),
      overrideAccess: false,
    })
    await payload.update({
      collection: 'pages',
      id: page.id,
      data: { title: 'Sürüm 2' },
      draft: true,
      user: as(editorC),
      overrideAccess: false,
    })
    const versions = await payload.findVersions({
      collection: 'pages',
      where: { parent: { equals: page.id } },
      sort: 'createdAt',
      user: as(editorC),
      overrideAccess: false,
    })
    expect(versions.docs.map((v) => v.version.title)).toEqual(['Sürüm 1', 'Sürüm 2'])

    const leaked = await payload.findVersions({
      collection: 'pages',
      where: { parent: { equals: page.id } },
      user: as(ownerD),
      overrideAccess: false,
    })
    expect(leaked.docs).toEqual([])

    const restored = await payload.restoreVersion({
      collection: 'pages',
      id: versions.docs[0].id,
      user: as(editorC),
      overrideAccess: false,
    })
    expect(restored.title).toBe('Sürüm 1')
    await expect(
      payload.restoreVersion({
        collection: 'pages',
        id: versions.docs[0].id,
        user: as(ownerD),
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })
})

describe('yardımcılar', () => {
  it('önizleme belirteci süresi dolar', () => {
    const t = createPreviewToken('s', 5, 0)
    expect(verifyPreviewToken('s', t, 0)).toBe('5')
    expect(verifyPreviewToken('s', t, 3 * 60 * 60 * 1000)).toBeNull()
    expect(verifyPreviewToken('baska', t, 0)).toBeNull()
    expect(verifyPreviewToken('s', 'bozuk', 0)).toBeNull()
  })

  it('kayıtlı olmayan/izinsiz eklenti blokları ayıklanır', () => {
    const layout = [{ blockType: 'hero' }, { blockType: 'blog-latest' }, { blockType: 'faq' }]
    expect(allowedBlocks(layout, ['blog']).map((b) => b.blockType)).toEqual(['hero', 'faq'])
  })

  it('rich text HTML olur, javascript: bağlantısı temizlenir', () => {
    const text = (t: string) => ({ type: 'text', text: t, format: 0, version: 1 })
    const lexical = {
      root: {
        type: 'root',
        version: 1,
        children: [
          {
            type: 'paragraph',
            version: 1,
            children: [
              text('Merhaba <b>'),
              {
                type: 'link',
                version: 3,
                fields: { url: 'javascript:alert(1)', linkType: 'custom' },
                children: [text('tıkla')],
              },
            ],
          },
        ],
      },
    }
    const out = richTextToHtml([{ blockType: 'text', content: lexical }]) as {
      content: { html: string }
    }[]
    expect(out[0].content.html).toContain('Merhaba &lt;b&gt;')
    expect(out[0].content.html).not.toContain('javascript:')
  })

  it('güvensiz url alanları renderer çıktısında null olur', () => {
    const out = richTextToHtml([
      { blockType: 'cta', action: { label: 'x', url: 'javascript:alert(1)' } },
      { blockType: 'cta', action: { label: 'y', url: '/iletisim' } },
    ]) as { action: { url: string | null } }[]
    expect(out.map((b) => b.action.url)).toEqual([null, '/iletisim'])
  })
})
