# Mimari

Müşterilere site + yönetim paneli veren çok kiracılı platform. Tema ve eklentiler modüler kod
paketleridir; hangi müşteride hangisinin açık olduğu pakete (plan) göre belirlenir.

## Kararlar (2026-12-11)

- Sıfırdan yeni repo, public.
- Tema/eklenti = repoda kod paketi; push sonrası Coolify deploy. Panelden zip yükleme yok (güvenlik).
- Panel + API: Payload CMS 3. Müşteri siteleri: Astro.
- E-ticaret ilk sürümde yok; sonraki fazda eklenti (Shopier/iyzico).
- Faz 2: paket/kiracıdaki tema-eklenti kimlikleri `text` + registry doğrulaması (select olsaydı Postgres
  enum'u her yeni tema/eklentide migration isterdi).
- Faz 2: eklenti koleksiyon/blok slug'ları `<eklenti-id>-` önekli; eklenti koleksiyonları otomatik
  kiracıya bağlı, erişim kuralı zorunlu, `auth` yasak.
- Workspace paketleri derlenmeden TS kaynağı olarak tüketilir (`exports` → `.ts`); Turbopack/Vite derler.
- Faz 3: renderer yalnızca `GET /api/render?host&path[&preview]` uç noktasını kullanır; `pages` ve
  `domains` herkese açık değildir (alan adı listesi dökülemez). Rich text platformda HTML'e çevrilir.
- Faz 3: taslak önizleme = platformun imzaladığı süreli belirteç (HMAC, 2 saat); web sırrı bilmez.
- Faz 3: tema/eklenti bileşenleri `import.meta.glob` ile derlemede toplanır; eksik bileşen temel temadan.
- Faz 4: site ayarları (`site-settings`, kiracı başına tek kayıt) tema + logo + menüleri taşır; renderer
  `site` nesnesiyle döner. Tema paketin izin listesinden; izinsizse temel tema.
- Faz 4: paket kısıtları tek yerde (`apps/platform/src/plan.ts`): sayfa/depolama sınırı, blok listesi
  (`filterOptions`, kayıtta da doğrulanır), eklenti koleksiyonlarının erişim kapısı.
- Faz 4: ziyaretçi formu JS'siz HTML formudur: web `/api/form` → platform `/api/forms/submit`; site
  formdan değil Host'tan belirlenir.
- Faz 4: kayıtların kiracısı oluşturulduktan sonra yalnızca superadmin tarafından değişir.
- Faz 5: `apps/mcp` Payload Local API'yi platform config'iyle kullanır (aynı DB). API anahtarı kiracıya
  ve oluşturan kullanıcıya bağlıdır; araçlar o kullanıcı olarak `overrideAccess: false` ile çalışır,
  kapsamlar araç listesini belirler. Ayrıntı: [MCP.md](MCP.md).
- Faz 5: taslaklar da doğrulanır (`drafts.validate`); renderer ayrıca her `url` alanını `isSafeUrl` ile süzer.
- Faz 6: SEO saf fonksiyonlarla `packages/seo`'da (panel denetimi tarayıcıda, MCP ve web aynı kodu
  kullanır). Head etiketleri tema bağımsız: web `SeoHead` bileşenini temanın `<slot name="head" />`
  yerine basar. Canonical, sitemap ve JSON-LD adresleri sitenin **birincil** alan adına göre.
- Faz 6: sitemap.xml / robots.txt / llms.txt / `<IndexNow anahtarı>.txt` / og.png web'de üretilir;
  veri platformun `GET /api/site-index` ve `GET /api/og` uç noktalarından. Yayında bu dosyalar da purge
  edilir; IndexNow yalnızca `INDEXNOW_ENABLED=true` iken.
- Faz 6: yönlendirmeler sayfa bulunamayınca uygulanır; 404'ler site başına en fazla 500 yol olarak
  sayılır (hook'suz yazım, denetim kaydı yok).

## Yığın

| Katman            | Seçim                                                                  |
| ----------------- | ---------------------------------------------------------------------- |
| Dil / repo        | TypeScript, pnpm workspaces + Turborepo, Biome                         |
| Panel + API       | Payload CMS 3 (Next.js içinde) + `@payloadcms/plugin-multi-tenant`     |
| Veritabanı        | PostgreSQL (Hetzner, Coolify)                                          |
| Müşteri siteleri  | Astro SSR (Node adapter), varsayılan sıfır JS                          |
| CDN / alan adları | Cloudflare önbellek + purge, Cloudflare for SaaS (özel alan adı + SSL) |
| Medya             | Cloudflare R2, AVIF/WebP                                               |
| Bot koruması      | Cloudflare Turnstile                                                   |
| MCP               | `apps/mcp`, Streamable HTTP, `@modelcontextprotocol/sdk`               |
| Deploy            | Hetzner + Coolify, GitHub push → otomatik deploy                       |
| CI / güvenlik     | GitHub Actions, secret scanning + push protection, CodeQL, Dependabot  |

## Repo yapısı

```
apps/platform     Payload 3 + Next.js: superadmin + müşteri paneli + API
apps/web          Astro: Host başlığından kiracıyı bulur, temasıyla render eder
apps/mcp          MCP sunucusu
packages/sdk      defineTheme / definePlugin, blok sözleşmesi, ortak şemalar
packages/registry kurulu tema/eklenti listesi (üretilir; platform, web, mcp okur)
packages/seo      meta, JSON-LD, sitemap, robots, llms.txt
packages/ui       ortak tasarım tokenları
themes/<ad>       schema.ts + components/*.astro + tokens + preview.png
plugins/<ad>      manifest + koleksiyon/blok/hook/MCP araçları/Astro rotaları
```

## Kiracılık ve roller

- Her kayıtta `tenant` alanı. Payload erişim kuralları + otomatik izolasyon testleri.
- `domains`: alan adı → kiracı.
- Roller: `superadmin` (her şey, tüm kiracılar, landing), `owner` (kendi sitesi), `editor` (içerik).
- Superadmin müşteri paneline "gir" (impersonate) yapabilir; her işlem denetim kaydına yazılır.

## Paketler (plans)

İzinli temalar, izinli eklentiler, limitler (sayfa, depolama, özel alan adı). Kiracı = plan + superadmin
istisnaları. Kontrol üç yerde: panel (gizle + sunucu tarafı ret), renderer (kapalı eklenti bloğu render
edilmez), MCP (araç listelenmez, çağrı reddedilir).

## Tema sözleşmesi

Tema = tasarım tokenları + layout'lar + blok bileşenleri. Blok alanları `schema.ts` (Payload alan tanımı),
görünüm `.astro`. Sayfa = sıralı blok listesi. Blok tipleri ortak çekirdek kütüphaneden gelir, tema stil
verir → tema değişince içerik korunur.

## Eklenti sözleşmesi

`definePlugin({ id, collections?, blocks?, hooks?, adminViews?, routes?, mcpTools? })` → registry → deploy
→ pakete göre kiracıda açılır.

## Performans

Astro yanıtları `s-maxage` + `stale-while-revalidate` ile Cloudflare'de önbelleklenir; Payload
`afterChange` hook'u yayında ilgili URL'leri purge eder. Hedef: LCP < 1.5 sn, sayfa başı JS ≈ 0.

## SEO / AEO

Meta/OG/canonical, otomatik OG görseli, JSON-LD, kiracı başına sitemap.xml + robots.txt + llms.txt,
hreflang, yönlendirmeler, 404 kaydı, IndexNow, panelde SEO denetimi.

## Güvenlik

CSP (nonce) + güvenlik başlıkları, rate limit, Turnstile, admin 2FA (TOTP), denetim kaydı, yükleme
kontrolü, gizli bilgiler yalnızca env'de, günlük pg_dump → R2 ve geri yükleme testi.

## MCP

Kiracıya özel ve superadmin API anahtarları, scope bazlı izin. Araçlar: site bilgisi, sayfa/blok CRUD
(her zaman taslak), yayınla, menü, ayarlar, medya, SEO denetimi, tema/blok şeması listeleme.
Tema/eklenti kodu Claude Code ile repoda yazılır (`.claude/skills` + iskelet komutları).

## Bilinen ödünleşimler

- Repo public: müşteriye özel tema kodu açık olur. Gerekirse ileride özel temalar ayrı private repodan
  build'de çekilir. Müşteri içeriği DB'de, repoda değil.
- Payload paneli (Next.js) ~0.5–1 GB RAM ister; ziyaretçi trafiği Astro + CDN'e gider.
