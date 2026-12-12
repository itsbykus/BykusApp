import type { CollectionConfig } from 'payload'
import { authenticated, superAdminOnly } from '../access'
import { removeCustomHostname, syncCustomHostname } from '../custom-hostnames'

// RFC 1123 hostname, küçük harf; port, yol ve şema kabul edilmez.
const HOSTNAME =
  /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/

export const Domains: CollectionConfig = {
  slug: 'domains',
  labels: { singular: 'Alan adı', plural: 'Alan adları' },
  admin: {
    useAsTitle: 'hostname',
    defaultColumns: ['hostname', 'tenant', 'primary'],
  },
  access: {
    read: authenticated,
    create: superAdminOnly,
    update: superAdminOnly,
    delete: superAdminOnly,
  },
  hooks: {
    beforeChange: [syncCustomHostname],
    afterDelete: [removeCustomHostname],
  },
  fields: [
    {
      name: 'hostname',
      label: 'Alan adı',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      hooks: {
        beforeValidate: [
          ({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value),
        ],
      },
      validate: (value: unknown) =>
        (typeof value === 'string' && HOSTNAME.test(value)) ||
        'Geçerli bir alan adı girin (örn. ornek.com)',
    },
    { name: 'primary', label: 'Birincil', type: 'checkbox', defaultValue: false },
    // Cloudflare for SaaS (yalnızca özel alan adları; bkz. custom-hostnames.ts).
    { name: 'cloudflareId', type: 'text', admin: { hidden: true } },
    {
      name: 'sslStatus',
      label: 'Cloudflare durumu',
      type: 'text',
      admin: {
        readOnly: true,
        position: 'sidebar',
        description:
          'Özel alan adlarında: müşteri CNAME kaydını platformun site adresine yönlendirince "active" olur. Yenilemek için kaydedin.',
      },
    },
  ],
}
