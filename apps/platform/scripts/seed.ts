// Yerel geliştirme için demo site: http://demo.localhost:4321
// Kullanım: pnpm --filter @bykus/platform seed   (DB açık olmalı: pnpm --filter @bykus/platform db)
// İçerik hayalidir; gerçek müşteri verisi eklemeyin (repo public).
import { randomBytes } from 'node:crypto'
import { getPayload, type Payload } from 'payload'
import sharp from 'sharp'
import config from '../src/payload.config'

if (process.env.NODE_ENV === 'production') throw new Error('seed üretimde çalıştırılamaz')

const payload = await getPayload({ config })

/**
 * Yerel giriş hesapları (yoksa): süper yönetici ve demo site sahibi. Şifre rastgele üretilir ve yalnızca
 * konsola yazılır; e-postalar örnek alan adında (gerçek kişi yok).
 */
const ensureUsers = async (p: Payload, tenantId: number) => {
  const accounts = [
    { email: 'admin@example.test', roles: ['superadmin' as const], tenants: [] },
    {
      email: 'sahip@example.test',
      roles: ['user' as const],
      tenants: [{ tenant: tenantId, roles: ['owner' as const] }],
    },
  ]
  for (const a of accounts) {
    const found = await p.find({
      collection: 'users',
      where: { email: { equals: a.email } },
      limit: 1,
    })
    if (found.docs.length) continue
    const password = randomBytes(9).toString('base64url')
    await p.create({ collection: 'users', data: { ...a, password } })
    p.logger.info(`Giriş: ${a.email} / ${password}  (http://localhost:3000/admin)`)
  }
}

const existing = await payload.find({ collection: 'tenants', where: { slug: { equals: 'demo' } } })
if (existing.docs.length) {
  await ensureUsers(payload, existing.docs[0].id)
  payload.logger.info('Demo site zaten var: http://demo.localhost:4321')
  process.exit(0)
}

const paragraph = (text: string) => ({
  type: 'paragraph',
  version: 1,
  direction: 'ltr' as const,
  format: '' as const,
  indent: 0,
  textFormat: 0,
  children: [{ type: 'text', version: 1, text, format: 0, style: '', mode: 'normal', detail: 0 }],
})
const richText = (...texts: string[]) => ({
  root: {
    type: 'root',
    version: 1,
    direction: 'ltr' as const,
    format: '' as const,
    indent: 0,
    children: texts.map(paragraph),
  },
})

// Soyut, telifsiz demo görseli (SVG → JPEG).
const picture = (hue: number) =>
  sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1500">
      <rect width="1200" height="1500" fill="hsl(${hue} 35% 88%)"/>
      <circle cx="820" cy="420" r="300" fill="hsl(${hue} 45% 62%)"/>
      <rect x="140" y="760" width="760" height="560" rx="36" fill="hsl(${hue + 30} 40% 40%)"/>
      <circle cx="360" cy="560" r="140" fill="hsl(${hue - 20} 55% 75%)"/>
    </svg>`),
  )
    .jpeg({ quality: 82 })
    .toBuffer()

const plan = await payload.create({
  collection: 'plans',
  data: { name: 'Demo', slug: 'demo', themes: ['base'], plugins: [] },
})
const tenant = await payload.create({
  collection: 'tenants',
  data: { name: 'Lale Kahve', slug: 'demo', status: 'active', plan: plan.id },
})
await payload.create({
  collection: 'domains',
  data: { hostname: 'demo.localhost', tenant: tenant.id, primary: true },
})

const upload = async (name: string, alt: string, hue: number) => {
  const data = await picture(hue)
  return payload.create({
    collection: 'media',
    data: { alt, tenant: tenant.id },
    file: { data, mimetype: 'image/jpeg', name, size: data.length },
  })
}
const heroImage = await upload('demo-giris.jpg', 'Kahve dükkânının vitrini', 205)
const g1 = await upload('demo-salon.jpg', 'Pencere kenarı masalar', 30)
const g2 = await upload('demo-tezgah.jpg', 'Demleme tezgâhı', 160)
const g3 = await upload('demo-bahce.jpg', 'Arka bahçe', 95)

await payload.create({
  collection: 'pages',
  data: {
    tenant: tenant.id,
    title: 'Ana sayfa',
    path: '/',
    _status: 'published',
    seo: {
      description:
        'Kadıköy’de her sabah taze kavrulmuş kahve, sakin çalışma masaları ve çekirdek satışı. Örnek demo site.',
    },
    layout: [
      {
        blockType: 'hero',
        heading: 'Sokağın köşesinde, her sabah taze kavrulmuş kahve',
        intro:
          'Çekirdeklerimizi haftada iki kez dükkânda kavuruyoruz. Oturup çalışmak ya da yolda bir fincan almak için uğrayın.',
        image: heroImage.id,
        primaryAction: { label: 'Hikâyemiz', url: '/hakkimizda' },
        secondaryAction: { label: 'Bizi arayın', url: 'tel:+900000000000' },
      },
      {
        blockType: 'features',
        heading: 'Burada neler var',
        intro: 'Küçük bir dükkân, birkaç iyi alışkanlık.',
        items: [
          { title: 'Dükkânda kavurma', text: 'Her salı ve cuma sabahı küçük partiler halinde.' },
          { title: 'Sessiz köşe', text: 'Arka salonda priz ve sakin masa her zaman var.' },
          { title: 'Çekirdek satışı', text: 'İstediğiniz demleme yöntemine göre öğütüyoruz.' },
        ],
      },
      {
        blockType: 'gallery',
        heading: 'Dükkândan',
        images: [
          { image: g1.id, caption: 'Pencere kenarı' },
          { image: g2.id, caption: 'Demleme tezgâhı' },
          { image: g3.id, caption: 'Arka bahçe' },
        ],
      },
      {
        blockType: 'pricing',
        heading: 'Fincan fiyatları',
        intro: 'Bitki bazlı süt ücretsiz.',
        plans: [
          {
            name: 'Filtre',
            price: '85 TL',
            period: 'fincan',
            features: ['Günün çekirdeği', 'Bir dolum ücretsiz'],
          },
          {
            name: 'Espresso bazlı',
            price: '110 TL',
            period: 'fincan',
            features: ['Latte, flat white, cortado', 'Çift shot'],
            highlighted: true,
          },
          {
            name: 'Çekirdek',
            price: '420 TL',
            period: '250 g',
            features: ['Taze kavrum', 'Öğütme dahil'],
          },
        ],
      },
      {
        blockType: 'faq',
        heading: 'Sık sorulanlar',
        items: [
          {
            question: 'Kaçta açıksınız?',
            answer: 'Hafta içi 07.30–20.00, hafta sonu 09.00–21.00.',
          },
          {
            question: 'Laptopla çalışabilir miyim?',
            answer: 'Evet. Arka salonda priz ve sessiz masa var.',
          },
          {
            question: 'Evcil hayvan girebilir mi?',
            answer: 'Bahçeye her zaman, içeriye tasmalı olarak.',
          },
        ],
      },
      {
        blockType: 'cta',
        heading: 'Toplu sipariş mi vereceksiniz?',
        intro: 'Ofis ve etkinlikler için termos kahve hazırlıyoruz.',
        action: { label: 'Bizi arayın', url: 'tel:+900000000000' },
      },
      {
        blockType: 'contact',
        heading: 'Uğrayın',
        intro: 'Adres ve iletişim bilgileri örnektir.',
        email: 'merhaba@example.test',
        phone: '+90 000 000 00 00',
        address: 'Örnek Mah. Deneme Sok. No: 1\nKadıköy / İstanbul',
      },
    ],
  },
})

await payload.create({
  collection: 'pages',
  data: {
    tenant: tenant.id,
    title: 'Hakkımızda',
    path: '/hakkimizda',
    _status: 'published',
    seo: { description: 'Lale Kahve’nin hikâyesi: bir kavurma makinesi, bir sokak, yedi yıl.' },
    layout: [
      {
        blockType: 'hero',
        heading: 'Hikâyemiz',
        intro: 'Bir kavurma makinesi, bir sokak, yedi yıl.',
      },
      {
        blockType: 'text',
        content: richText(
          'Lale Kahve, 2019’da iki arkadaşın küçük bir kavurma makinesiyle başladığı bir mahalle dükkânı.',
          'Bugün de aynı makineyle, aynı sokakta, küçük partiler halinde kavuruyoruz.',
        ),
      },
    ],
  },
})

await payload.create({
  collection: 'site-settings',
  data: {
    tenant: tenant.id,
    theme: 'base',
    description: 'Mahallede taze kavrulmuş kahve ve sakin bir köşe.',
    headerMenu: [
      { label: 'Ana sayfa', url: '/' },
      { label: 'Hakkımızda', url: '/hakkimizda' },
    ],
    footerMenu: [{ label: 'Hakkımızda', url: '/hakkimizda' }],
    business: {
      type: 'LocalBusiness',
      phone: '+90 000 000 00 00',
      email: 'merhaba@example.test',
      address: {
        street: 'Örnek Mah. Deneme Sok. No: 1',
        city: 'Kadıköy',
        region: 'İstanbul',
        country: 'TR',
      },
    },
  },
})

await payload.create({
  collection: 'redirects',
  data: { tenant: tenant.id, from: '/hikayemiz', to: '/hakkimizda', type: '301' },
})

await ensureUsers(payload, tenant.id)

payload.logger.info('Demo site hazır: http://demo.localhost:4321')
process.exit(0)
