# Canlıya alma (Hetzner + Coolify)

Tek `Dockerfile` üç hedef üretir (`platform`, `web`, `mcp`); `docker-compose.yml` bunları PostgreSQL 18 ile
birlikte çalıştırır. CI'daki `docker` işi her push'ta imajları derler ve compose'u boş veritabanıyla
ayağa kaldırır (migration + sağlık kontrolleri).

## Coolify kurulumu

1. Coolify → proje → **New resource → Public/Private repository** → bu repo, dal `main`,
   build pack **Docker Compose**, dosya `/docker-compose.yml`.
2. Ortam değişkenleri (Coolify panelinde; değerler repoya girmez):
   - zorunlu: `PLATFORM_URL` (panelin dış adresi, ör. `https://panel.<alan-adı>`)
   - medya (önerilir): `S3_BUCKET`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (R2)
   - önbellek temizleme: `CLOUDFLARE_ZONE_ID`, `CLOUDFLARE_API_TOKEN`
   - yedek: `BACKUP_BUCKET` (medyadan ayrı, özel bucket)
   - isteğe bağlı: `TURNSTILE_SECRET_KEY` + `TURNSTILE_SITE_KEY`, `LANDING_HOST`, `CLIENT_IP_HEADER`
   - `SERVICE_PASSWORD_POSTGRES` ve `SERVICE_PASSWORD_64_PAYLOAD` Coolify tarafından bir kez üretilir.
     **`PAYLOAD_SECRET` değişirse oturumlar ve 2FA anahtarları geçersiz olur.**
3. Alan adları (servis başına): `platform` → panel adresi (port 3000), `web` → müşteri sitelerinin
   giriş adresi (port 4321), `mcp` → MCP adresi (port 3100).
4. **Zamanlanmış görev** (Coolify → Scheduled tasks): komut `pnpm backup`, konteyner `platform`,
   sıklık `0 3 * * *` (her gece).
5. Deploy. Platform konteyneri her açılışta bekleyen migration'ları uygular (`payload migrate`), sonra
   sunucuyu başlatır. İlk girişte `/admin` ilk süper yönetici hesabını açtırır.
6. Tanıtım sitesi (bir kez): platform konteynerinde `LANDING_HOST=<alan-adı> pnpm landing`.

## Şema değişikliği

Yerelde şema otomatik push'lanır; canlı yalnızca migration ile değişir. Koleksiyon/alan değişince:

```sh
pnpm --filter @bykus/platform payload migrate:create <ad>
```

Oluşan `apps/platform/src/migrations/*` dosyalarını aynı commit'e ekle. Migration'sız şema değişikliği
canlıda alanın eksik kalmasına yol açar.

## Cloudflare

Platform alan adı (`PLATFORM_DOMAIN`, ör. `bykus.app`) Cloudflare'de bir zone; `CLOUDFLARE_ZONE_ID` o
zone. API anahtarı izinleri: Zone → Cache Purge: Purge, SSL and Certificates: Edit.

- DNS (proxy açık): `panel`, `mcp`, `sites` → sunucu; `*` → `sites` (müşterilerin platform alt alan
  adları, ör. `musteri.bykus.app`). Kök alan adı tanıtım sitesi için `sites`'a.
- **Cloudflare for SaaS:** SSL/TLS → Custom Hostnames → fallback origin `sites.<PLATFORM_DOMAIN>`.
  Süper yönetici panelde platform alt alan adı dışında bir alan adı ekleyince (paket "Özel alan adı"
  izni ister) platform özel hostname'i API ile açar; alan adı silinince kaldırır. Durum alanı kayıtta
  yenilenir.
- Müşteri tarafı: `www.musteri.com` için CNAME → `sites.<PLATFORM_DOMAIN>`. Kök alan adı (`musteri.com`)
  için müşterinin DNS'i CNAME düzleştirme desteklemeli (Cloudflare DNS'te olur) ya da `www`'ye yönlendirilir.
- Sunucuda ters vekil bilinmeyen Host'ları da `web`'e iletmeli (Traefik'te düşük öncelikli
  catch-all yönlendirici); Cloudflare SSL modu Full.
- Sunucuya 80/443 yalnızca Cloudflare IP'lerinden (Hetzner güvenlik duvarı). Ancak bundan sonra
  `CLIENT_IP_HEADER=cf-connecting-ip` (yoksa başlık taklit edilir, hız sınırı atlatılır).
- Müşteri sitelerinin HTML'i için Cache Rule: "Eligible for cache" (Astro `s-maxage` gönderir).
- Müşteri alan adlarında HSTS Cloudflare'de açılır.
