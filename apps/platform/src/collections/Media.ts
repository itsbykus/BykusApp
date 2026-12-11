import type { CollectionConfig } from 'payload'
import { authenticated } from '../access'
import { enforceStorageLimit } from '../plan'

export const Media: CollectionConfig = {
  slug: 'media',
  labels: { singular: 'Medya', plural: 'Medya' },
  access: {
    // Yayındaki sitelerin görselleri herkese açık.
    read: () => true,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  hooks: { beforeChange: [enforceStorageLimit] },
  fields: [{ name: 'alt', label: 'Alternatif metin', type: 'text', required: true }],
  upload: {
    // SVG bilerek yok: içinde script taşıyabilir (XSS).
    mimeTypes: [
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/avif',
      'image/gif',
      'application/pdf',
    ],
  },
}
