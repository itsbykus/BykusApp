# İlerleme

> Her adım sonunda güncellenir. Yeni oturum buradan başlar.

- **Aktif faz:** 2 — SDK + registry (başlamadı, "devam" onayı bekleniyor)
- **Son biten adım:** Faz 1 tamam (2026-12-11): panel çalışıyor, 14 izolasyon testi CI'da yeşil
- **Sıradaki adım:** 2.1 `packages/sdk`: defineTheme / definePlugin / blok sözleşmesi
- **Durum:** faz sonu — kullanıcı onayı bekleniyor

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
