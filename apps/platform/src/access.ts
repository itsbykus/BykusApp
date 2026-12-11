import type { Access, FieldAccess } from 'payload'

type MaybeUser = { roles?: string[] | null } | null | undefined

export const isSuperAdmin = (user: MaybeUser): boolean =>
  Boolean(user?.roles?.includes('superadmin'))

export const superAdminOnly: Access = ({ req }) => isSuperAdmin(req.user)

export const superAdminField: FieldAccess = ({ req }) => isSuperAdmin(req.user)

export const authenticated: Access = ({ req }) => Boolean(req.user)
