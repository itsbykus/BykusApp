// themes/* ve plugins/* klasörlerini tarar; registry'nin generated.ts ve package.json bağımlılıklarını üretir.
// Kullanım: pnpm registry            (yazar)
//           pnpm registry --check    (güncel değilse hata verir)
import { readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')

const KINDS = [
  { dir: 'themes', prefix: 'theme', list: 'themes', type: 'ThemeManifest' },
  { dir: 'plugins', prefix: 'plugin', list: 'plugins', type: 'PluginManifest' },
] as const

const listPackages = async (root: string, dir: string, prefix: string) => {
  const entries = await readdir(path.join(root, dir), { withFileTypes: true }).catch(() => [])
  const ids: string[] = []
  for (const e of entries
    .filter((e) => e.isDirectory())
    // Locale'den bağımsız sıra: her makinede aynı çıktı.
    .sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const file = path.join(root, dir, e.name, 'package.json')
    const pkg = JSON.parse(await readFile(file, 'utf8').catch(() => 'null'))
    if (!pkg) continue
    if (pkg.name !== `@bykus/${prefix}-${e.name}`) {
      throw new Error(`${dir}/${e.name}: paket adı "@bykus/${prefix}-${e.name}" olmalı`)
    }
    ids.push(e.name)
  }
  return ids
}

const ident = (prefix: string, id: string) => `${prefix}_${id.replaceAll('-', '_')}`

/** Üretilecek dosyaların içeriğini döndürür (yazmaz). */
export const render = async (root: string) => {
  const imports: string[] = []
  const lists: string[] = []
  const deps: Record<string, string> = { '@bykus/sdk': 'workspace:*' }
  for (const k of KINDS) {
    const ids = await listPackages(root, k.dir, k.prefix)
    for (const id of ids) {
      imports.push(`import ${ident(k.prefix, id)} from '@bykus/${k.prefix}-${id}'`)
      deps[`@bykus/${k.prefix}-${id}`] = 'workspace:*'
    }
    const items = ids.map((id) => ident(k.prefix, id)).join(', ')
    lists.push(`export const ${k.list}: ${k.type}[] = [${items}]`)
  }

  const generated = [
    '// Bu dosya `pnpm registry` ile üretilir; elle düzenlemeyin.',
    "import type { PluginManifest, ThemeManifest } from '@bykus/sdk'",
    ...imports,
    '',
    ...lists,
    '',
  ].join('\n')

  const pkgFile = path.join(root, 'packages/registry/package.json')
  const pkg = JSON.parse(await readFile(pkgFile, 'utf8'))
  pkg.dependencies = deps
  return {
    [path.join(root, 'packages/registry/src/generated.ts')]: generated,
    [pkgFile]: `${JSON.stringify(pkg, null, 2)}\n`,
  }
}

/** Değişen dosyaları yazar; değişen dosya listesini döndürür. */
export const generate = async (root: string, check = false) => {
  const changed: string[] = []
  for (const [file, content] of Object.entries(await render(root))) {
    const current = await readFile(file, 'utf8').catch(() => '')
    if (current.replaceAll('\r\n', '\n') === content) continue
    changed.push(path.relative(root, file))
    if (!check) await writeFile(file, content)
  }
  return changed
}

if (import.meta.main) {
  const check = process.argv.includes('--check')
  const changed = await generate(ROOT, check)
  if (check && changed.length) {
    console.error(`Registry güncel değil: ${changed.join(', ')}. Çalıştırın: pnpm registry`)
    process.exit(1)
  }
  console.log(changed.length ? `Güncellendi: ${changed.join(', ')}` : 'Registry güncel.')
}
