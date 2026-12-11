import { randomBytes } from 'node:crypto'
import { themeIds } from '@bykus/registry'
import { imageField, validateUrl } from '@bykus/sdk'
import type { CollectionConfig, Field, TextFieldSingleValidation } from 'payload'
import { authenticated, idOf, tenantOwnerField } from '../access'
import type { Plan } from '../payload-types'

export const FALLBACK_THEME = 'base'

/** Temel tema her pakette var (renderer'ın yedeği); diğerleri paketin izin listesinden. */
export const themeAllowed = (plan: Pick<Plan, 'themes'> | null | undefined, theme: string) =>
  theme === FALLBACK_THEME || Boolean(plan?.themes?.includes(theme))

const validateTheme: TextFieldSingleValidation = async (value, { data, previousValue, req }) => {
  if (!value) return true
  if (!themeIds.includes(value)) return `Tanımsız tema. Mevcut: ${themeIds.join(', ')}`
  // Paket sonradan daraltılırsa eski seçim kaydı engellemesin; renderer yine de yedeğe düşer.
  if (value === previousValue) return true
  const tenantId = idOf((data as { tenant?: unknown }).tenant)
  if (!tenantId) return true
  const tenant = await req.payload.findByID({
    collection: 'tenants',
    id: tenantId as number,
    depth: 1,
    req,
  })
  return themeAllowed(tenant.plan as Plan | null, value) || 'Paketiniz bu temayı içermiyor.'
}

const menu = (name: string, label: string, maxRows: number): Field => ({
  name,
  label,
  type: 'array',
  maxRows,
  labels: { singular: 'Bağlantı', plural: 'Bağlantılar' },
  admin: { initCollapsed: true },
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'label', label: 'Metin', type: 'text', required: true },
        { name: 'url', label: 'Adres', type: 'text', required: true, validate: validateUrl },
      ],
    },
  ],
})

// Kiracı başına tek kayıt (multi-tenant eklentisi isGlobal). Ziyaretçiler /api/render ile okur.
export const SiteSettings: CollectionConfig = {
  slug: 'site-settings',
  labels: { singular: 'Site ayarları', plural: 'Site ayarları' },
  access: {
    read: authenticated,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Genel',
          fields: [
            imageField('logo', 'Logo'),
            {
              name: 'description',
              label: 'Site açıklaması',
              type: 'textarea',
              maxLength: 300,
              admin: { description: 'Arama motorları ve paylaşımlar için kısa tanıtım.' },
            },
            {
              name: 'theme',
              label: 'Tema',
              type: 'text',
              defaultValue: FALLBACK_THEME,
              validate: validateTheme,
              // Tasarımı yalnızca site sahibi değiştirir; editör içerikle sınırlı.
              access: { create: tenantOwnerField, update: tenantOwnerField },
              admin: {
                description: `Mevcut: ${themeIds.join(', ')} (paketinizin izin verdikleri)`,
              },
            },
          ],
        },
        {
          label: 'Menüler',
          fields: [menu('headerMenu', 'Üst menü', 8), menu('footerMenu', 'Alt menü', 12)],
        },
        {
          label: 'SEO ve işletme',
          description: 'Arama motorları ve yanıt motorları için yapılandırılmış veri (JSON-LD).',
          fields: [
            imageField('ogImage', 'Varsayılan paylaşım görseli'),
            {
              name: 'business',
              label: 'İşletme',
              type: 'group',
              fields: [
                {
                  name: 'type',
                  label: 'Tür',
                  type: 'select',
                  defaultValue: 'Organization',
                  options: [
                    { label: 'Kurum / marka', value: 'Organization' },
                    { label: 'Yerel işletme (adresi olan)', value: 'LocalBusiness' },
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    { name: 'phone', label: 'Telefon', type: 'text', maxLength: 40 },
                    { name: 'email', label: 'E-posta', type: 'email' },
                  ],
                },
                {
                  name: 'address',
                  label: 'Adres',
                  type: 'group',
                  fields: [
                    { name: 'street', label: 'Sokak / cadde', type: 'text', maxLength: 200 },
                    {
                      type: 'row',
                      fields: [
                        { name: 'city', label: 'İlçe / şehir', type: 'text', maxLength: 100 },
                        { name: 'region', label: 'İl', type: 'text', maxLength: 100 },
                        { name: 'postalCode', label: 'Posta kodu', type: 'text', maxLength: 20 },
                        {
                          name: 'country',
                          label: 'Ülke',
                          type: 'text',
                          defaultValue: 'TR',
                          maxLength: 2,
                        },
                      ],
                    },
                  ],
                },
                {
                  name: 'sameAs',
                  label: 'Sosyal medya profilleri',
                  type: 'array',
                  maxRows: 10,
                  fields: [
                    {
                      name: 'url',
                      label: 'Adres',
                      type: 'text',
                      required: true,
                      validate: (v: unknown) =>
                        (typeof v === 'string' && /^https:\/\/\S+$/.test(v)) ||
                        'https:// ile başlamalı',
                    },
                  ],
                },
              ],
            },
            {
              name: 'indexNowKey',
              label: 'IndexNow anahtarı',
              type: 'text',
              admin: {
                readOnly: true,
                description: 'Yayınlanan sayfalar arama motorlarına bildirilir (otomatik).',
              },
              hooks: {
                // Herkese açık doğrulama anahtarı (/<anahtar>.txt); gizli değildir.
                beforeChange: [({ value }) => value || randomBytes(16).toString('hex')],
              },
            },
          ],
        },
      ],
    },
  ],
}
