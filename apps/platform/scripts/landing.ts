// Platformun kendi tanıtım sitesi: sıradan bir kiracı olarak (tema, bloklar, SEO, iletişim formu aynı).
// Kullanım: pnpm --filter @bykus/platform landing    (bir kez; sonra içerik panelden yönetilir)
// LANDING_HOST: sitenin alan adı (yerelde varsayılan bykus.localhost → http://bykus.localhost:4321).
// Fiyat yazılmaz: paket fiyatları ticari karar, panelden girilir.
import { themeIds } from '@bykus/registry'
import { getPayload } from 'payload'
import config from '../src/payload.config'

const SLUG = 'bykus'
const host = (process.env.LANDING_HOST || 'bykus.localhost').trim().toLowerCase()
const payload = await getPayload({ config })

const existing = await payload.find({ collection: 'tenants', where: { slug: { equals: SLUG } } })
if (existing.docs.length) {
  payload.logger.info(`Tanıtım sitesi zaten var (${SLUG}); içerik panelden düzenlenir.`)
  process.exit(0)
}

const plan = await payload.create({
  collection: 'plans',
  data: { name: 'Platform', slug: 'platform', themes: themeIds, plugins: [] },
})
const tenant = await payload.create({
  collection: 'tenants',
  data: { name: 'Bykus', slug: SLUG, status: 'active', plan: plan.id },
})
await payload.create({
  collection: 'domains',
  data: { hostname: host, tenant: tenant.id, primary: true },
})

await payload.create({
  collection: 'pages',
  data: {
    tenant: tenant.id,
    title: 'Ana sayfa',
    path: '/',
    _status: 'published',
    seo: {
      title: 'Bykus — İşletmeniz için hızlı ve güvenli web sitesi',
      description:
        'Hazır temalar, blok düzenleyici, otomatik SEO ve yapay zekâ ajanıyla içerik. Kendi alan adınızda, bakım derdi olmadan yayında.',
    },
    layout: [
      {
        blockType: 'hero',
        heading: 'İşletmeniz için hızlı, güvenli ve bakım istemeyen web sitesi',
        intro:
          'Temayı seçin, içeriği bloklarla yazın, yayınlayın. Sunucu, güncelleme, yedek ve güvenlik bizde.',
        primaryAction: { label: 'Bilgi alın', url: '#iletisim' },
      },
      {
        blockType: 'features',
        heading: 'Neler var',
        intro: 'Bir işletme sitesinin ihtiyaç duyduğu her şey, tek panelde.',
        items: [
          {
            title: 'Blok düzenleyici',
            text: 'Giriş, özellikler, galeri, fiyatlar, sık sorulanlar ve iletişim blokları. Taslak ve önizleme ile.',
          },
          {
            title: 'Otomatik SEO',
            text: 'Meta etiketleri, site haritası, yapılandırılmış veri (JSON-LD), llms.txt ve sosyal medya görseli.',
          },
          {
            title: 'Yapay zekâ ajanıyla içerik',
            text: 'Claude gibi ajanlar MCP ile sitenizi okuyup taslak hazırlar; yayın kararı sizde.',
          },
          {
            title: 'Hızlı ve hafif',
            text: 'Sayfalar önbellekten, JavaScript göndermeden açılır; görseller otomatik WebP.',
          },
          {
            title: 'Güvenlik',
            text: 'İki adımlı doğrulama, içerik güvenlik politikası, hız sınırı ve düzenli yedek.',
          },
          {
            title: 'Kendi alan adınız',
            text: 'Sitenizi kendi alan adınızda, SSL ile yayınlayın.',
          },
        ],
      },
      {
        blockType: 'faq',
        heading: 'Sık sorulanlar',
        items: [
          {
            question: 'Teknik bilgi gerekiyor mu?',
            answer: 'Hayır. İçeriği panelden bloklarla yazarsınız; kurulum ve bakım bizde.',
          },
          {
            question: 'Sitemi başkası da düzenleyebilir mi?',
            answer:
              'Evet. Site sahibi editör ekleyebilir; editörler içerik düzenler, ayarları değiştiremez.',
          },
          {
            question: 'Verilerim nerede?',
            answer:
              'Avrupa’daki sunucularda; veritabanı düzenli yedeklenir ve geri yükleme test edilir.',
          },
          {
            question: 'Fiyatlar nasıl?',
            answer:
              'Paketler sayfa sayısı, depolama ve özellik setine göre değişir. Bize yazın, ihtiyacınıza göre önerelim.',
          },
        ],
      },
      {
        blockType: 'cta',
        heading: 'Sitenizi birlikte kuralım',
        intro: 'İşletmenizi anlatın; uygun temayı ve paketi önerelim.',
        action: { label: 'Bize yazın', url: '#iletisim' },
      },
      {
        blockType: 'contact',
        heading: 'İletişim',
        intro: 'Formu doldurun, en kısa sürede dönelim.',
      },
    ],
  },
})

await payload.create({
  collection: 'site-settings',
  data: {
    tenant: tenant.id,
    theme: 'base',
    description: 'İşletmeler için hızlı, güvenli ve bakım istemeyen web sitesi platformu.',
    headerMenu: [
      { label: 'Ana sayfa', url: '/' },
      { label: 'İletişim', url: '/#iletisim' },
    ],
    footerMenu: [{ label: 'İletişim', url: '/#iletisim' }],
    business: { type: 'Organization' },
  },
})

payload.logger.info(`Tanıtım sitesi hazır: ${host} (yerelde http://${host}:4321)`)
process.exit(0)
