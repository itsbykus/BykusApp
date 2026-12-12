import { idOf, isSuperAdmin, tenantRoles } from '@bykus/platform/access'
import {
  API_KEY_PREFIX,
  hashApiKey,
  PLATFORM_KEY_PREFIX,
  type PlatformScope,
  type Scope,
} from '@bykus/platform/api-keys'
import type { Plan, Tenant, User } from '@bykus/platform/payload-types'
import type { Payload } from 'payload'

/** Bir isteğin kimliği: anahtarın sitesi, paketi, kapsamları ve adına çalıştığı kullanıcı. */
export type KeyContext = {
  keyId: number
  tenant: Tenant
  plan: Plan | null
  scopes: Scope[]
  user: User & { collection: 'users' }
}

/**
 * `Authorization: Bearer bk_...` anahtarını çözer. Geçersiz, süresi dolmuş, askıdaki siteye ait ya
 * da kullanıcısı artık o sitede olmayan anahtar için null.
 */
export const resolveApiKey = async (
  payload: Payload,
  token: string | null | undefined,
): Promise<KeyContext | null> => {
  if (!token?.startsWith(API_KEY_PREFIX)) return null
  const key = (
    await payload.find({
      collection: 'api-keys',
      where: { keyHash: { equals: hashApiKey(token) } },
      depth: 0,
      limit: 1,
      overrideAccess: true,
    })
  ).docs[0]
  if (!key?.user || !key.tenant) return null
  if (key.expiresAt && Date.parse(key.expiresAt) <= Date.now()) return null

  const [tenant, user] = await Promise.all([
    payload
      .findByID({ collection: 'tenants', id: idOf(key.tenant) as number, depth: 1 })
      .catch(() => null),
    payload
      .findByID({ collection: 'users', id: idOf(key.user) as number, depth: 0 })
      .catch(() => null),
  ])
  if (tenant?.status !== 'active' || !user) return null
  if (!isSuperAdmin(user) && tenantRoles(user, tenant.id).length === 0) return null

  // Hook'suz yazım: her çağrı denetim kaydı üretmesin. Dakikada en fazla bir kez.
  if (!key.lastUsedAt || Date.now() - Date.parse(key.lastUsedAt) > 60_000) {
    await payload.db.updateOne({
      collection: 'api-keys',
      id: key.id,
      data: { lastUsedAt: new Date().toISOString() },
    })
  }

  return {
    keyId: key.id,
    tenant,
    plan: (tenant.plan as Plan | null) ?? null,
    scopes: (key.scopes ?? []) as Scope[],
    user: { ...user, collection: 'users' },
  }
}

/** Platform geneli anahtarın kimliği: süper yönetici ve platform kapsamları (site yok). */
export type PlatformContext = {
  keyId: number
  scopes: PlatformScope[]
  user: User & { collection: 'users' }
}

/** `Bearer bka_...`: geçersiz, süresi dolmuş ya da sahibi artık süper yönetici değilse null. */
export const resolvePlatformKey = async (
  payload: Payload,
  token: string | null | undefined,
): Promise<PlatformContext | null> => {
  if (!token?.startsWith(PLATFORM_KEY_PREFIX)) return null
  const key = (
    await payload.find({
      collection: 'platform-keys',
      where: { keyHash: { equals: hashApiKey(token) } },
      depth: 0,
      limit: 1,
      overrideAccess: true,
    })
  ).docs[0]
  if (!key?.user) return null
  if (key.expiresAt && Date.parse(key.expiresAt) <= Date.now()) return null
  const user = await payload
    .findByID({ collection: 'users', id: idOf(key.user) as number, depth: 0 })
    .catch(() => null)
  if (!user || !isSuperAdmin(user)) return null
  if (!key.lastUsedAt || Date.now() - Date.parse(key.lastUsedAt) > 60_000) {
    await payload.db.updateOne({
      collection: 'platform-keys',
      id: key.id,
      data: { lastUsedAt: new Date().toISOString() },
    })
  }
  return {
    keyId: key.id,
    scopes: (key.scopes ?? []) as PlatformScope[],
    user: { ...user, collection: 'users' },
  }
}
