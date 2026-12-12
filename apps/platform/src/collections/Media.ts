import type { CollectionConfig } from 'payload'
import { authenticated } from '../access'
import { enforceStorageLimit } from '../plan'

export const Media: CollectionConfig = {
  slug: 'media',
  labels: { singular: 'Medya', plural: 'Medya' },
  access: {
    // Dosyalar (/api/media/file/...) yayındaki siteler için herkese açık; kayıt listesi ve meta veri
    // yalnızca giriş yapmış kullanıcılara (çoklu kiracı eklentisi kendi siteleriyle sınırlar).
    read: ({ req, isReadingStaticFile }) => Boolean(req.user) || Boolean(isReadingStaticFile),
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  hooks: { beforeChange: [enforceStorageLimit] },
  fields: [{ name: 'alt', label: 'Alternatif metin', type: 'text', required: true }],
  upload: {
    // Görseller için WebP boyutları (srcset); türevler de depolama kotasına sayılır (plan.ts).
    imageSizes: [
      { name: 'sm', width: 640, formatOptions: { format: 'webp', options: { quality: 78 } } },
      { name: 'md', width: 1024, formatOptions: { format: 'webp', options: { quality: 78 } } },
      { name: 'lg', width: 1600, formatOptions: { format: 'webp', options: { quality: 78 } } },
    ],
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
