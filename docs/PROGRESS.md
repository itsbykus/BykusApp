# İlerleme

> Her adım sonunda güncellenir. Yeni oturum buradan başlar.

- **Aktif faz:** 1 — Çekirdek platform
- **Son biten adım:** 1.1 Node 26 LTS, yerel DB = embedded-postgres (PG 18)
- **Sıradaki adım:** 1.2 apps/platform Payload iskeleti (yarım: dosyalar kopyalandı, config yazılacak)
- **Durum:** devam ediyor

## Açık notlar / kararlar

- 2026-12-11: Altyapı kararları alındı (bkz. ARCHITECTURE.md "Kararlar").
- Yerel makinede Docker yok → Faz 1'de yerel Postgres yöntemi seçilecek
  (Windows için PostgreSQL kurulumu veya Hetzner'deki Postgres'e SSH tüneli).
- Payload 3.96 Node `^24.22.3` istiyor; yerelde `v24.22.0` var → Faz 1 başında Node güncellenmeli.
- Secret taraması: gitleaks yerine GitHub secret scanning + push protection; CodeQL default setup.
