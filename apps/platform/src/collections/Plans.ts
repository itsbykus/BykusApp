import type { CollectionConfig } from 'payload'
import { authenticated, superAdminOnly } from '../access'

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
    // Tema/eklenti kimlikleri; Faz 2'de registry'den seçilebilir listeye dönüşecek.
    { name: 'themes', label: 'İzinli temalar', type: 'text', hasMany: true },
    { name: 'plugins', label: 'İzinli eklentiler', type: 'text', hasMany: true },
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
