import { defineBlock } from '../define'
import { headingField, imageField, introField, linkField } from '../fields'

export const hero = defineBlock({
  slug: 'hero',
  interfaceName: 'HeroBlock',
  labels: { singular: 'Giriş (hero)', plural: 'Giriş (hero)' },
  fields: [
    { name: 'heading', label: 'Başlık', type: 'text', required: true },
    introField,
    imageField('image', 'Görsel'),
    linkField('primaryAction', 'Ana buton'),
    linkField('secondaryAction', 'İkinci buton'),
  ],
})

export const features = defineBlock({
  slug: 'features',
  interfaceName: 'FeaturesBlock',
  labels: { singular: 'Özellikler', plural: 'Özellikler' },
  fields: [
    headingField,
    introField,
    {
      name: 'items',
      label: 'Özellikler',
      type: 'array',
      minRows: 1,
      maxRows: 12,
      fields: [
        { name: 'title', label: 'Başlık', type: 'text', required: true },
        { name: 'text', label: 'Metin', type: 'textarea' },
        imageField('icon', 'İkon / görsel'),
      ],
    },
  ],
})

export const gallery = defineBlock({
  slug: 'gallery',
  interfaceName: 'GalleryBlock',
  labels: { singular: 'Galeri', plural: 'Galeriler' },
  fields: [
    headingField,
    {
      name: 'images',
      label: 'Görseller',
      type: 'array',
      minRows: 1,
      maxRows: 48,
      fields: [
        imageField('image', 'Görsel', true),
        { name: 'caption', label: 'Alt yazı', type: 'text' },
      ],
    },
  ],
})

export const faq = defineBlock({
  slug: 'faq',
  interfaceName: 'FaqBlock',
  labels: { singular: 'SSS', plural: 'SSS' },
  fields: [
    headingField,
    {
      name: 'items',
      label: 'Sorular',
      type: 'array',
      minRows: 1,
      maxRows: 50,
      fields: [
        { name: 'question', label: 'Soru', type: 'text', required: true },
        { name: 'answer', label: 'Cevap', type: 'textarea', required: true },
      ],
    },
  ],
})

export const contact = defineBlock({
  slug: 'contact',
  interfaceName: 'ContactBlock',
  labels: { singular: 'İletişim', plural: 'İletişim' },
  fields: [
    headingField,
    introField,
    { name: 'email', label: 'E-posta', type: 'email' },
    { name: 'phone', label: 'Telefon', type: 'text' },
    { name: 'address', label: 'Adres', type: 'textarea' },
    {
      name: 'showForm',
      label: 'İletişim formu göster',
      type: 'checkbox',
      defaultValue: true,
      admin: { description: 'Mesajlar panelde "Gelen mesajlar" altında toplanır.' },
    },
  ],
})

export const cta = defineBlock({
  slug: 'cta',
  interfaceName: 'CtaBlock',
  labels: { singular: 'Çağrı (CTA)', plural: 'Çağrılar (CTA)' },
  fields: [
    { name: 'heading', label: 'Başlık', type: 'text', required: true },
    introField,
    linkField('action', 'Buton', true),
  ],
})

export const text = defineBlock({
  slug: 'text',
  interfaceName: 'TextBlock',
  labels: { singular: 'Metin', plural: 'Metinler' },
  // Editör belirtilmez: platformun varsayılan Lexical editörü kullanılır.
  fields: [{ name: 'content', label: 'İçerik', type: 'richText', required: true }],
})

export const pricing = defineBlock({
  slug: 'pricing',
  interfaceName: 'PricingBlock',
  labels: { singular: 'Fiyat', plural: 'Fiyatlar' },
  fields: [
    headingField,
    introField,
    {
      name: 'plans',
      label: 'Paketler',
      type: 'array',
      minRows: 1,
      maxRows: 6,
      fields: [
        { name: 'name', label: 'Ad', type: 'text', required: true },
        { name: 'price', label: 'Fiyat', type: 'text', required: true },
        { name: 'period', label: 'Dönem', type: 'text' },
        { name: 'features', label: 'Özellikler', type: 'text', hasMany: true },
        { name: 'highlighted', label: 'Öne çıkar', type: 'checkbox', defaultValue: false },
        linkField('action', 'Buton'),
      ],
    },
  ],
})

/** Her temanın render etmesi gereken çekirdek bloklar. Sıra panelde görünen sıradır. */
export const coreBlocks = [hero, text, features, gallery, pricing, faq, cta, contact]
