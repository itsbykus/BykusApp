# İlerleme

> Her adım sonunda güncellenir. Yeni oturum buradan başlar.

- **Aktif faz:** 9 — Canlıya alma
- **Son biten adım:** Faz 8 tamam (2026-12-12): müşteri ekranı + tek adımda yeni müşteri, impersonate
  (denetim kaydıyla), platform geneli MCP anahtarı, tanıtım sitesi (kiracı olarak)
- **Sıradaki adım:** 9.1 kalan: mevcut Coolify sunucusunda kaynak + ilk deploy (bykus.app), sonra 9.2
  Cloudflare kurulumu (DNS, fallback origin, Traefik catch-all), 9.3 dış izleme
- **Durum:** yarım: repo tarafı bitti (9.1 migration/Docker/compose/CI, 9.2 özel hostname kodu, 9.3
  /api/health). Canlı kurulum `.env.deploy` anahtarlarını bekliyor (izin sistemi `~/.secrets` okumayı
  engelliyor; kullanıcı kopyalayacak)

## Açık notlar / kararlar

- 2026-12-11: Altyapı kararları alındı (bkz. ARCHITECTURE.md "Kararlar").
- Node 26 LTS (yerel v26.15.0). Yerel DB: `pnpm --filter @bykus/platform db` (embedded-postgres, PG 18,
  veri `apps/platform/.data/`). Sonra ayrı terminalde `pnpm --filter @bykus/platform dev` → http://localhost:3000/admin
- Windows'ta initdb Türkçe locale adıyla bozuluyor → `--locale=C --encoding=UTF8` kullanılıyor.
- Şema yerelde otomatik push'lanıyor. **Canlıya almadan önce (Faz 9) ilk migration üretilmeli** (`payload migrate:create`).
- Güvenlik override'ları `pnpm-workspace.yaml`'da (dompurify, happy-dom, esbuild); Payload güncellenince gözden geçir.
- pnpm 12 yeni sürümleri bekletiyor (minimumReleaseAge); taze Payload sürümleri `pnpm-workspace.yaml`'da istisna.
- Secret taraması: gitleaks yerine GitHub secret scanning + push protection; CodeQL default setup.
- Faz 2: tema/eklenti kimlikleri `text` + registry doğrulaması (select = Postgres enum = her yenide migration).
  Panelde seçilebilir liste istenirse Faz 8'de özel admin bileşeni.
- Faz 2: `pnpm registry --check` registry testinde de koşuyor; `themes/*` veya `plugins/*` değişince `pnpm registry`.
- Faz 2: `transpilePackages` gerekmedi; Turbopack workspace TS paketlerini dev ve build'de derliyor (denendi).
- Faz 3: `imageField` kiracı `filterOptions`'ı aldı; A, B'nin görselini bloğa ekleyemez (testli).
- Faz 3: yerel demo: `pnpm --filter @bykus/platform seed` → http://demo.localhost:4321 (THEME-GUIDE "Yerelde görmek").
- Faz 3: Cloudflare'de HTML'in önbelleklenmesi için Faz 9'da Cache Rule ("Eligible for cache") gerekir; purge
  `CLOUDFLARE_ZONE_ID` + `CLOUDFLARE_API_TOKEN` ile. Tema deploy'unda tam purge da Faz 9'da.
- Faz 3: önizleme bağlantısı `*.localhost` için `http://<host>:4321` (shortcut, Faz 9'da env'e taşı).
- Faz 3: astro 7.5.0 ve @astrojs/node 11.2.0 taze sürüm; pnpm `minimumReleaseAgeExclude`'a ekledi.
- Faz 3: sayfa içi çapa (#bolum) ve menüler yok; menüler Faz 4.2.
- Faz 4.1: otomatik kayıt (autosave) bilinçli kapalı: afterChange taslak/yayın ayırt edemiyor, her
  otomatik kayıt Cloudflare purge çağırırdı. Önizleme betiği (satır içi, yalnızca `?preview=`) Faz 7
  CSP'sinde nonce/hash ister; önizleme sayfası `frame-ancestors` ile platform kökenine açık olmalı.
- Faz 4.2: tema `tenants.theme`'den `site-settings.theme`'e taşındı (owner seçer, editör değiştiremez).
  Menüler tek seviye (alt menü yok); gerekirse sonra. Canlıya almadan önce yerel DB'de `tenants.theme`
  kolonu kalabilir: yerel DB'yi sıfırlamak yeterli.
- Faz 4.2 güvenlik: kiracı alanı oluşturulduktan sonra yalnızca superadmin tarafından değişir
  (`tenantField.hooks.beforeValidate`); alan yetkisi kayıtlı belgenin sitesinden okunur.
- Faz 4.3: form = sabit iletişim formu (ad, e-posta, telefon, mesaj) + bal küpü. Yok: hız sınırı ve
  Turnstile (Faz 7.3), yeni mesajda e-posta bildirimi (e-posta adaptörü yok), KVKK onay kutusu/metni,
  özel form oluşturucu (Faz 10 "Gelişmiş form"). Sayfa yolu `/api` ile başlayamaz (sitenin uç noktaları).
- Faz 4.4: sınırlar herkese (superadmin dahil) uygulanır; istisna gerekirse paketi değiştir. Özel alan
  adı sınırı (`limits.customDomain`) Faz 9.2'de: platform alt alan adı henüz tanımlı değil. Eklenti
  koleksiyonları panel menüsünde gizlenmiyor (sunucu reddediyor); gizleme eklentiler gelince (Faz 10).
  Depolama hesabı orijinal dosya boyutu; Faz 6 görsel boyutları eklenince türevler de sayılmalı.
  Sayfa/depolama sınırı yumuşak (say-sonra-yaz; eşzamanlı isteklerle az miktar aşılabilir).
  Dosyasız medya güncellemesinde `filename/filesize/mimeType/...` kayıtlı değerde sabit.
- Faz 4.5: owner yalnızca kendi sitelerine, yalnızca editör ekler; yalnızca tümüyle kendi sitelerinde
  editör olan hesapları düzenler/siler (başka sitede rolü olan hesabı ele geçiremez). Davet e-postası
  yok (e-posta adaptörü yok): owner ilk şifreyi belirler. Bu hesaplar `ownerProvisioned` işaretli:
  yalnızca superadmin şifre belirleyince işaret kalkar; işaretli hesap başka siteye eklenemez. Owner bir
  hesabın şifresini/e-postasını değiştirirse hesap yeniden işaretlenir. Var olan e-postayla ekleme hatası, e-postanın
  platformda kayıtlı olduğunu belli eder (düşük risk; davet akışıyla Faz 7/8'de).
- Faz 5: superadmin (platform geneli) anahtarı yok; anahtarlar kiracıya bağlı. Eklenti araçları yok
  (eklentiler Faz 10). MCP'de hız sınırı Faz 7.3. Gerçek Claude Code istemcisiyle elle bağlanılmadı;
  `pnpm --filter @bykus/mcp smoke` SDK istemcisiyle gerçek süreci test ediyor (bkz. docs/MCP.md).
- Faz 5: gömülü PG'de `io_method=sync` (Windows'ta sahipsiz io_worker süreçleri ve EBUSY bitti).
- Faz 6: hreflang şimdilik tek dil (tr + x-default); çok dil Faz 10. OG görseli sistem fontlarıyla
  çizilir: Faz 9 sunucu imajında font paketi (ör. fonts-dejavu) olmalı. Lighthouse bütçesi sahte platform
  verisiyle (apps/web/lighthouse) koşar: perf 0.96, a11y 1, SEO 1, LCP ~0.9 sn, ~19 KB, JS 0.
  Yeni görsel yüklemesi WebP türevleri üretir (sm/md/lg); eski kayıtlar için yeniden üretim yok
  (yerel/demo verisi). Medya kotası türevleri de sayar. Seed'e SEO/işletme verisi + örnek yönlendirme eklendi (geçici DB'de çalıştırıldı).
- Faz 6: turbo `typecheck`/`test` artık `^build`'e bağlı değil (CI'da gereksiz Next build kalktı).
- 2026-12-11 (faz sonrası düzeltmeler): yerel DB sıfırlandı (eskisi `apps/platform/.data/postgres-yedek-20261211`,
  gerekmiyorsa silinebilir) ve seed çalıştı. Seed artık yerel giriş hesapları açar (`admin@example.test`
  süper yönetici, `sahip@example.test` demo sahibi; şifre rastgele, yalnızca konsolda). Panel tarayıcıda
  denendi: SEO denetimi ve "Yeni anahtar üret" çalışıyor; üretilen anahtarla MCP `site_info` döndü.
  `apps/mcp/.env` platformun DB/secret değerleriyle oluşturuldu. Dependabot css-what uyarıları
  `pnpm-workspace.yaml` override'ıyla (>=8.1.0) kapandı; svgo ile uyum denendi.
- Faz 7.1: 2FA isteğe bağlı (herkes Hesap ekranından açar; zorunlu kılma yok, süper yönetici için
  zorunluluk istenirse sonra). Kod `beforeLogin` kancasında doğrulanır (şifreden sonra; şifre sıfırlama
  da aynı kancadan geçer: 2FA açık hesap paneldeki sıfırlama formuyla şifre sıfırlayamaz, süper yönetici
  2FA'yı kapatır). Giriş ekranı özel view (`components/LoginView`): Payload formu + "Doğrulama kodu"
  alanı. Gizli anahtar AES-GCM ile şifreli (anahtar PAYLOAD_SECRET'tan türer: secret değişirse 2FA'lar
  sıfırlanmalı). Kurtarma kodu yok: telefon kaybında süper yönetici "2FA açık" işaretini kaldırır.
  Yanlış TOTP kodu (REST girişte `afterError`, kapatmada doğrudan) Payload deneme sayacını artırır: 5 hatada
  10 dk kilit. Kod tüketimi tek koşullu SQL UPDATE (eşzamanlı tekrar kullanım yok). 2FA açıkken anahtar
  değiştirilemez (önce kodla kapatılır). 2FA açılınca diğer açık oturumlar kapanmıyor. Tarayıcıda denendi (kur, kodsuz red, kodla giriş).
- 2026-12-12: kullanıcı "Faz 8 bitene kadar durma" dedi: Faz 7 sonunda onay beklemeden Faz 8'e geçilir.
- Faz 7.2: müşteri siteleri (web) CDN'de önbellekli → nonce yerine Astro `security.csp` (hash, HTTP başlığı);
  tema token `<style>`'ı ve önizleme betiği sayfada `Astro.csp.insert*Hash` ile. Astro varsayılan 5 betik
  hash'i ekliyor (kendi iç betikleri). CSP Astro dev sunucusunda çalışmaz: build + `lighthouse/serve.mjs`
  ile denendi (ihlal yok). frame-ancestors: yayında 'self' (+ X-Frame-Options), önizlemede platform kökeni.
  Panel: `src/proxy.ts` nonce + 'strict-dynamic', style-src 'unsafe-inline' (Payload satır içi stil),
  frame-src https: (canlı önizleme müşteri alan adı). `next build && next start` ile giriş, anasayfa,
  sayfa düzenleme, hesap ekranı denendi: ihlal yok. HSTS platformda yalnızca PLATFORM_URL https ise;
  müşteri alan adlarında HSTS Faz 9'da Cloudflare'de. COOP platformda same-origin-allow-popups.
- Faz 7.3 için not: 2FA kapatma denemeleri atomik SQL sayaçla; giriş yolu Payload'ın kilidini kullanıyor
  (eşzamanlı istek selinde yarış Payload'ın kendisinde de var) → `/api/users/login` IP hız sınırı şart.
- Faz 7.3: hız sınırı bellek içi (`@bykus/sdk` createRateLimiter; shortcut: yatay ölçekte paylaşılmaz).
  İstemci IP yalnızca güvenilen başlıktan (`CLIENT_IP_HEADER`, varsayılan son `X-Forwarded-For` girdisi).
  **Faz 9: Cloudflare arkasında `CLIENT_IP_HEADER=cf-connecting-ip` + sunucular yalnızca Cloudflare
  IP'lerinden erişilebilir** (yoksa başlık taklit edilir; X-Forwarded-For'un son girdisi CF IP'si olur).
  Başlık yoksa: platform giriş sınırı uygulanmaz (Local API/yerel), form ortak sayaca, web soket adresine,
  MCP soket adresine düşer. Platform form sınırı site kimliğiyle anahtarlı. Sınırlar: giriş 20/10 dk, şifre unuttum 5/saat, şifre sıfırlama 10/10 dk (IP); form web'de 5/10 dk
  (ziyaretçi IP), platformda 30/10 dk (IP+site); MCP 300/dk IP, 120/dk anahtar. Turnstile yalnızca iletişim
  formunda, `TURNSTILE_SECRET_KEY` (platform) + `TURNSTILE_SITE_KEY` (web) ile açılır; doğrulama platformda
  (uç nokta herkese açık). **Turnstile ücretsiz planda widget başına en çok 10 hostname**: müşteri alan
  adları için Enterprise ya da site başına widget gerekir (Faz 9.2'de karar). Panel girişinde Turnstile
  yok (bilinçli: 2FA + hesap kilidi + IP sınırı yeterli görüldü; istenirse LoginView'a eklenir).
- Faz 7.4: `pnpm --filter @bykus/platform backup` (pg_dump custom → `BACKUP_BUCKET`/postgres/, saklama
  `BACKUP_RETENTION_DAYS`=30, en yeni 3 her zaman kalır) ve `restore` (`RESTORE_DATABASE_URL`, canlıya
  yalnızca `RESTORE_CONFIRM_LIVE=evet`). Yerelde pg_dump 18 yok (yalnızca PG 17 kurulu): gerçek
  döküm/geri yükleme testi CI'da (PGDG postgresql-client-18, `PG_BIN`); yerelde atlanır. **Faz 9:**
  platform imajına postgresql-client-18, Coolify zamanlanmış görevi (gece), medya bucket'ından ayrı özel
  bucket. R2'ye gerçek yükleme yapılmadı (bucket/anahtar yok); S3 çağrıları sahte istemciyle test edildi.
- Faz 7.5 inceleme: düzeltilen — medya kayıtları anonim listelenebiliyordu (dosyalar açık kaldı),
  oturum çerezi https'te Secure değildi; her commit'teki otomatik güvenlik incelemesinin 2FA/IP bulguları
  (kaba kuvvet sayacı, atomik kod tüketimi, IP başlığı güveni) giderildi. Kontrol edilip sorun bulunmayan:
  alan adları yalnızca süper yönetici, yönlendirme hedefi doğrulaması, dış istekler sabit adreslere (SSRF
  yok), MCP araçları kullanıcı erişimiyle, önizleme belirteci siteye bağlı, site dizini yalnızca yayındaki
  sayfalar, `pnpm audit --prod` temiz. Kalanlar SECURITY.md "Bilinen sınırlar".
- Faz 8.1: `/admin/musteriler` (yalnızca süper yönetici; yan menüde "Müşteriler"): siteler, durum, paket,
  sayfa/depolama kullanımı, alan adları, sahipler + "Yeni müşteri" (site + birincil alan adı + sahip
  hesabı tek transaction; yeni sahibe rastgele ilk şifre bir kez gösterilir, var olan hesap siteye
  sahip olarak eklenir). Paket yönetimi Payload'ın Paketler koleksiyonunda (ayrı ekran gerekmedi).
  Davet e-postası yok (e-posta adaptörü yok).
- Faz 8.2: "Bu kullanıcı olarak gir" (kullanıcı ekranı, süper yönetici, süper yönetici olmayan hesap):
  imzalı 1 saatlik `bykus-impersonate` çerezi + özel auth stratejisi (JWT'den önce); süper yöneticinin
  kendi oturumu geçerli olmalı (çıkış yapınca giriş de biter). Üstte uyarı şeridi + "Çık". Denetim
  kaydı: `impersonate-start/end`, giriş sırasındaki her değişiklikte `impersonatedBy`. Giriş modunda
  şifre/e-posta değişimi, 2FA ve API anahtarı üretimi engelli. Tarayıcıda denendi.
- Faz 8.4: `platform-keys` koleksiyonu (yalnızca süper yönetici, kiracısız, `bka_`), MCP'de ayrı araç
  seti (`apps/mcp/src/platform.ts`): list_sites, list_plans, create_site, set_site_status, set_site_plan.
  Siteler arası içerik düzenleme bilinçli olarak yok (site anahtarıyla). Ayrıntı: docs/MCP.md.
- Faz 8.3: tanıtım sitesi `bykus` kiracısı (`pnpm --filter @bykus/platform landing`, bir kez; içerik sonra
  panelden). `Platform` paketi tüm temalar. Alan adı `LANDING_HOST` (yerelde bykus.localhost:4321).
  Fiyat yazılmadı (ticari karar); KVKK/gizlilik sayfası yok (metin kullanıcıdan gelmeli). İletişim
  formu mesajları platform kiracısının "Gelen mesajlar"ına düşer. Yerel DB'ye kuruldu, tarayıcıda denendi.
  Faz 9'da canlı alan adıyla bir kez çalıştırılmalı.
- Faz 9.1 (repo): ilk migration `apps/platform/src/migrations` (Biome dışı). Canlıda platform konteyneri
  açılışta `payload migrate` çalıştırır; MCP migration çalıştırmaz. Tek `Dockerfile` (hedefler platform/
  web/mcp, node:26-slim, pnpm 12.21.0), `docker-compose.yml` (Coolify Docker Compose, postgres:18).
  Platform imajında fontconfig + fonts-dejavu-core ve PGDG postgresql-client-18 (`PG_BIN`). İmajlar tüm
  workspace'i taşır (shortcut, Dockerfile'da). Web sağlık uç noktası `/api/health` (platformdan bağımsız).
  web'in `PLATFORM_URL`'i panelin dış adresi (medya adresleri onunla tamamlanıyor). Yerelde Docker yok:
  CI `docker` işi compose'u boş DB ile kaldırıp doğruluyor. Gizli dosyaya (`~/.secrets`) erişim bu
  oturumda reddedildi: Coolify/Hetzner/Cloudflare işlemleri kullanıcı onayı/erişimiyle.
- 2026-12-12 kararlar (kullanıcı): mevcut Coolify sunucusu, alan adı `bykus.app` (Cloudflare'de),
  kurulumu Claude yapar, özel alan adları panelden otomatik. Plan: panel.bykus.app, sites.bykus.app
  (fallback origin + web), mcp.bykus.app, tanıtım bykus.app, müşteri alt alan adları *.bykus.app.
- Faz 9.2 (kod): `custom-hostnames.ts` Domains kancaları. `PLATFORM_DOMAIN` altı/`*.localhost` özel
  değil; özel alan adı paket `limits.customDomain` ister, Cloudflare'de hostname açılır (ssl http/dv),
  değişince önce yenisi sonra eskisi, silinince kaldırılır; Cloudflare hatasında kayıt yapılmaz; durum
  her kayıtta yenilenir. Yeni müşteri işlemi geri alınırsa hostname Cloudflare'de sahipsiz kalabilir
  (shortcut). Turnstile 10 hostname sınırı kararı hâlâ açık (Turnstile şimdilik kapalı kalabilir).
- Faz 9.3 (kod): platform `/api/health` (DB yoklar, 503), web `/api/health`, mcp `/health`.
