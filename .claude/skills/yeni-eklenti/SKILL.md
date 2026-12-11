---

name: yeni-eklenti
description: BykusApp'e yeni eklenti (plugin) eklerken ya da bir eklentiye koleksiyon/blok eklerken kullan (plugins/*, definePlugin, "yeni eklenti", blog, randevu, e-ticaret gibi modüller).
---

# Yeni eklenti

Rehber: [docs/PLUGIN-GUIDE.md](../../../docs/PLUGIN-GUIDE.md). Önce onu oku; Payload alan/erişim
ayrıntıları için `payload` skill'ini kullan.

## Adımlar

1. Kimliği seç: küçük harf, rakam, tire. `plugins/` altında aynı adla klasör olmamalı.
2. İskeleti oluştur:

   ```sh
   pnpm new:plugin <id> --name "Görünen ad"
   ```
3. `plugins/<id>/index.ts` içinde `collections` ve `blocks` tanımla:
   - Slug'lar `<id>-` ile başlar.
   - Her koleksiyonda `access.read/create/update/delete` fonksiyon. Kiracı filtresi platformca otomatik
     eklenir; sen rol/yayın durumu kuralını yaz.
   - Bağlantılar için `linkField`, görseller için `imageField` (`@bykus/sdk`).
4. Test yaz: en az bir kiracı izolasyon testi (A kiracısının kaydını B göremez). Örnek:
   `apps/platform/tests/tenant-isolation.test.ts`.
5. Kontrol: `pnpm lint && pnpm typecheck && pnpm test`.
6. Commit: `feat(plugin-<id>): ...`.

## Yapma

- `auth` koleksiyonu, kullanıcı/rol alanı ya da çekirdek koleksiyonlara (users, tenants, plans) dokunan
  hook ekleme.
- Erişim kuralı `() => true` olan yazma işlemi (create/update/delete) ekleme.
- Registry dosyalarını elle düzenleme: `pnpm registry`.
- Gizli değeri koda yazma; `.env` + `.env.example` (değersiz).
