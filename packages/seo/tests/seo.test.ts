import { describe, expect, it } from 'vitest'
import {
  auditPage,
  breadcrumbs,
  buildMeta,
  faqPage,
  jsonLdString,
  llmsTxt,
  organization,
  robotsTxt,
  sitemapXml,
} from '../src'

const origin = 'https://kafe.example.test'

describe('meta', () => {
  it('başlık, canonical, hreflang ve OG', () => {
    const m = buildMeta({
      siteName: 'Kafe',
      origin,
      path: '/hakkimizda',
      pageTitle: 'Hakkımızda',
      description: 'Biz kimiz',
      image: { url: '/og.png?p=/hakkimizda', width: 1200, height: 630 },
    })
    expect(m.title).toBe('Hakkımızda | Kafe')
    expect(m.canonical).toBe('https://kafe.example.test/hakkimizda')
    expect(m.alternates).toEqual([
      { hreflang: 'tr', href: m.canonical },
      { hreflang: 'x-default', href: m.canonical },
    ])
    expect(m.tags).toContainEqual({
      property: 'og:image',
      content: `${origin}/og.png?p=/hakkimizda`,
    })
    expect(m.tags).toContainEqual({ name: 'twitter:card', content: 'summary_large_image' })
    expect(m.robots).toContain('index')
  })

  it('ana sayfada site adı; SEO başlığı öncelikli; noindex', () => {
    expect(buildMeta({ siteName: 'Kafe', origin, path: '/', pageTitle: 'Ana' }).title).toBe('Kafe')
    const m = buildMeta({
      siteName: 'Kafe',
      origin,
      path: '/x',
      pageTitle: 'X',
      metaTitle: 'Özel',
      noindex: true,
    })
    expect(m.title).toBe('Özel')
    expect(m.robots).toBe('noindex, follow')
  })
})

describe('JSON-LD', () => {
  it('işletme, içerik haritası, SSS', () => {
    const org = organization('Kafe', origin, {
      type: 'LocalBusiness',
      phone: '+90 000',
      address: { street: 'Sok. 1', city: 'İstanbul', country: 'TR' },
      sameAs: ['https://instagram.com/kafe'],
    })
    expect(org).toMatchObject({
      '@type': 'LocalBusiness',
      telephone: '+90 000',
      address: { '@type': 'PostalAddress', addressLocality: 'İstanbul' },
    })
    expect(org).not.toHaveProperty('email')
    expect(breadcrumbs(origin, [{ name: 'Ana sayfa', path: '/' }]).itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Ana sayfa', item: `${origin}/` },
    ])
    expect(faqPage([{ question: 'S?', answer: 'C.' }]).mainEntity).toHaveLength(1)
  })

  it('script etiketinden kaçamaz', () => {
    const s = jsonLdString({ name: '</script><script>alert(1)</script>' })
    expect(s).not.toContain('</script>')
    expect(JSON.parse(s).name).toBe('</script><script>alert(1)</script>')
  })
})

describe('dosyalar', () => {
  const entries = [
    { path: '/', title: 'Ana', updatedAt: '2026-12-11T00:00:00.000Z' },
    { path: '/a&b', title: 'A [B]', description: 'Satır\nsonu' },
  ]
  it('sitemap XML kaçışlı', () => {
    const x = sitemapXml(origin, entries)
    expect(x).toContain(`<loc>${origin}/</loc><lastmod>2026-12-11T00:00:00.000Z</lastmod>`)
    expect(x).toContain('/a&amp;b')
  })
  it('robots ve llms.txt', () => {
    expect(robotsTxt(origin)).toContain(`Sitemap: ${origin}/sitemap.xml`)
    const l = llmsTxt({ name: 'Kafe', description: 'Mahalle kahvecisi' }, origin, entries)
    expect(l).toContain('# Kafe\n\n> Mahalle kahvecisi')
    expect(l).toContain(`- [A B](${origin}/a&b): Satır sonu`)
  })
})

describe('denetim', () => {
  it('eksikleri bulur', () => {
    const issues = auditPage({
      siteName: 'Kafe',
      path: '/x',
      title: 'X',
      layout: [
        {
          blockType: 'gallery',
          images: [{ image: { url: '/a.jpg', mimeType: 'image/jpeg', alt: '' } }],
        },
      ],
      otherTitles: ['x'],
    })
    const text = issues.map((i) => `${i.level}: ${i.message}`).join('\n')
    expect(text).toMatch(/error: Açıklama/)
    expect(text).toMatch(/warning: Başlık kısa/)
    expect(text).toMatch(/H1/)
    expect(text).toMatch(/error: 1 görselde/)
    expect(text).toMatch(/Aynı başlıkta/)
  })

  it('iyi sayfa: hata yok', () => {
    const issues = auditPage({
      siteName: 'Kafe',
      path: '/hakkimizda',
      title: 'Hakkımızda ve hikâyemiz',
      seo: {
        description:
          'Mahallede 2019dan beri taze kavrulmuş kahve, sakin masa ve iyi sohbet sunan küçük bir dükkân.',
      },
      layout: [
        { blockType: 'hero', heading: 'Biz' },
        { blockType: 'text', content: { root: { children: [{ text: 'kelime '.repeat(200) }] } } },
        { blockType: 'faq', items: [] },
      ],
    })
    expect(issues.filter((i) => i.level !== 'ok')).toEqual([])
  })
})
