import type { CollectionConfig } from 'payload'
import { authenticated, isSuperAdmin, superAdminField, superAdminOnly } from '../access'

export const Users: CollectionConfig = {
  slug: 'users',
  labels: { singular: 'Kullanıcı', plural: 'Kullanıcılar' },
  admin: {
    useAsTitle: 'email',
    defaultColumns: ['email', 'roles'],
  },
  auth: {
    maxLoginAttempts: 5,
    lockTime: 10 * 60 * 1000,
  },
  access: {
    admin: ({ req }) => Boolean(req.user),
    read: authenticated,
    create: superAdminOnly,
    // Owner'ın kendi kiracısına kullanıcı eklemesi Faz 4'te açılacak.
    update: ({ req }) => isSuperAdmin(req.user) || { id: { equals: req.user?.id } },
    delete: superAdminOnly,
  },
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
    },
  ],
}
