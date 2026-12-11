import { blocks, plugins } from '@bykus/registry'
import { coreBlocks } from '@bykus/sdk'
import {
  type Access,
  APIError,
  type CollectionBeforeChangeHook,
  type CollectionConfig,
  type PayloadRequest,
  type Where,
} from 'payload'
import { idOf, isSuperAdmin } from './access'
import type { Plan } from './payload-types'

// Paket (plan) kısıtları: sayfa sayısı, depolama, eklenti blokları ve koleksiyonları.
// Panel ve API aynı kuralları kullanır; renderer ayrıca izinsiz blokları ayıklar (render.ts).

/** Sitenin paketi; istek boyunca önbellekte. Kiracı ya da paket yoksa null. */
export const planOf = async (req: PayloadRequest, tenant: unknown): Promise<Plan | null> => {
  const id = idOf(tenant)
  if (typeof id !== 'number') return null
  const key = `plan:${id}`
  if (!(key in req.context)) {
    const t = await req.payload
      .findByID({ collection: 'tenants', id, depth: 1, overrideAccess: true, req })
      .catch(() => null)
    req.context[key] = (t?.plan as Plan | null | undefined) ?? null
  }
  return req.context[key] as Plan | null
}

const CORE = new Set(coreBlocks.map((b) => b.slug))
const BLOCK_PLUGIN = new Map(
  plugins.flatMap((p) => (p.blocks ?? []).map((b) => [b.slug, p.id] as const)),
)

/** Çekirdek bloklar her zaman; eklenti blokları yalnızca paket o eklentiye izin veriyorsa. */
export const blockAllowed = (slug: string, pluginIds: string[]) => {
  if (CORE.has(slug)) return true
  const plugin = BLOCK_PLUGIN.get(slug)
  return plugin !== undefined && pluginIds.includes(plugin)
}

/** Sayfa düzenleyicide sunulan bloklar; izinsiz blok kayıtta da reddedilir (Payload). */
export const planBlocks = async ({
  data,
  req,
}: {
  data?: { tenant?: unknown }
  req: PayloadRequest
}) => {
  const allowed = (await planOf(req, data?.tenant))?.plugins ?? []
  return blocks.map((b) => b.slug).filter((slug) => blockAllowed(slug, allowed))
}

const deny = (message: string) => new APIError(message, 403, undefined, true)

/**
 * Yeni sayfa paketin sayfa sınırını aşamaz.
 * shortcut: say-sonra-yaz; eşzamanlı isteklerle sınır birkaç sayfa aşılabilir (yumuşak sınır).
 * Kesin sınır gerekirse kiracı satırını `SELECT ... FOR UPDATE` ile kilitle. Depolama için de geçerli.
 */
export const enforcePageLimit: CollectionBeforeChangeHook = async ({ data, operation, req }) => {
  if (operation !== 'create') return data
  const max = (await planOf(req, data.tenant))?.limits?.maxPages
  if (max == null) return data
  const { totalDocs } = await req.payload.count({
    collection: 'pages',
    where: { tenant: { equals: idOf(data.tenant) } },
    overrideAccess: true,
    req,
  })
  if (totalDocs >= max) throw deny(`Paketinizin sayfa sınırına ulaşıldı (${max}).`)
  return data
}

// Dosya sistemi/S3'teki nesneyi tanımlayan alanlar; yalnızca gerçek dosya yüklemesi değiştirir.
const FILE_META = ['filename', 'filesize', 'mimeType', 'width', 'height', 'url', 'sizes'] as const

type Sized = {
  filesize?: number | null
  sizes?: Record<string, { filesize?: number | null } | undefined> | null
}

/** Dosya + türetilmiş görsel boyutlarının (WebP) toplam baytı. */
const bytes = (v: unknown) => Math.max(0, Number(v) || 0)
export const storedBytes = (d: Sized) =>
  bytes(d.filesize) + Object.values(d.sizes ?? {}).reduce((n, s) => n + bytes(s?.filesize), 0)

/**
 * Yeni dosya (oluşturma, kopyalama, dosya değişimi) paketin depolama sınırını aşamaz. Dosyasız
 * güncellemede meta alanlar kayıtlı değerde kalır: `filesize: 0` ile kota, `filename` ile başka
 * sitenin dosyası hedeflenemez.
 */
export const enforceStorageLimit: CollectionBeforeChangeHook = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (operation === 'update' && !req.file && originalDoc) {
    for (const key of FILE_META) data[key] = originalDoc[key]
    return data
  }
  if (typeof data.filesize !== 'number') return data
  // Türevleri yalnızca sunucu üretir (görseller); başka türde istekten gelen `sizes` yok sayılır.
  if (!String(data.mimeType ?? '').startsWith('image/')) data.sizes = undefined
  const limitMB = (await planOf(req, data.tenant ?? originalDoc?.tenant))?.limits?.storageMB
  if (limitMB == null) return data
  // shortcut: tüm dosya boyutları çekilip toplanıyor; site başına binlerce dosyada SQL SUM'a geç.
  const { docs } = await req.payload.find({
    collection: 'media',
    where: {
      and: [
        { tenant: { equals: idOf(data.tenant ?? originalDoc?.tenant) } },
        ...(originalDoc?.id ? [{ id: { not_equals: originalDoc.id } }] : []),
      ],
    },
    select: { filesize: true, sizes: true },
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req,
  })
  const used = docs.reduce((sum, d) => sum + storedBytes(d as Sized), 0)
  if (used + storedBytes(data as Sized) > limitMB * 1024 * 1024) {
    throw deny(`Paketinizin depolama sınırı (${limitMB} MB) aşılıyor.`)
  }
  return data
}

/** Paketi bu eklentiyi içeren sitelerin kimlikleri (istek boyunca önbellekte). */
const tenantsWithPlugin = async (req: PayloadRequest, pluginId: string) => {
  const key = `plugin-tenants:${pluginId}`
  if (!(key in req.context)) {
    const plans = await req.payload.find({
      collection: 'plans',
      where: { plugins: { equals: pluginId } },
      select: {},
      pagination: false,
      overrideAccess: true,
      req,
    })
    const tenants = await req.payload.find({
      collection: 'tenants',
      where: { plan: { in: plans.docs.map((p) => p.id) } },
      select: {},
      pagination: false,
      overrideAccess: true,
      req,
    })
    req.context[key] = tenants.docs.map((t) => t.id)
  }
  return req.context[key] as number[]
}

/**
 * Eklenti koleksiyonunun erişim kurallarını paketle sınırlar: yalnızca paketi eklentiyi içeren
 * sitelerin kayıtları. Süper yönetici her zaman eklentinin kendi kuralına tabidir.
 */
export const gateByPlan = (collection: CollectionConfig, pluginId: string): CollectionConfig => {
  const gate =
    (op: 'read' | 'create' | 'update' | 'delete'): Access =>
    async (args) => {
      const base = await collection.access?.[op]?.(args)
      if (!base || isSuperAdmin(args.req.user)) return base ?? false
      if (op === 'create') {
        const plan = await planOf(args.req, args.data?.tenant)
        return Boolean(plan?.plugins?.includes(pluginId)) && base
      }
      const where: Where = { tenant: { in: await tenantsWithPlugin(args.req, pluginId) } }
      return base === true ? where : { and: [base, where] }
    }
  return {
    ...collection,
    access: {
      ...collection.access,
      read: gate('read'),
      create: gate('create'),
      update: gate('update'),
      delete: gate('delete'),
    },
  }
}

/** Registry'deki eklenti koleksiyonları, paket kapısıyla. */
export const gatedPluginCollections = plugins.flatMap((p) =>
  (p.collections ?? []).map((c) => gateByPlan(c, p.id)),
)
