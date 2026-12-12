# Yol haritası

Her faz sonunda: `pnpm lint && pnpm typecheck && pnpm test` yeşil, PROGRESS güncel, commit + push,
özet → kullanıcıdan "devam" onayı.

## Faz 0 — Kurulum

- [x] 0.1 Repo ve monorepo iskeleti (pnpm, Turborepo, Biome, .gitignore, .env.example)
- [x] 0.2 CLAUDE.md + docs (ROADMAP, PROGRESS, ARCHITECTURE)
- [x] 0.3 CI (lint/typecheck/test), Dependabot, GitHub secret scanning + push protection, CodeQL
- [x] 0.4 İlk push, CI yeşil doğrulaması

## Faz 1 — Çekirdek platform

- [x] 1.1 Node güncelle, yerel Postgres yöntemi
- [x] 1.2 `apps/platform`: Payload 3 + Next.js + Postgres adapter
- [x] 1.3 Koleksiyonlar: tenants, domains, users (roller: superadmin/owner/editor), plans
- [x] 1.4 Multi-tenant eklentisi + erişim kuralları
- [x] 1.5 Medya (R2 / S3 adapter), yükleme tipi/boyut kısıtı
- [x] 1.6 Denetim kaydı (audit log)
- [x] 1.7 Kiracı izolasyon testleri (A, B'yi göremez)

## Faz 2 — SDK + registry

- [x] 2.1 `packages/sdk`: defineTheme / definePlugin / blok sözleşmesi
- [x] 2.2 Çekirdek blok kütüphanesi (hero, özellikler, galeri, SSS, iletişim, CTA, metin, fiyat)
- [x] 2.3 `packages/registry` + üretim betiği
- [x] 2.4 `pnpm new:theme` / `pnpm new:plugin` iskelet komutları
- [x] 2.5 `.claude/skills`: yeni-tema, yeni-eklenti; THEME-GUIDE.md, PLUGIN-GUIDE.md

## Faz 3 — Renderer

- [x] 3.1 `apps/web`: Astro SSR, Host → kiracı çözümleme
- [x] 3.2 Tema yükleme + blok render + layout
- [x] 3.3 Taslak önizleme
- [x] 3.4 Önbellek başlıkları + yayında Cloudflare purge
- [x] 3.5 İlk şık tema: `themes/base`

## Faz 4 — Müşteri paneli

- [x] 4.1 Blok sayfa düzenleyici, sürümler/taslak
- [x] 4.2 Menüler, site ayarları, tema seçimi
- [x] 4.3 Formlar + gelen mesajlar
- [x] 4.4 Paket kısıtlarının panel + API'de uygulanması
- [x] 4.5 Owner kendi sitesine editör ekleyebilsin (izolasyon testleriyle)

## Faz 5 — MCP sunucusu

- [x] 5.1 `apps/mcp`: Streamable HTTP, API anahtarları + scope'lar
- [x] 5.2 Araçlar: site bilgisi, sayfa/blok CRUD (taslak), yayınla, menü, ayarlar, medya
- [x] 5.3 Tema/blok şemasını listeleme araçları
- [x] 5.4 Paket kısıtı MCP'de; Claude Code bağlantı testi

## Faz 6 — SEO / AEO

- [x] 6.1 `packages/seo`: meta, OG, canonical, hreflang
- [x] 6.2 JSON-LD (Organization, LocalBusiness, WebSite, Article, FAQPage, BreadcrumbList)
- [x] 6.3 sitemap.xml, robots.txt, llms.txt (kiracı başına)
- [x] 6.4 Yönlendirmeler, 404 kaydı, IndexNow, otomatik OG görseli
- [x] 6.5 Panelde SEO denetimi, Lighthouse CI bütçesi

## Faz 7 — Güvenlik sertleştirme

- [x] 7.1 2FA (TOTP)
- [ ] 7.2 CSP (nonce) + güvenlik başlıkları
- [ ] 7.3 Rate limit + Turnstile (form, giriş ve MCP uç noktası dahil)
- [ ] 7.4 Yedekleme (pg_dump → R2) + geri yükleme testi
- [ ] 7.5 Güvenlik incelemesi

## Faz 8 — Superadmin + landing

- [ ] 8.1 Müşteri/paket yönetim ekranları
- [ ] 8.2 Impersonate (denetim kaydıyla)
- [ ] 8.4 Superadmin (platform geneli) MCP anahtarı: siteler arası araçlar, ayrı kapsam
- [ ] 8.3 Platformun kendi landing sitesi (kiracı olarak)

## Faz 9 — Canlıya alma

- [ ] 9.1 İlk migration + Hetzner/Coolify servisleri (platform, web, mcp, postgres); platform imajına
      font paketi (OG görseli, ör. fonts-dejavu-core), canlıda `INDEXNOW_ENABLED=true`
- [ ] 9.2 Cloudflare for SaaS: müşteri alan adları + SSL
- [ ] 9.3 İzleme ve uyarılar
- [ ] 9.4 İlk gerçek müşteri sitesi

## Faz 10+ — Eklentiler

- [ ] Blog
- [ ] E-ticaret (Shopier / iyzico)
- [ ] Randevu
- [ ] Çok dil
- [ ] Gelişmiş form / teklif
- [ ] E-bülten
