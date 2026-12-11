import { themes } from '@bykus/registry'
import type { ThemeManifest } from '@bykus/sdk'

// Astro bileşenleri derleme anında toplanır: themes/<id>/components/<blok>.astro,
// themes/<id>/Layout.astro ve plugins/<id>/components/<blok>.astro.
// biome-ignore lint/suspicious/noExplicitAny: Astro bileşen tipi (AstroComponentFactory) iç API'de
type Component = (...args: any[]) => any
type Modules = Record<string, { default: Component }>

const themeBlocks = import.meta.glob('../../../../themes/*/components/*.astro', {
  eager: true,
}) as Modules
const themeLayouts = import.meta.glob('../../../../themes/*/Layout.astro', {
  eager: true,
}) as Modules
const pluginBlocks = import.meta.glob('../../../../plugins/*/components/*.astro', {
  eager: true,
}) as Modules

const index = (modules: Modules, pattern: RegExp) =>
  new Map(
    Object.entries(modules).flatMap(([file, mod]) => {
      const m = file.match(pattern)
      return m ? [[m.slice(1).join('/'), mod.default] as const] : []
    }),
  )

const blocksByTheme = index(themeBlocks, /themes\/([^/]+)\/components\/([^/]+)\.astro$/)
const layouts = index(themeLayouts, /themes\/([^/]+)\/Layout\.astro$/)
// Eklenti blok slug'ları registry'de benzersiz: anahtar yalnızca slug.
const blocksByPlugin = index(pluginBlocks, /plugins\/[^/]+\/components\/([^/]+)\.astro$/)

export const FALLBACK_THEME = 'base'

export const themeFor = (id: string): ThemeManifest =>
  themes.find((t) => t.id === id) ??
  themes.find((t) => t.id === FALLBACK_THEME) ??
  (() => {
    throw new Error(`"${FALLBACK_THEME}" teması kurulu değil`)
  })()

/** Önce tema, sonra bloğun eklentisi, en son temel tema. Yoksa blok render edilmez. */
export const blockComponent = (theme: string, slug: string): Component | undefined =>
  blocksByTheme.get(`${theme}/${slug}`) ??
  blocksByPlugin.get(slug) ??
  blocksByTheme.get(`${FALLBACK_THEME}/${slug}`)

export const layoutFor = (theme: string): Component => {
  const layout = layouts.get(theme) ?? layouts.get(FALLBACK_THEME)
  if (!layout) throw new Error(`"${FALLBACK_THEME}" temasının Layout.astro dosyası yok`)
  return layout
}
