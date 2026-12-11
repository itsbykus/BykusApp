import type { Access, CollectionBeforeChangeHook, CollectionConfig, PayloadRequest } from 'payload'
import { APIError } from 'payload'
import {
  authenticated,
  idOf,
  isManagedEditor,
  isSuperAdmin,
  ownedTenantIds,
  superAdminField,
} from '../access'

/** Owner'ın yönetebildiği kullanıcılar (istek boyunca önbellekte). */
const manageableUserIds = async (req: PayloadRequest): Promise<number[]> => {
  const owned = ownedTenantIds(req.user)
  if (!owned.length) return []
  if (!('manageable-users' in req.context)) {
    const { docs } = await req.payload.find({
      collection: 'users',
      where: { 'tenants.tenant': { in: owned } },
      select: { roles: true, tenants: true },
      depth: 0,
      pagination: false,
      overrideAccess: true,
      req,
    })
    req.context['manageable-users'] = docs.filter((u) => isManagedEditor(u, owned)).map((u) => u.id)
  }
  return req.context['manageable-users'] as number[]
}

const updateAccess: Access = async ({ req }) => {
  if (!req.user) return false
  if (isSuperAdmin(req.user)) return true
  return { id: { in: [req.user.id, ...(await manageableUserIds(req))] } }
}

const deleteAccess: Access = async ({ req }) => {
  if (isSuperAdmin(req.user)) return true
  const ids = await manageableUserIds(req)
  return ids.length > 0 && { id: { in: ids } }
}

const deny = (message: string) => new APIError(message, 403, undefined, true)

/** Owner yalnızca kendi sitelerine, yalnızca editör rolüyle atama yapar; kendi atamasını değiştiremez. */
const guardTenantAssignments: CollectionBeforeChangeHook = ({
  data,
  originalDoc,
  operation,
  req,
}) => {
  // Kullanıcısız yerel API (seed, sistem işleri) güvenilir; süper yönetici serbest.
  if (!req.user || isSuperAdmin(req.user) || data.tenants === undefined) return data
  if (operation === 'update' && originalDoc?.id === req.user.id) {
    return { ...data, tenants: originalDoc.tenants }
  }
  const owned = ownedTenantIds(req.user)
  const rows: { tenant?: unknown; roles?: string[] }[] = data.tenants ?? []
  if (!rows.length) throw deny('Kullanıcı en az bir siteye bağlı olmalı.')
  const ok = rows.every(
    (r) =>
      owned.includes(idOf(r.tenant)) &&
      Boolean(r.roles?.length) &&
      r.roles?.every((role) => role === 'editor'),
  )
  if (!ok) throw deny('Yalnızca kendi sitenize editör ekleyebilirsiniz.')
  return data
}

export const Users: CollectionConfig = {
  slug: 'users',
  labels: { singular: 'Kullanıcı', plural: 'Kullanıcılar' },
  admin: {
    useAsTitle: 'email',
    defaultColumns: ['email', 'name', 'tenants'],
  },
  auth: {
    maxLoginAttempts: 5,
    lockTime: 10 * 60 * 1000,
  },
  access: {
    admin: ({ req }) => Boolean(req.user),
    // Çoklu kiracı eklentisi listeyi ortak sitelerle sınırlar.
    read: authenticated,
    // Site sahibi kendi sitesine editör ekler; atamalar guardTenantAssignments ile denetlenir.
    create: ({ req }) => isSuperAdmin(req.user) || ownedTenantIds(req.user).length > 0,
    update: updateAccess,
    delete: deleteAccess,
  },
  hooks: { beforeChange: [guardTenantAssignments] },
  fields: [
    {
      name: 'name',
      label: 'Ad Soyad',
      type: 'text',
    },
    {
      name: 'roles',
      label: 'Platform rolü',
      type: 'select',
      hasMany: true,
      required: true,
      defaultValue: ['user'],
      saveToJWT: true,
      options: [
        { label: 'Süper yönetici', value: 'superadmin' },
        { label: 'Kullanıcı', value: 'user' },
      ],
      access: {
        create: superAdminField,
        update: superAdminField,
      },
      admin: { condition: (_, __, { user }) => isSuperAdmin(user) },
    },
  ],
}
