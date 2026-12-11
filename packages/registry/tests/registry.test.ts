import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { definePlugin, defineTheme } from '@bykus/sdk'
import { afterEach, describe, expect, it } from 'vitest'
import { generate, ROOT, render } from '../scripts/generate.ts'
import { scaffold } from '../scripts/new.ts'
import { checkRegistry } from '../src/check'

const tokens = {
  colors: { primary: '#000', background: '#fff', text: '#111' },
  fonts: { heading: 'serif', body: 'sans-serif' },
}

describe('checkRegistry', () => {
  it('aynı tema kimliğini reddeder', () => {
    const t = defineTheme({ id: 'a', name: 'A', tokens })
    expect(() => checkRegistry([t, t], [])).toThrow(/Tema iki kez tanımlı: "a"/)
  })

  it('aynı eklenti kimliğini reddeder', () => {
    const p = definePlugin({ id: 'blog', name: 'Blog' })
    expect(() => checkRegistry([], [p, p])).toThrow(/Eklenti iki kez tanımlı/)
  })

  it('eklentiler arası blok çakışmasını reddeder', () => {
    const block = { slug: 'x-hero', fields: [] }
    const a = definePlugin({ id: 'x', name: 'X', blocks: [block] })
    const b = { id: 'y', name: 'Y', blocks: [block] }
    expect(() => checkRegistry([], [a, b])).toThrow(/Blok iki kez tanımlı: "x-hero"/)
  })

  it('çekirdek blokla çakışmayı reddeder', () => {
    const p = { id: 'y', name: 'Y', blocks: [{ slug: 'hero', fields: [] }] }
    expect(() => checkRegistry([], [p])).toThrow(/Blok iki kez tanımlı: "hero"/)
  })
})

describe('üretim betiği', () => {
  let root: string
  afterEach(() => rm(root, { recursive: true, force: true }))

  const pkg = (dir: string, name: string) =>
    mkdir(path.join(root, dir), { recursive: true }).then(() =>
      writeFile(path.join(root, dir, 'package.json'), JSON.stringify({ name })),
    )

  const setup = async () => {
    root = await mkdtemp(path.join(tmpdir(), 'bykus-reg-'))
    await pkg('packages/registry', '@bykus/registry')
    await mkdir(path.join(root, 'packages/registry/src'))
  }

  it('temaları ve eklentileri sıralı içe aktarır, bağımlılıkları yazar', async () => {
    await setup()
    await pkg('themes/zeta', '@bykus/theme-zeta')
    await pkg('themes/acik-renk', '@bykus/theme-acik-renk')
    await pkg('plugins/blog', '@bykus/plugin-blog')
    await mkdir(path.join(root, 'themes/bos-klasor'))

    expect(await generate(root)).toHaveLength(2)
    const gen = await readFile(path.join(root, 'packages/registry/src/generated.ts'), 'utf8')
    expect(gen).toContain("import theme_acik_renk from '@bykus/theme-acik-renk'")
    expect(gen).toContain('export const themes: ThemeManifest[] = [theme_acik_renk, theme_zeta]')
    expect(gen).toContain('export const plugins: PluginManifest[] = [plugin_blog]')
    const deps = JSON.parse(
      await readFile(path.join(root, 'packages/registry/package.json'), 'utf8'),
    ).dependencies
    expect(Object.keys(deps)).toEqual([
      '@bykus/sdk',
      '@bykus/theme-acik-renk',
      '@bykus/theme-zeta',
      '@bykus/plugin-blog',
    ])

    // İkinci çalıştırma değişiklik üretmez.
    expect(await generate(root, true)).toEqual([])
  })

  it('klasör adıyla uyuşmayan paket adını reddeder', async () => {
    await setup()
    await pkg('themes/base', '@bykus/theme-baska')
    await expect(render(root)).rejects.toThrow(/paket adı "@bykus\/theme-base" olmalı/)
  })

  it('repodaki registry güncel (değilse: pnpm registry)', async () => {
    root = await mkdtemp(path.join(tmpdir(), 'bykus-reg-'))
    expect(await generate(ROOT, true)).toEqual([])
  })
})

describe('iskelet komutu', () => {
  let root: string
  afterEach(() => rm(root, { recursive: true, force: true }))

  it('tema ve eklenti iskeletini yazar, registry’ye ekler', async () => {
    root = await mkdtemp(path.join(tmpdir(), 'bykus-new-'))
    await mkdir(path.join(root, 'packages/registry/src'), { recursive: true })
    await writeFile(path.join(root, 'packages/registry/package.json'), '{}')

    await scaffold(root, 'theme', 'koyu', 'Koyu Tema')
    await scaffold(root, 'plugin', 'randevu')
    const schema = await readFile(path.join(root, 'themes/koyu/schema.ts'), 'utf8')
    expect(schema).toContain("id: 'koyu'")
    expect(schema).toContain("name: 'Koyu Tema'")
    const themePkg = JSON.parse(await readFile(path.join(root, 'themes/koyu/package.json'), 'utf8'))
    expect(themePkg.devDependencies.astro).toMatch(/^[0-9]/)
    const gen = await readFile(path.join(root, 'packages/registry/src/generated.ts'), 'utf8')
    expect(gen).toContain('[theme_koyu]')
    expect(gen).toContain('[plugin_randevu]')
    const pluginPkg = JSON.parse(
      await readFile(path.join(root, 'plugins/randevu/package.json'), 'utf8'),
    )
    expect(pluginPkg.devDependencies.payload).toBeDefined()

    await expect(scaffold(root, 'theme', 'koyu')).rejects.toThrow(/Zaten var/)
    await expect(scaffold(root, 'theme', 'Koyu')).rejects.toThrow(/Geçersiz kimlik/)
    await expect(scaffold(root, 'theme', 'x', "a'b")).rejects.toThrow(/içeremez/)
  })
})

describe('tema layout sözleşmesi', () => {
  it('her Layout.astro SEO etiketleri için <slot name="head" /> içerir', async () => {
    const { readdir } = await import('node:fs/promises')
    const themesDir = path.join(ROOT, 'themes')
    for (const id of await readdir(themesDir)) {
      const file = path.join(themesDir, id, 'Layout.astro')
      const src = await readFile(file, 'utf8').catch(() => null)
      if (src !== null) expect(src, `${id}/Layout.astro`).toMatch(/<slot\s+name="head"\s*\/>/)
    }
  })
})
