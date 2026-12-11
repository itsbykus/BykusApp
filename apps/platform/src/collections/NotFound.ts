import type { CollectionConfig } from 'payload'
import { authenticated, superAdminOnly } from '../access'

// Bulunamayan adresler: renderer 404 verdiğinde platform yazar (render.ts). Site ekibi okur ve
// yönlendirme ekleyip kaydı siler.
export const NOT_FOUND_SLUG = 'not-found'
/** Site başına en fazla bu kadar farklı yol (botların rastgele adresleri tabloyu şişirmesin). */
export const NOT_FOUND_LIMIT = 500

export const NotFound: CollectionConfig = {
  slug: NOT_FOUND_SLUG,
  labels: { singular: '404 kaydı', plural: '404 kayıtları' },
  admin: {
    useAsTitle: 'path',
    defaultColumns: ['path', 'hits', 'lastSeenAt'],
    description: 'Ziyaretçilerin bulamadığı adresler. Gerekiyorsa Yönlendirmeler’e ekleyin.',
  },
  defaultSort: '-hits',
  access: {
    read: authenticated,
    create: superAdminOnly,
    update: superAdminOnly,
    delete: authenticated,
  },
  fields: [
    { name: 'path', label: 'Yol', type: 'text', required: true, index: true },
    { name: 'hits', label: 'Sayı', type: 'number', defaultValue: 1 },
    { name: 'lastSeenAt', label: 'Son görülme', type: 'date' },
  ],
}
