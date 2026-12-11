// Yeni tema/eklenti iskeleti oluşturur, registry'yi günceller ve pnpm install çalıştırır.
// Kullanım: pnpm new:theme <id> [--name "Görünen ad"]
//           pnpm new:plugin <id> [--name "Görünen ad"]
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { access, mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { generate, ROOT } from './generate.ts'

// @bykus/sdk ID_PATTERN ile aynı; betik TS kaynağı içe aktarmadan çalışsın diye kopyalandı.
const ID_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/

const packageJson = (name: string, entry: string, description: string, devDependencies = {}) =>
  `${JSON.stringify(
    {
      name,
      version: '0.0.0',
      private: true,
      description,
      type: 'module',
      exports: { '.': entry },
      dependencies: { '@bykus/sdk': 'workspace:*' },
      ...(Object.keys(devDependencies).length ? { devDependencies } : {}),
    },
    null,
    2,
  )}\n`

// Tip/derleme bağımlılıkları uygulamalarla aynı sürümde kalsın.
const appVersion = (app: string, name: string): string =>
  JSON.parse(readFileSync(path.join(ROOT, 'apps', app, 'package.json'), 'utf8')).dependencies[name]

const templates = {
  theme: (id: string, name: string) => ({
    'package.json': packageJson(`@bykus/theme-${id}`, './schema.ts', `${name} teması`, {
      // components/*.astro ve Layout.astro için tipler; derlemeyi apps/web yapar.
      astro: appVersion('web', 'astro'),
    }),
    'schema.ts': `import { defineTheme } from '@bykus/sdk'

export default defineTheme({
  id: '${id}',
  name: '${name}',
  description: '',
  tokens: {
    colors: { primary: '#1d4ed8', background: '#ffffff', text: '#111827', muted: '#6b7280' },
    fonts: { heading: 'system-ui, sans-serif', body: 'system-ui, sans-serif' },
    radius: '0.5rem',
  },
})
`,
  }),
  plugin: (id: string, name: string) => ({
    'package.json': packageJson(`@bykus/plugin-${id}`, './index.ts', `${name} eklentisi`, {
      // Yalnızca tipler (Access, CollectionConfig...); çalışma zamanında platformunki kullanılır.
      payload: appVersion('platform', 'payload'),
    }),
    'index.ts': `import { definePlugin } from '@bykus/sdk'

// Koleksiyon ve blok slug'ları '${id}-' ile başlar; her koleksiyonda read/create/update/delete
// erişim kuralı zorunludur. Ayrıntı: docs/PLUGIN-GUIDE.md
export default definePlugin({
  id: '${id}',
  name: '${name}',
  collections: [],
  blocks: [],
})
`,
  }),
}

export type Kind = keyof typeof templates

/** İskeleti yazar ve registry'yi günceller; oluşturulan klasörü döndürür. */
export const scaffold = async (root: string, kind: Kind, id: string, name = id) => {
  if (!ID_PATTERN.test(id)) throw new Error(`Geçersiz kimlik: "${id}" (küçük harf, rakam, tire)`)
  // Ad, üretilen .ts dosyasına tek tırnaklı dize olarak yazılır.
  if (/['\\\r\n]/.test(name)) throw new Error("Ad ' , \\ veya satır sonu içeremez")
  const dir = path.join(root, kind === 'theme' ? 'themes' : 'plugins', id)
  const exists = await access(dir).then(
    () => true,
    () => false,
  )
  if (exists) throw new Error(`Zaten var: ${path.relative(root, dir)}`)

  await mkdir(dir, { recursive: true })
  for (const [file, content] of Object.entries(templates[kind](id, name))) {
    await writeFile(path.join(dir, file), content)
  }
  await generate(root)
  return dir
}

if (import.meta.main) {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { name: { type: 'string' } },
  })
  const [kind, id] = positionals
  if ((kind !== 'theme' && kind !== 'plugin') || !id) {
    console.error('Kullanım: pnpm new:theme <id> | pnpm new:plugin <id> [--name "Ad"]')
    process.exit(1)
  }
  try {
    const dir = await scaffold(ROOT, kind, id, values.name)
    execSync('pnpm install', { cwd: ROOT, stdio: 'inherit' })
    console.log(`Oluşturuldu: ${path.relative(ROOT, dir)}`)
  } catch (e) {
    console.error((e as Error).message)
    process.exit(1)
  }
}
