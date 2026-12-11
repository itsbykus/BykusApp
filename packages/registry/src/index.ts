import { coreBlocks } from '@bykus/sdk'
import { checkRegistry } from './check'
import { plugins, themes } from './generated'

checkRegistry(themes, plugins)

export { checkRegistry, plugins, themes }

export const themeIds = themes.map((t) => t.id)
export const pluginIds = plugins.map((p) => p.id)

/** Sayfa düzenleyicideki tüm bloklar: çekirdek + eklentiler. */
export const blocks = [...coreBlocks, ...plugins.flatMap((p) => p.blocks ?? [])]

/** Eklentilerin koleksiyonları; platform bunları kiracıya bağlı olarak ekler. */
export const pluginCollections = plugins.flatMap((p) => p.collections ?? [])
