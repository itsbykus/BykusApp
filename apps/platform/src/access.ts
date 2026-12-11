import type { Access, FieldAccess } from 'payload'

type TenantRow = { tenant?: unknown; roles?: string[] | null }
type MaybeUser = { roles?: string[] | null; tenants?: TenantRow[] | null } | null | undefined

/** İlişki alanı id ya da doldurulmuş nesne olabilir. */
export const idOf = (v: unknown) => (v && typeof v === 'object' ? (v as { id: unknown }).id : v)

export const isSuperAdmin = (user: MaybeUser): boolean =>
  Boolean(user?.roles?.includes('superadmin'))

/** Kullanıcının o sitedeki rolleri (owner/editor). */
export const tenantRoles = (user: MaybeUser, tenant: unknown): string[] =>
  user?.tenants?.find((t) => idOf(t.tenant) === idOf(tenant))?.roles ?? []

export const isTenantOwner = (user: MaybeUser, tenant: unknown): boolean =>
  isSuperAdmin(user) || tenantRoles(user, tenant).includes('owner')

/** Kullanıcının sahibi olduğu sitelerin kimlikleri. */
export const ownedTenantIds = (user: MaybeUser): unknown[] =>
  (user?.tenants ?? []).filter((t) => t.roles?.includes('owner')).map((t) => idOf(t.tenant))

/**
 * Owner bir kullanıcıyı yalnızca o kullanıcı tümüyle kendi sitelerinde editörse yönetebilir.
 * Başka bir sitede rolü olan (ya da sahip olan) hesabı değiştirmek o siteyi ele geçirmek olurdu.
 */
export const isManagedEditor = (target: MaybeUser, owned: unknown[]): boolean =>
  !isSuperAdmin(target) &&
  Boolean(target?.tenants?.length) &&
  (target?.tenants ?? []).every(
    (t) => owned.includes(idOf(t.tenant)) && (t.roles ?? []).every((r) => r === 'editor'),
  )

export const superAdminOnly: Access = ({ req }) => isSuperAdmin(req.user)

export const superAdminField: FieldAccess = ({ req }) => isSuperAdmin(req.user)

/**
 * Alan yalnızca belgenin sitesinin sahibi (ya da süper yönetici) tarafından yazılır. Güncellemede
 * kayıtlı belgenin sitesi esas alınır: istekteki `tenant` başka bir siteyi gösterebilir.
 */
export const tenantOwnerField: FieldAccess = ({ req, doc, data }) =>
  isTenantOwner(req.user, doc ? doc.tenant : data?.tenant)

export const authenticated: Access = ({ req }) => Boolean(req.user)
