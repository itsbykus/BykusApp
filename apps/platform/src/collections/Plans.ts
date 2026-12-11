import { pluginIds, themeIds } from '@bykus/registry'
import type { CollectionConfig } from 'payload'
import { authenticated, superAdminOnly } from '../access'
import { oneOf } from '../validate'

export const Plans: CollectionConfig = {
  slug: 'plans',
  labels: { singular: 'Paket', plural: 'Paketler' },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'slug'],
  },
  access: {
    read: authenticated,
    create: superAdminOnly,
    update: superAdminOnly,
    delete: superAdminOnly,
  },
  fields: [
    { name: 'name', label: 'Ad', type: 'text', required: true },
    { name: 'slug', type: 'text', required: true, unique: true, index: true },
    // select yerine text: Postgres'te select enum olur, her yeni tema/eklenti migration isterdi.
    {
      name: 'themes',
      label: 'İzinli temalar',
      type: 'text',
      hasMany: true,
      validate: oneOf(themeIds),
      admin: { description: `Mevcut: ${themeIds.join(', ') || '(yok)'}` },
    },
    {
      name: 'plugins',
      label: 'İzinli eklentiler',
      type: 'text',
      hasMany: true,
      validate: oneOf(pluginIds),
      admin: { description: `Mevcut: ${pluginIds.join(', ') || '(yok)'}` },
    },
    {
      name: 'limits',
      label: 'Limitler',
      type: 'group',
      fields: [
        { name: 'maxPages', label: 'En fazla sayfa', type: 'number', min: 0 },
        { name: 'storageMB', label: 'Depolama (MB)', type: 'number', min: 0 },
        { name: 'customDomain', label: 'Özel alan adı', type: 'checkbox', defaultValue: false },
      ],
    },
  ],
}
