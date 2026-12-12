import { coreBlocks } from '@bykus/sdk'
import type { APIContext } from 'astro'
import { experimental_AstroContainer as AstroContainer } from 'astro/container'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { returnPath } from '../src/lib/forms'
import { absolutizeMedia, cacheHeaders, normalizePath } from '../src/lib/platform'
import { blockComponent, layoutFor, themeFor } from '../src/lib/themes'
import Route from '../src/pages/[...path].astro'
import { GET as keyFile } from '../src/pages/[key].txt'
import { POST as formPost } from '../src/pages/api/form'
import { GET as llms } from '../src/pages/llms.txt'
import { GET as og } from '../src/pages/og.png'
import { GET as robots } from '../src/pages/robots.txt'
import { GET as sitemap } from '../src/pages/sitemap.xml'

const site = { name: 'Örnek Kafe', theme: 'base' }
const media = {
  url: '/api/media/file/kafe.jpg',
  alt: 'Kafe',
  width: 800,
  height: 1000,
  sizes: { sm: { url: '/api/media/file/kafe-640x800.webp', width: 640 } },
}

const page = {
  title: 'Ana sayfa',
  path: '/',
  updatedAt: '2026-12-11T00:00:00Z',
  draft: false,
  layout: [
    {
      blockType: 'hero',
      heading: 'Mahallenin kahvesi',
      intro: 'Her sabah taze kavrum.',
      image: media,
      primaryAction: { label: 'Menüyü gör', url: '/menu' },
    },
    { blockType: 'text', content: { html: '<p>Hakkımızda <strong>metni</strong></p>' } },
    { blockType: 'features', heading: 'Neden biz', items: [{ title: 'Yerel çekirdek' }] },
    { blockType: 'gallery', images: [{ image: media, caption: 'Salon' }] },
    {
      blockType: 'pricing',
      plans: [{ name: 'Fincan', price: '90 TL', features: ['Filtre'], highlighted: true }],
    },
    { blockType: 'faq', items: [{ question: 'Açık mısınız?', answer: 'Her gün 08–22.' }] },
    { blockType: 'cta', heading: 'Yer ayırtın', action: { label: 'Ara', url: 'tel:+900000' } },
    { blockType: 'contact', email: 'info@example.test', phone: '+90 (000) 000 00 00' },
    { blockType: 'bilinmeyen-blok' },
  ],
}

const stubPlatform = (status: number, body: unknown) => {
  const fetch = vi.fn(async (_url: string) => Response.json(body, { status }))
  vi.stubGlobal('fetch', fetch)
  return fetch
}

const render = async (url: string) => {
  const container = await AstroContainer.create()
  return container.renderToResponse(Route, { request: new Request(url) })
}

afterEach(() => vi.unstubAllGlobals())

describe('route', () => {
  it('Host ve yola göre platformu çağırır, tüm çekirdek blokları render eder', async () => {
    const fetch = stubPlatform(200, { site, page })
    const res = await render('http://kafe.example.test/')
    const html = await res.text()

    const called = new URL(fetch.mock.calls[0][0])
    expect(called.pathname).toBe('/api/render')
    expect(called.searchParams.get('host')).toBe('kafe.example.test')
    expect(called.searchParams.get('path')).toBe('/')

    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toContain('s-maxage=3600')
    expect(html).toContain('<title>Örnek Kafe</title>')
    expect(html).toContain('Mahallenin kahvesi')
    expect(html).toContain('Hakkımızda <strong>metni</strong>')
    expect(html).toContain('Yerel çekirdek')
    expect(html).toContain('90 TL')
    expect(html).toContain('>Açık mısınız?</summary>')
    expect(html).toContain('href="tel:+900000"')
    expect(html).toContain('href="tel:+900000000000"')
    expect(html).toContain('src="http://localhost:3000/api/media/file/kafe.jpg"')
    expect(html).toContain('srcset="http://localhost:3000/api/media/file/kafe-640x800.webp 640w"')
    expect(html).not.toContain('bilinmeyen-blok')
    // Çalıştırılabilir JS yok; yalnızca JSON-LD veri blokları.
    expect(html).not.toMatch(/<script(?! type="application\/ld\+json")/)
  })

  it('logo, açıklama ve menüler layout içinde', async () => {
    stubPlatform(200, {
      site: {
        ...site,
        description: 'Mahalle kahvecisi',
        logo: { url: '/api/media/file/logo.png', alt: 'Logo', width: 120, height: 40 },
        menus: {
          header: [
            { label: 'Ana sayfa', url: '/' },
            { label: 'Hakkımızda', url: '/hakkimizda' },
          ],
          footer: [{ label: 'KVKK', url: '/kvkk' }],
        },
      },
      page,
    })
    const html = await (await render('http://kafe.example.test/')).text()
    expect(html).toContain('<meta name="description" content="Mahalle kahvecisi">')
    expect(html).toContain('src="http://localhost:3000/api/media/file/logo.png"')
    expect(html).toMatch(/<a href="\/" aria-current="page"[^>]*>Ana sayfa<\/a>/)
    expect(html).toMatch(/<a href="\/hakkimizda"[^>]*>Hakkımızda<\/a>/)
    expect(html).toMatch(/<a href="\/kvkk"[^>]*>KVKK<\/a>/)
  })

  it('bilinmeyen site: düz 404', async () => {
    stubPlatform(404, { error: 'Site bulunamadı' })
    const res = await render('http://yok.example.test/')
    expect(res.status).toBe(404)
    expect(await res.text()).toBe('Site bulunamadı.')
  })

  it('sayfa yok: temalı 404', async () => {
    stubPlatform(404, { site, page: null })
    const res = await render('http://kafe.example.test/yok')
    expect(res.status).toBe(404)
    const html = await res.text()
    expect(html).toContain('Sayfa bulunamadı')
    expect(html).toContain('Örnek Kafe')
  })

  it('önizleme: belirteci iletir, önbelleklenmez, taslak şeridi görünür', async () => {
    const fetch = stubPlatform(200, { site, page: { ...page, draft: true } })
    const res = await render('http://kafe.example.test/?preview=abc.123.sig')
    expect(new URL(fetch.mock.calls[0][0]).searchParams.get('preview')).toBe('abc.123.sig')
    expect(res.headers.get('cache-control')).toBe('private, no-store')
    expect(res.headers.get('x-robots-tag')).toBe('noindex')
    const html = await res.text()
    expect(html).toContain('Taslak önizleme')
    // Canlı önizleme yenileme betiği yalnızca önizlemede, yalnızca platform kökenine güvenir.
    expect(html).toContain('payload-document-event')
    expect(html).toContain('"http://localhost:3000"')
  })

  it('sondaki eğik çizgi kalıcı yönlendirilir', async () => {
    stubPlatform(200, { site, page })
    const res = await render('http://kafe.example.test/hakkimizda/?a=1')
    expect(res.status).toBe(301)
    expect(res.headers.get('location')).toBe('/hakkimizda?a=1')
  })

  it('çift eğik çizgi başka siteye yönlendirmez', async () => {
    stubPlatform(200, { site, page })
    const res = await render('http://kafe.example.test//kotu.example/')
    expect(res.headers.get('location')).toBe('/kotu.example')
  })

  it('platform hatası önbelleğe girmez: istek başarısız olur', async () => {
    stubPlatform(500, {})
    await expect(render('http://kafe.example.test/')).rejects.toThrow(/Platform render 500/)
  })
})

describe('iletişim formu', () => {
  const post = (fields: Record<string, string>, ip?: string) => {
    const url = new URL('http://kafe.example.test/api/form')
    const request = new Request(url, {
      method: 'POST',
      body: new URLSearchParams(fields),
      headers: ip ? { 'cf-connecting-ip': ip } : {},
    })
    // biome-ignore lint/suspicious/noExplicitAny: testte yalnızca request ve url kullanılıyor
    return formPost({ request, url } as any)
  }

  it('iletişim bloğu JS gerektirmeyen formu çizer; sonuç mesajı gösterilir', async () => {
    stubPlatform(200, { site, page })
    const html = await (await render('http://kafe.example.test/?form=ok')).text()
    expect(html).toContain('action="/api/form"')
    expect(html).toContain('name="website"')
    expect(html).toContain('Mesajınız alındı')
  })

  it('formu platforma Host ile iletir ve sayfaya 303 döner', async () => {
    const fetch = stubPlatform(201, { ok: true })
    const res = await post({
      path: '/hakkimizda',
      name: 'Ayşe',
      email: 'a@example.test',
      message: 'Merhaba',
      host: 'baska.example.test',
    })
    expect(res.status).toBe(303)
    expect(res.headers.get('location')).toBe('/hakkimizda?form=ok#iletisim')
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('http://localhost:3000/api/forms/submit')
    const body = JSON.parse(init.body as string)
    expect(body).toMatchObject({ host: 'kafe.example.test', path: '/hakkimizda', name: 'Ayşe' })
  })

  it('platform reddederse hata, dönüş yolu başka siteye çıkmaz', async () => {
    stubPlatform(400, {})
    const res = await post({ path: '//kotu.example', name: '' })
    expect(res.headers.get('location')).toBe('/?form=hata#iletisim')
    expect(returnPath('//kotu-example')).toBe('/kotu-example')
    expect(returnPath('/\\kotu.example')).toBe('/')
    expect(returnPath('https://kotu.example')).toBe('/')
    expect(returnPath(null)).toBe('/')
  })

  it('Turnstile belirtecini iletir; ziyaretçi IP başına sınır', async () => {
    const fetch = stubPlatform(201, { ok: true })
    const fields = {
      name: 'A',
      email: 'a@example.test',
      message: 'x',
      'cf-turnstile-response': 'tok',
    }
    for (let i = 0; i < 5; i++) {
      const res = await post(fields, '3.3.3.3')
      expect(res.headers.get('location')).toBe('/?form=ok#iletisim')
    }
    expect(
      JSON.parse((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string),
    ).toMatchObject({ turnstile: 'tok' })
    expect((await post(fields, '3.3.3.3')).headers.get('location')).toBe('/?form=hata#iletisim')
    expect(fetch).toHaveBeenCalledTimes(5)
    expect((await post(fields, '4.4.4.4')).headers.get('location')).toBe('/?form=ok#iletisim')
  })

  it('Turnstile site anahtarı varsa form parçacığı ekler', async () => {
    const { default: Contact } = await import('../../../themes/base/components/contact.astro')
    const container = await AstroContainer.create()
    const block = { blockType: 'contact', email: 'a@example.test' }
    const html = await container.renderToString(Contact, {
      props: { block, site: { turnstileSiteKey: 'site-key' } },
    })
    expect(html).toContain('data-sitekey="site-key"')
    expect(await container.renderToString(Contact, { props: { block } })).not.toContain(
      'cf-turnstile',
    )
  })
})

describe('SEO', () => {
  const seoSite = {
    ...site,
    primaryHost: 'kafe.example.test',
    business: { type: 'LocalBusiness', phone: '+90 000' },
  }

  it('canonical birincil alan adına, hreflang, OG ve JSON-LD', async () => {
    stubPlatform(200, {
      site: seoSite,
      page: { ...page, seo: { description: 'Mahalle kahvecisi', type: 'page' } },
    })
    const html = await (await render('http://www.kafe.example.test/')).text()
    expect(html).toContain('<title>Örnek Kafe</title>')
    expect(html).toContain('<link rel="canonical" href="https://kafe.example.test/">')
    expect(html).toContain('hreflang="x-default"')
    expect(html).toContain(
      '<meta property="og:image" content="https://kafe.example.test/og.png?p=%2F">',
    )
    expect(html).toContain('<meta name="description" content="Mahalle kahvecisi">')
    expect(html).toContain('"@type":"LocalBusiness"')
    expect(html).toContain('"@type":"FAQPage"')
    expect(html).toContain('index, follow')
  })

  it('içerik haritası ve makale; önizleme ve 404 indekslenmez', async () => {
    stubPlatform(200, {
      site: seoSite,
      page: {
        ...page,
        path: '/blog/yazi',
        title: 'Yazı',
        seo: { type: 'article', title: 'Özel başlık' },
        breadcrumbs: [
          { name: 'Ana sayfa', path: '/' },
          { name: 'Yazı', path: '/blog/yazi' },
        ],
      },
    })
    const html = await (await render('http://kafe.example.test/blog/yazi')).text()
    expect(html).toContain('<title>Özel başlık</title>')
    expect(html).toContain('"@type":"BreadcrumbList"')
    expect(html).toContain('"@type":"Article"')

    stubPlatform(200, { site: seoSite, page: { ...page, draft: true } })
    const prev = await (await render('http://kafe.example.test/?preview=a.b.c')).text()
    expect(prev).toContain('noindex')
    expect(prev).not.toContain('rel="canonical"')

    stubPlatform(404, { site: seoSite, page: null })
    expect(await (await render('http://kafe.example.test/yok')).text()).toContain('noindex')
  })

  it('panel yönlendirmesi', async () => {
    stubPlatform(200, { site, page: null, redirect: { to: '/yeni', status: 301 } })
    const res = await render('http://kafe.example.test/eski')
    expect(res.status).toBe(301)
    expect(res.headers.get('location')).toBe('/yeni')
    expect(res.headers.get('cache-control')).toContain('s-maxage')
  })

  const index = {
    site: {
      name: 'Kafe',
      description: 'Mahalle kahvecisi',
      primaryHost: 'kafe.example.test',
      indexNowKey: 'a'.repeat(32),
    },
    pages: [{ path: '/', title: 'Ana', updatedAt: '2026-12-11T00:00:00.000Z' }],
  }
  // Uç noktalar yalnızca url ve params kullanır.
  const ctx = (path: string, params = {}) =>
    ({ url: new URL(`http://www.kafe.example.test${path}`), params }) as unknown as APIContext

  it('sitemap, robots, llms.txt birincil alan adıyla', async () => {
    const fetch = stubPlatform(200, index)
    const xml = await (await sitemap(ctx('/sitemap.xml'))).text()
    expect(new URL(fetch.mock.calls[0][0]).pathname).toBe('/api/site-index')
    expect(xml).toContain('<loc>https://kafe.example.test/</loc>')
    expect(await (await robots(ctx('/robots.txt'))).text()).toContain(
      'Sitemap: https://kafe.example.test/sitemap.xml',
    )
    const l = await llms(ctx('/llms.txt'))
    expect(l.headers.get('cache-control')).toContain('s-maxage')
    expect(await l.text()).toContain('- [Ana](https://kafe.example.test/)')
  })

  it('IndexNow anahtar dosyası yalnızca doğru anahtarla', async () => {
    stubPlatform(200, index)
    expect(await (await keyFile(ctx('/x.txt', { key: 'a'.repeat(32) }))).text()).toBe(
      'a'.repeat(32),
    )
    expect((await keyFile(ctx('/x.txt', { key: 'b'.repeat(32) }))).status).toBe(404)
    expect((await keyFile(ctx('/x.txt', { key: 'kisa' }))).status).toBe(404)
  })

  it('OG görseli platformdan Host ile alınır', async () => {
    const fetch = vi.fn(
      async (_url: string) => new Response(new Uint8Array([1, 2]), { status: 200 }),
    )
    vi.stubGlobal('fetch', fetch)
    const res = await og(ctx('/og.png?p=%2Fhakkimizda%2F'))
    expect(res.headers.get('content-type')).toBe('image/png')
    const called = new URL(fetch.mock.calls[0][0])
    expect(called.searchParams.get('host')).toBe('www.kafe.example.test')
    expect(called.searchParams.get('path')).toBe('/hakkimizda')
  })
})

describe('yardımcılar', () => {
  it('normalizePath', () => {
    expect(normalizePath('/')).toBe('/')
    expect(normalizePath('/a/')).toBe('/a')
    expect(normalizePath('/a//')).toBe('/a')
    expect(normalizePath('//kotu.example/')).toBe('/kotu.example')
    expect(normalizePath('/a//b')).toBe('/a/b')
  })

  it('404 kısa süre önbelleklenir', () => {
    expect(cacheHeaders(404, false)['Cache-Control']).toBe('public, max-age=0, s-maxage=60')
  })

  it('güvenlik başlıkları: önizleme dışı çerçevelenemez, önizleme panelde açılır', () => {
    const live = cacheHeaders(200, false)
    expect(live['X-Frame-Options']).toBe('SAMEORIGIN')
    expect(live['X-Content-Type-Options']).toBe('nosniff')
    expect(live['Permissions-Policy']).toContain('camera=()')
    expect(cacheHeaders(200, true)['X-Frame-Options']).toBeUndefined()
  })

  it('absolutizeMedia yalnızca /api/media/ adreslerini tamamlar', () => {
    const out = absolutizeMedia(
      { image: { url: '/api/media/file/a.png' }, action: { url: '/iletisim' } },
      'https://panel.example.test',
    )
    expect(out).toEqual({
      image: { url: 'https://panel.example.test/api/media/file/a.png' },
      action: { url: '/iletisim' },
    })
  })

  it('temel tema her çekirdek bloğu ve layout’u sağlar', () => {
    for (const b of coreBlocks) expect(blockComponent('base', b.slug), b.slug).toBeDefined()
    expect(layoutFor('base')).toBeDefined()
  })

  it('bilinmeyen tema temele düşer', () => {
    expect(themeFor('yok').id).toBe('base')
    expect(blockComponent('yok', 'hero')).toBe(blockComponent('base', 'hero'))
  })
})
