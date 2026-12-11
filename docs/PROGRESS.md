# İlerleme

> Her adım sonunda güncellenir. Yeni oturum buradan başlar.

- **Aktif faz:** 1 — Çekirdek platform (başlamadı, "devam" onayı bekleniyor)
- **Son biten adım:** Faz 0 tamam (0.4 CI yeşil, 2026-12-11)
- **Sıradaki adım:** 1.1 Node güncelle (>=24.22.3), yerel Postgres yöntemi
- **Durum:** faz sonu — kullanıcı onayı bekleniyor

## Açık notlar / kararlar

- 2026-12-11: Altyapı kararları alındı (bkz. ARCHITECTURE.md "Kararlar").
- Yerel makinede Docker yok → Faz 1'de yerel Postgres yöntemi seçilecek
  (Windows için PostgreSQL kurulumu veya Hetzner'deki Postgres'e SSH tüneli).
- Payload 3.96 Node `^24.22.3` istiyor; yerelde `v24.22.0` var → Faz 1 başında Node güncellenmeli.
- Secret taraması: gitleaks yerine GitHub secret scanning + push protection; CodeQL default setup.
