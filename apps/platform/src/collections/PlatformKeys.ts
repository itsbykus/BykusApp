import type { CollectionConfig } from 'payload'
import { superAdminOnly } from '../access'
import { generatePlatformKey, PLATFORM_SCOPES } from '../api-keys'
import { keyGenerateEndpoint, pinIdentity } from './ApiKeys'

export const platformKeyGenerateEndpoint = keyGenerateEndpoint('platform-keys', generatePlatformKey)

/**
 * Platform geneli MCP anahtarları (süper yönetici): siteler arası yönetim araçları (`bka_` öneki).
 * Kiracıya bağlı değildir; site içeriğini değiştirmez (bunun için site anahtarı). Anahtar oluşturan
 * süper yöneticinin yetkisiyle çalışır; o kişi süper yönetici olmaktan çıkınca anahtar geçersizdir.
 */
export const PlatformKeys: CollectionConfig = {
  slug: 'platform-keys',
  labels: { singular: 'Platform anahtarı', plural: 'Platform anahtarları' },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'keyPrefix', 'scopes', 'user', 'lastUsedAt'],
    description: 'Siteler arası MCP araçları için süper yönetici anahtarları.',
  },
  access: {
    read: superAdminOnly,
    create: superAdminOnly,
    update: superAdminOnly,
    delete: superAdminOnly,
  },
  hooks: { beforeChange: [pinIdentity] },
  endpoints: [platformKeyGenerateEndpoint],
  fields: [
    { name: 'name', label: 'Ad', type: 'text', required: true, maxLength: 100 },
    {
      name: 'scopes',
      label: 'Kapsamlar',
      type: 'select',
      hasMany: true,
      required: true,
      defaultValue: ['platform:read'],
      options: PLATFORM_SCOPES.map((s) => ({ ...s })),
    },
    {
      name: 'expiresAt',
      label: 'Son geçerlilik',
      type: 'date',
      admin: { description: 'Boşsa süresiz.' },
    },
    {
      name: 'generate',
      type: 'ui',
      admin: { components: { Field: '/components/ApiKeyGenerate#ApiKeyGenerate' } },
    },
    {
      name: 'user',
      label: 'Kullanıcı',
      type: 'relationship',
      relationTo: 'users',
      admin: { readOnly: true, position: 'sidebar' },
    },
    {
      name: 'keyPrefix',
      label: 'Anahtar',
      type: 'text',
      admin: { readOnly: true, position: 'sidebar' },
    },
    {
      name: 'lastUsedAt',
      label: 'Son kullanım',
      type: 'date',
      admin: { readOnly: true, position: 'sidebar' },
    },
    { name: 'keyHash', type: 'text', hidden: true, index: true },
  ],
}
