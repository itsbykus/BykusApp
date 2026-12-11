# İlerleme

> Her adım sonunda güncellenir. Yeni oturum buradan başlar.

- **Aktif faz:** 2 — SDK + registry
- **Son biten adım:** 2.2 çekirdek bloklar (`packages/sdk/src/blocks`)
- **Sıradaki adım:** 2.3 `packages/registry` + üretim betiği
- **Durum:** yarım: registry paketi + üretici hazır; platform bağlantısı `themes/base` iskeletinden sonra (2.4)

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
