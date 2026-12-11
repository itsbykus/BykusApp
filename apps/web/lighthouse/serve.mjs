// Lighthouse CI için: sahte platform API'si (örnek site) + derlenmiş web sunucusu.
// Kullanım: pnpm --filter @bykus/web build && pnpm --filter @bykus/web lighthouse
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'

const PLATFORM_PORT = 4400
const WEB_PORT = 4321

const site = {
  name: 'Örnek Kafe',
  theme: 'base',
  description: 'Mahallede taze kavrulmuş kahve.',
  primaryHost: 'localhost',
  menus: {
    header: [
      { label: 'Ana sayfa', url: '/' },
      { label: 'Hakkımızda', url: '/hakkimizda' },
    ],
    footer: [{ label: 'İletişim', url: '/#iletisim' }],
  },
}
const page = {
  title: 'Ana sayfa',
  path: '/',
  updatedAt: '2026-12-11T00:00:00.000Z',
  draft: false,
  seo: { description: 'Mahallede her sabah taze kavrulmuş kahve, sakin masalar ve iyi sohbet.' },
  layout: [
    {
      blockType: 'hero',
      heading: 'Sokağın köşesinde, her sabah taze kahve',
      intro: 'Çekirdeklerimizi haftada iki kez dükkânda kavuruyoruz.',
      primaryAction: { label: 'Hikâyemiz', url: '/hakkimizda' },
    },
    {
      blockType: 'features',
      heading: 'Burada neler var',
      items: [
        { title: 'Dükkânda kavurma', text: 'Her salı ve cuma sabahı küçük partiler halinde.' },
        { title: 'Sessiz köşe', text: 'Arka salonda priz ve sakin masa her zaman var.' },
      ],
    },
    {
      blockType: 'faq',
      heading: 'Sık sorulanlar',
      items: [{ question: 'Kaçta açıksınız?', answer: 'Hafta içi 07.30–20.00.' }],
    },
    { blockType: 'contact', heading: 'Uğrayın', email: 'merhaba@example.test' },
  ],
}

createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://x')
  const path = url.searchParams.get('path')
  const body =
    url.pathname === '/api/render' && path === '/'
      ? { status: 200, json: { site, page } }
      : url.pathname === '/api/site-index'
        ? { status: 200, json: { site: { ...site, indexNowKey: null }, pages: [page] } }
        : { status: 404, json: { site, page: null } }
  res.writeHead(body.status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body.json))
}).listen(PLATFORM_PORT, '127.0.0.1', () => {
  const web = spawn(process.execPath, ['dist/server/entry.mjs'], {
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: String(WEB_PORT),
      PLATFORM_URL: `http://127.0.0.1:${PLATFORM_PORT}`,
    },
    stdio: 'inherit',
  })
  process.on('exit', () => web.kill())
  setTimeout(() => console.log(`Lighthouse sunucusu hazır: http://localhost:${WEB_PORT}/`), 1500)
})
