import type { Block, CollectionConfig } from 'payload'

/** Tema, eklenti ve blok kimlikleri: küçük harf, rakam, tire (ör. `base`, `blog`). */
export const ID_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/

export type ThemeTokens = {
  colors: { primary: string; background: string; text: string } & Record<string, string>
  fonts: { heading: string; body: string }
  /** Köşe yuvarlaklığı, ör. `0.5rem`. */
  radius?: string
}

export type ThemeManifest = {
  id: string
  name: string
  description?: string
  tokens: ThemeTokens
}

export type PluginManifest = {
  id: string
  name: string
  description?: string
  /** Kiracıya bağlı koleksiyonlar. Slug `<eklenti-id>-` ile başlamalı. */
  collections?: CollectionConfig[]
  /** Sayfa düzenleyiciye eklenen bloklar. Slug `<eklenti-id>-` ile başlamalı. */
  blocks?: Block[]
}

/** Payload bloğu; panelde görünecek Türkçe ad zorunlu. */
export type BlockDefinition = Block & { labels: { singular: string; plural: string } }

/** Sayfada saklanan bir blok örneği (Payload `blocks` alanının bir satırı). */
export type BlockData = {
  blockType: string
  id?: string | null
  blockName?: string | null
  [field: string]: unknown
}

const fail = (msg: string): never => {
  throw new Error(`[@bykus/sdk] ${msg}`)
}

const checkId = (kind: string, id: string) => {
  if (!ID_PATTERN.test(id)) fail(`${kind} kimliği geçersiz: "${id}" (küçük harf, rakam, tire)`)
}

export const defineBlock = <T extends BlockDefinition>(block: T): T => {
  checkId('Blok', block.slug)
  return block
}

export const defineTheme = <T extends ThemeManifest>(theme: T): T => {
  checkId('Tema', theme.id)
  return theme
}

const CRUD = ['read', 'create', 'update', 'delete'] as const

export const definePlugin = <T extends PluginManifest>(plugin: T): T => {
  checkId('Eklenti', plugin.id)
  const prefix = `${plugin.id}-`
  for (const c of plugin.collections ?? []) {
    if (!c.slug.startsWith(prefix)) fail(`"${c.slug}" koleksiyonu "${prefix}" ile başlamalı`)
    // Eklentiler kullanıcı/oturum koleksiyonu açamaz; roller yalnızca çekirdekte.
    if (c.auth) fail(`"${c.slug}" koleksiyonunda auth kullanılamaz`)
    const missing = CRUD.filter((op) => typeof c.access?.[op] !== 'function')
    if (missing.length)
      fail(`"${c.slug}" koleksiyonunda erişim kuralı eksik: ${missing.join(', ')}`)
  }
  for (const b of plugin.blocks ?? []) {
    checkId('Blok', b.slug)
    if (!b.slug.startsWith(prefix)) fail(`"${b.slug}" bloğu "${prefix}" ile başlamalı`)
  }
  return plugin
}
