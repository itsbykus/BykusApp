import { validateUrl } from '@bykus/sdk'
import type { CollectionConfig, TextFieldSingleValidation } from 'payload'
import { authenticated, idOf } from '../access'
import { purgePageCache } from '../cdn'

const PATH = /^\/[a-z0-9\-/._~%]*$/i

const validateFrom: TextFieldSingleValidation = async (value, { data, id, req }) => {
  if (!value || !PATH.test(value) || value.startsWith('//')) {
    return 'Eski yol / ile başlamalı (ör. /eski-sayfa).'
  }
  const tenant = idOf((data as { tenant?: unknown }).tenant)
  if (!tenant) return true
  const dup = await req.payload.find({
    collection: 'redirects',
    where: {
      and: [
        { from: { equals: value } },
        { tenant: { equals: tenant } },
        ...(id ? [{ id: { not_equals: id } }] : []),
      ],
    },
    limit: 1,
    depth: 0,
    req,
  })
  return dup.docs.length === 0 || 'Bu yol için zaten bir yönlendirme var.'
}

// Sayfa bulunamayınca renderer buraya bakar (ör. taşınan ya da silinen sayfalar).
export const Redirects: CollectionConfig = {
  slug: 'redirects',
  labels: { singular: 'Yönlendirme', plural: 'Yönlendirmeler' },
  admin: { useAsTitle: 'from', defaultColumns: ['from', 'to', 'type'] },
  access: {
    read: authenticated,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  hooks: {
    afterChange: [
      ({ doc, previousDoc, req }) =>
        purgePageCache(req, idOf(doc.tenant), [
          ...new Set([doc.from, previousDoc?.from].filter(Boolean) as string[]),
        ]).then(() => doc),
    ],
    afterDelete: [
      ({ doc, req }) => purgePageCache(req, idOf(doc.tenant), [doc.from]).then(() => doc),
    ],
  },
  fields: [
    {
      name: 'from',
      label: 'Eski yol',
      type: 'text',
      required: true,
      index: true,
      validate: validateFrom,
      hooks: {
        // Renderer yolu sondaki / olmadan arar.
        beforeValidate: [
          ({ value }) =>
            typeof value === 'string' ? value.trim().replace(/(.)\/+$/, '$1') : value,
        ],
      },
    },
    {
      name: 'to',
      label: 'Yeni adres',
      type: 'text',
      required: true,
      validate: validateUrl,
      admin: { description: 'Sitede bir yol (/yeni-sayfa) ya da https:// ile tam adres.' },
    },
    {
      name: 'type',
      label: 'Tür',
      type: 'select',
      required: true,
      defaultValue: '301',
      options: [
        { label: 'Kalıcı (301)', value: '301' },
        { label: 'Geçici (302)', value: '302' },
      ],
    },
  ],
}
