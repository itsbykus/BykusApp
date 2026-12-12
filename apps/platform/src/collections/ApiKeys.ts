import type { Access, CollectionBeforeChangeHook, CollectionConfig, Endpoint, Where } from 'payload'
import { authenticated, idOf, isSuperAdmin, ownedTenantIds } from '../access'
import { generateApiKey, hashApiKey, SCOPES } from '../api-keys'
import { IMPERSONATION_DENIED, isImpersonating } from '../impersonation'

/** Kendi anahtarı ya da sahibi olduğu sitenin anahtarları (iptal için). */
const ownOrSiteOwner: Access = ({ req }) => {
  if (!req.user) return false
  if (isSuperAdmin(req.user)) return true
  const where: Where = {
    or: [{ user: { equals: req.user.id } }, { tenant: { in: ownedTenantIds(req.user) } }],
  }
  return where
}

export const ROTATE = 'api-key-rotate'

/** Anahtar, oluşturan kullanıcının yetkileriyle çalışır: kullanıcı ve özet istekle değiştirilemez. */
export const pinIdentity: CollectionBeforeChangeHook = ({ data, operation, originalDoc, req }) => {
  if (operation === 'create') {
    // Panel/API'de anahtar oluşturan kullanıcıya bağlanır; kullanıcısız yerel API (test, seed) verir.
    if (req.user) data.user = req.user.id
    data.keyHash = undefined
    data.keyPrefix = undefined
    return data
  }
  data.user = originalDoc?.user
  if (!req.context[ROTATE]) {
    data.keyHash = originalDoc?.keyHash
    data.keyPrefix = originalDoc?.keyPrefix
  }
  return data
}

/**
 * POST /api/<koleksiyon>/:id/generate → { key }. Yeni anahtar üretir, eskisi geçersiz olur. Yalnızca
 * anahtarın kendi kullanıcısı: başkasının (ör. sahibin) yetkisiyle çalışan anahtar alınamaz.
 */
export const keyGenerateEndpoint = (
  collection: 'api-keys' | 'platform-keys',
  makeKey: () => string,
): Endpoint => ({
  path: '/:id/generate',
  method: 'post',
  handler: async (req) => {
    if (!req.user) return Response.json({ error: 'Giriş gerekli' }, { status: 401 })
    if (isImpersonating(req)) return Response.json({ error: IMPERSONATION_DENIED }, { status: 403 })
    const id = Number(req.routeParams?.id)
    const doc = await req.payload
      .findByID({ collection, id, depth: 0, user: req.user, overrideAccess: false, req })
      .catch(() => null)
    if (!doc || idOf(doc.user) !== req.user.id) {
      return Response.json(
        { error: 'Yalnızca kendi anahtarınızı üretebilirsiniz.' },
        { status: 403 },
      )
    }
    const key = makeKey()
    await req.payload.update({
      collection,
      id,
      data: { keyHash: hashApiKey(key), keyPrefix: `${key.slice(0, 10)}…` },
      context: { [ROTATE]: true },
      overrideAccess: true,
      req,
    })
    return Response.json({ key }, { headers: { 'Cache-Control': 'no-store' } })
  },
})

export const generateEndpoint = keyGenerateEndpoint('api-keys', generateApiKey)

export const ApiKeys: CollectionConfig = {
  slug: 'api-keys',
  labels: { singular: 'API anahtarı', plural: 'API anahtarları' },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'keyPrefix', 'scopes', 'user', 'lastUsedAt'],
    description:
      'AI ajanları (MCP) için anahtarlar. Anahtar, oluşturan kullanıcının yetkileriyle ve seçilen kapsamlarla çalışır.',
  },
  access: {
    read: authenticated,
    create: authenticated,
    update: ownOrSiteOwner,
    delete: ownOrSiteOwner,
  },
  hooks: { beforeChange: [pinIdentity] },
  endpoints: [generateEndpoint],
  fields: [
    { name: 'name', label: 'Ad', type: 'text', required: true, maxLength: 100 },
    {
      name: 'scopes',
      label: 'Kapsamlar',
      type: 'select',
      hasMany: true,
      required: true,
      defaultValue: ['content:read'],
      options: SCOPES.map((s) => ({ ...s })),
    },
    {
      name: 'expiresAt',
      label: 'Son geçerlilik',
      type: 'date',
      admin: { description: 'Boşsa süresiz.' },
    },
    {
      name: 'generate',
      type: 'ui',
      admin: { components: { Field: '/components/ApiKeyGenerate#ApiKeyGenerate' } },
    },
    {
      name: 'user',
      label: 'Kullanıcı',
      type: 'relationship',
      relationTo: 'users',
      admin: { readOnly: true, position: 'sidebar' },
    },
    {
      name: 'keyPrefix',
      label: 'Anahtar',
      type: 'text',
      admin: { readOnly: true, position: 'sidebar' },
    },
    {
      name: 'lastUsedAt',
      label: 'Son kullanım',
      type: 'date',
      admin: { readOnly: true, position: 'sidebar' },
    },
    // Yalnızca özet; API yanıtlarında hiç görünmez.
    { name: 'keyHash', type: 'text', hidden: true, index: true },
  ],
}
