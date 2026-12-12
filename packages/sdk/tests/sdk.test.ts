import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { type Access, buildConfig, type CollectionConfig } from 'payload'
import { describe, expect, it } from 'vitest'
import {
  clientIp,
  coreBlocks,
  createRateLimiter,
  defineBlock,
  definePlugin,
  defineTheme,
  isSafeUrl,
  srcSet,
  tokensToCss,
} from '../src'

const allow: Access = () => true
const crud = { read: allow, create: allow, update: allow, delete: allow }

describe('defineTheme / defineBlock', () => {
  const tokens = {
    colors: { primary: '#000', background: '#fff', text: '#111' },
    fonts: { heading: 'serif', body: 'sans-serif' },
  }

  it('geçerli kimliği kabul eder', () => {
    expect(defineTheme({ id: 'koyu-tema', name: 'Koyu', tokens }).id).toBe('koyu-tema')
  })

  it.each(['Base', 'koyu_tema', '-a', 'a-', '1a', ''])('geçersiz kimliği reddeder: "%s"', (id) => {
    expect(() => defineTheme({ id, name: 'x', tokens })).toThrow(/kimliği geçersiz/)
    expect(() =>
      defineBlock({ slug: id, labels: { singular: 'x', plural: 'x' }, fields: [] }),
    ).toThrow(/kimliği geçersiz/)
  })
})

describe('definePlugin', () => {
  const col = (c: Partial<CollectionConfig>): CollectionConfig => ({
    slug: 'blog-posts',
    fields: [],
    access: crud,
    ...c,
  })

  it('geçerli eklentiyi kabul eder', () => {
    const p = definePlugin({
      id: 'blog',
      name: 'Blog',
      collections: [col({})],
      blocks: [{ slug: 'blog-latest', fields: [] }],
    })
    expect(p.id).toBe('blog')
  })

  it('önek olmayan koleksiyon/blok slug’ını reddeder', () => {
    expect(() =>
      definePlugin({ id: 'blog', name: 'B', collections: [col({ slug: 'posts' })] }),
    ).toThrow(/"blog-" ile başlamalı/)
    expect(() =>
      definePlugin({ id: 'blog', name: 'B', blocks: [{ slug: 'latest', fields: [] }] }),
    ).toThrow(/"blog-" ile başlamalı/)
  })

  it('erişim kuralı eksik koleksiyonu reddeder', () => {
    expect(() =>
      definePlugin({ id: 'blog', name: 'B', collections: [col({ access: { read: allow } })] }),
    ).toThrow(/erişim kuralı eksik: create, update, delete/)
    expect(() =>
      definePlugin({ id: 'blog', name: 'B', collections: [col({ access: undefined })] }),
    ).toThrow(/erişim kuralı eksik/)
  })

  it('auth koleksiyonunu reddeder', () => {
    expect(() =>
      definePlugin({ id: 'blog', name: 'B', collections: [col({ auth: true })] }),
    ).toThrow(/auth kullanılamaz/)
  })
})

describe('isSafeUrl', () => {
  it.each([
    '/',
    '/hakkimizda',
    '#iletisim',
    'https://ornek.com',
    'mailto:a@b.c',
    'tel:+905550000000',
  ])('kabul: %s', (url) => expect(isSafeUrl(url)).toBe(true))

  it.each([
    'javascript:alert(1)',
    'JAVASCRIPT:alert(1)',
    'data:text/html,x',
    '//kotu.com',
    'ornek.com',
    '/a b',
    'https://a.com/\nx',
    ' https://a.com',
  ])('ret: %s', (url) => expect(isSafeUrl(url)).toBe(false))
})

describe('çekirdek bloklar', () => {
  it('8 blok, slug’lar benzersiz', () => {
    const slugs = coreBlocks.map((b) => b.slug)
    expect(slugs).toHaveLength(8)
    expect(new Set(slugs).size).toBe(slugs.length)
  })

  it('Payload şemasında geçerli', async () => {
    const config = await buildConfig({
      secret: 'test',
      editor: lexicalEditor(),
      // Şema doğrulaması için DB gerekmez.
      db: undefined as never,
      collections: [
        { slug: 'media', upload: true, fields: [] },
        { slug: 'pages', fields: [{ name: 'layout', type: 'blocks', blocks: coreBlocks }] },
      ],
    })
    expect(config.collections.find((c) => c.slug === 'pages')).toBeDefined()
  })
})

describe('tokensToCss', () => {
  const tokens = {
    colors: { primary: '#123', background: '#fff', text: '#000', onPrimary: 'white' },
    fonts: { heading: "'Sitka Text', serif", body: 'system-ui' },
    radius: '0.5rem',
  }

  it('CSS değişkenlerine çevirir', () => {
    expect(tokensToCss(tokens)).toBe(
      ":root{--color-primary:#123;--color-background:#fff;--color-text:#000;--color-on-primary:white;--font-heading:'Sitka Text', serif;--font-body:system-ui;--radius:0.5rem}",
    )
  })

  it.each(['red}</style><script>', 'red;background:url(x)', 'a{b}'])('kaçışı reddeder: %s', (v) => {
    expect(() => tokensToCss({ ...tokens, colors: { ...tokens.colors, primary: v } })).toThrow(
      /Geçersiz token/,
    )
  })
})

describe('srcSet', () => {
  it('WebP boyutlarını genişliğe göre sıralar; boyut yoksa undefined', () => {
    const media = {
      url: '/a.jpg',
      alt: 'a',
      sizes: {
        lg: { url: '/a-1600.webp', width: 1600 },
        sm: { url: '/a-640.webp', width: 640 },
        md: { url: null, width: null },
      },
    }
    expect(srcSet(media)).toBe('/a-640.webp 640w, /a-1600.webp 1600w')
    expect(srcSet({ url: '/a.jpg', alt: 'a' })).toBeUndefined()
  })
})

describe('güvenlik yardımcıları', () => {
  it('hız sınırı pencere içinde sayar, pencere bitince sıfırlar', () => {
    const allow = createRateLimiter(2, 1000)
    expect(allow('a', 0)).toBe(true)
    expect(allow('a', 10)).toBe(true)
    expect(allow('a', 20)).toBe(false)
    expect(allow('b', 20)).toBe(true)
    expect(allow('a', 1000)).toBe(true)
  })

  it('istemci IP yalnızca güvenilen başlıktan; X-Forwarded-For için son girdi', () => {
    const h = (o: Record<string, string>) => new Headers(o)
    const both = h({ 'cf-connecting-ip': '1.1.1.1', 'x-forwarded-for': '6.6.6.6, 2.2.2.2' })
    expect(clientIp(both, 'x-forwarded-for')).toBe('2.2.2.2')
    expect(clientIp(both, 'cf-connecting-ip')).toBe('1.1.1.1')
    expect(clientIp(h({ 'cf-connecting-ip': '1.1.1.1' }), 'x-forwarded-for')).toBeNull()
    expect(clientIp(h({}))).toBeNull()
  })
})
