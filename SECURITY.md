# Güvenlik politikası

Bir güvenlik açığı bulduysanız lütfen herkese açık issue açmayın. GitHub üzerinden
**Security → Report a vulnerability** (private vulnerability reporting) ile bildirin.

## Uygulanan önlemler (Faz 7, 2026-12)

- **Kimlik doğrulama:** hesap başına kilit (5 hatalı deneme → 10 dk), IP başına giriş/şifre işlemi
  sınırı, isteğe bağlı iki adımlı doğrulama (TOTP; gizli anahtar AES-GCM ile şifreli, kod tekrar
  kullanılamaz, hatalı kod deneme sayacına yazılır). Oturum çerezi `HttpOnly`, `SameSite=Lax`, https'te
  `Secure`. GraphQL kapalı.
- **Kiracı izolasyonu:** her kayıt bir siteye bağlı; erişim kuralları ve testleri
  (`apps/platform/tests/tenant-isolation.test.ts`). Medya dosyaları herkese açık, medya kayıtları değil.
- **İçerik güvenliği:** panelde istek başına nonce'lu CSP (`apps/platform/src/proxy.ts`); müşteri
  sitelerinde hash tabanlı CSP (Astro), `frame-ancestors`, `nosniff`, `Referrer-Policy`,
  `Permissions-Policy`, COOP. SVG yüklenemez; zengin metin platformda temizlenir.
- **Kötüye kullanım:** iletişim formu, giriş ve MCP uç noktasında hız sınırı; formda bal küpü ve
  isteğe bağlı Cloudflare Turnstile.
- **MCP:** kiracıya ve kapsama bağlı API anahtarları; veritabanında yalnızca SHA-256 özeti.
- **Yedekleme:** `pg_dump` → özel R2 bucket, saklama süresi; geri yükleme CI'da gerçek PostgreSQL ile
  test edilir (`apps/platform/tests/backup.test.ts`).
- **Tedarik zinciri:** Dependabot, GitHub secret scanning + push protection, CodeQL, pnpm
  `minimumReleaseAge`.

## Bilinen sınırlar / canlıya almadan önce (Faz 9)

- Hız sınırı süreç belleğinde: birden çok örnekte paylaşılmaz.
- Cloudflare arkasında `CLIENT_IP_HEADER=cf-connecting-ip` ve sunuculara yalnızca Cloudflare IP'lerinden
  erişim (aksi halde IP başlığı taklit edilebilir).
- E-posta adaptörü yok: Payload şifre sıfırlama bağlantısını sunucu günlüğüne yazar. Canlıda e-posta
  adaptörü kurulmalı; günlüklere erişim sınırlı olmalı.
- 2FA isteğe bağlı; kurtarma kodu yok (süper yönetici sıfırlar). Hız sınırları kaba kuvveti yavaşlatır
  ama TOTP'nin 10⁶ olasılığı için uzun vadede kademeli kilit düşünülmeli.
- Yedekler istemci tarafında şifrelenmiyor (R2'de bekleyen veri şifreli, bucket özel olmalı).
- Turnstile ücretsiz planda widget başına 10 hostname: müşteri alan adları için plan kararı.
