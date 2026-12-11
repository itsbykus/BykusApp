import type { CollectionConfig } from 'payload'
import { authenticated, superAdminOnly } from '../access'

// Ziyaretçi formlarından gelen mesajlar. Yalnızca /api/forms/submit yazar (sunucu tarafı);
// panelde site ekibi okur, durumunu değiştirir, siler.
export const FormSubmissions: CollectionConfig = {
  slug: 'form-submissions',
  labels: { singular: 'Gelen mesaj', plural: 'Gelen mesajlar' },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'email', 'status', 'path', 'createdAt'],
  },
  defaultSort: '-createdAt',
  access: {
    read: authenticated,
    create: superAdminOnly,
    update: authenticated,
    delete: authenticated,
  },
  fields: [
    {
      name: 'status',
      label: 'Durum',
      type: 'select',
      required: true,
      defaultValue: 'new',
      options: [
        { label: 'Yeni', value: 'new' },
        { label: 'Okundu', value: 'read' },
        { label: 'Arşiv', value: 'archived' },
      ],
      admin: { position: 'sidebar' },
    },
    // Ziyaretçi verisi değiştirilmez: panelde salt okunur, API'de güncellenemez.
    ...(
      [
        { name: 'name', label: 'Ad', type: 'text', required: true, maxLength: 100 },
        { name: 'email', label: 'E-posta', type: 'email', required: true },
        { name: 'phone', label: 'Telefon', type: 'text', maxLength: 40 },
        { name: 'message', label: 'Mesaj', type: 'textarea', required: true, maxLength: 5000 },
        { name: 'path', label: 'Sayfa', type: 'text', maxLength: 200 },
      ] as const
    ).map((f) => ({
      ...f,
      admin: { readOnly: true },
      access: { update: () => false },
    })),
  ],
}
