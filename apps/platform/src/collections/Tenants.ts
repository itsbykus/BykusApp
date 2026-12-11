import { themeIds } from '@bykus/registry'
import type { CollectionConfig } from 'payload'
import { authenticated, superAdminOnly } from '../access'
import { oneOf } from '../validate'

export const Tenants: CollectionConfig = {
  slug: 'tenants',
  labels: { singular: 'Site', plural: 'Siteler' },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'slug', 'plan', 'status'],
  },
  access: {
    read: authenticated,
    create: superAdminOnly,
    update: superAdminOnly,
    delete: superAdminOnly,
  },
  fields: [
    { name: 'name', label: 'Ad', type: 'text', required: true },
    {
      name: 'slug',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      validate: (value: unknown) =>
        (typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) ||
        'Sadece küçük harf, rakam ve tire',
    },
    {
      name: 'status',
      label: 'Durum',
      type: 'select',
      required: true,
      defaultValue: 'active',
      options: [
        { label: 'Aktif', value: 'active' },
        { label: 'Askıda', value: 'suspended' },
      ],
    },
    { name: 'plan', label: 'Paket', type: 'relationship', relationTo: 'plans' },
    {
      name: 'theme',
      label: 'Tema',
      type: 'text',
      defaultValue: 'base',
      validate: oneOf(themeIds),
      admin: { description: `Mevcut: ${themeIds.join(', ')}` },
    },
  ],
}
