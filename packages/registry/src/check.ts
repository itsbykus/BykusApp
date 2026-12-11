import { coreBlocks, type PluginManifest, type ThemeManifest } from '@bykus/sdk'

const assertUnique = (kind: string, values: string[]) => {
  const seen = new Set<string>()
  for (const v of values) {
    if (seen.has(v)) throw new Error(`[@bykus/registry] ${kind} iki kez tanımlı: "${v}"`)
    seen.add(v)
  }
}

/** Tema/eklenti kimlikleri ve blok slug'ları (çekirdek + eklenti) benzersiz olmalı. */
export const checkRegistry = (themes: ThemeManifest[], plugins: PluginManifest[]) => {
  assertUnique(
    'Tema',
    themes.map((t) => t.id),
  )
  assertUnique(
    'Eklenti',
    plugins.map((p) => p.id),
  )
  assertUnique(
    'Blok',
    [...coreBlocks, ...plugins.flatMap((p) => p.blocks ?? [])].map((b) => b.slug),
  )
}
