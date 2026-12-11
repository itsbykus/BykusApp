# İlerleme

> Her adım sonunda güncellenir. Yeni oturum buradan başlar.

- **Aktif faz:** 3 — Renderer
- **Son biten adım:** Faz 2 tamam (2026-12-11): sdk + 8 çekirdek blok, registry, iskelet komutları, rehberler
- **Sıradaki adım:** 3.1 `apps/web`: Astro SSR, Host → kiracı çözümleme
- **Durum:** yarım: apps/web + temel tema render ediyor (container testleri yeşil); sıradaki seed + tarayıcıda uçtan uca kontrol

## Açık notlar / kararlar

- 2026-12-11: Altyapı kararları alındı (bkz. ARCHITECTURE.md "Kararlar").
- Node 26 LTS (yerel v26.15.0). Yerel DB: `pnpm --filter @bykus/platform db` (embedded-postgres, PG 18,
  veri `apps/platform/.data/`). Sonra ayrı terminalde `pnpm --filter @bykus/platform dev` → http://localhost:3000/admin
- Windows'ta initdb Türkçe locale adıyla bozuluyor → `--locale=C --encoding=UTF8` kullanılıyor.
- Şema yerelde otomatik push'lanıyor. **Canlıya almadan önce (Faz 9) ilk migration üretilmeli** (`payload migrate:create`).
- Owner'ın kendi sitesine editör eklemesi bilinçli olarak kapalı; Faz 4'te açılacak.
- Güvenlik override'ları `pnpm-workspace.yaml`'da (dompurify, happy-dom, esbuild); Payload güncellenince gözden geçir.
- pnpm 12 yeni sürümleri bekletiyor (minimumReleaseAge); taze Payload sürümleri `pnpm-workspace.yaml`'da istisna.
- Secret taraması: gitleaks yerine GitHub secret scanning + push protection; CodeQL default setup.
- Faz 2: tema/eklenti kimlikleri `text` + registry doğrulaması (select = Postgres enum = her yenide migration).
  Panelde seçilebilir liste istenirse Faz 8'de özel admin bileşeni.
- Faz 2: `pnpm registry --check` registry testinde de koşuyor; `themes/*` veya `plugins/*` değişince `pnpm registry`.
- Faz 2: `transpilePackages` gerekmedi; Turbopack workspace TS paketlerini dev ve build'de derliyor (denendi).
- Çekirdek bloklardaki `upload` alanları henüz kiracıya göre filtrelenmiyor; Faz 4 sayfa düzenleyicide
  `filterOptions` ile kiracı medya kısıtı eklenmeli (A, B'nin medyasını seçememeli).
- Windows'ta platform testi sonunda ara sıra `EBUSY rmdir` uyarısı (geçici PG klasörü); çıkış kodu 0.
