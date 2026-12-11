---

name: yeni-tema
description: BykusApp'e yeni tema eklerken ya da bir temanın tokenlarını/görünümünü değiştirirken kullan (themes/*, defineTheme, tasarım tokenları, "yeni tema", "tema oluştur").
---

# Yeni tema

Rehber: [docs/THEME-GUIDE.md](../../../docs/THEME-GUIDE.md). Önce onu oku.

## Adımlar

1. Kimliği seç: küçük harf, rakam, tire. `themes/` altında aynı adla klasör olmamalı.
2. İskeleti oluştur (elle klasör açma; registry ve lockfile'ı bu komut günceller):

   ```sh
   pnpm new:theme <id> --name "Görünen ad"
   ```
3. `themes/<id>/schema.ts` içinde `description` ve `tokens` alanlarını kullanıcının istediği tasarıma
   göre doldur. Zorunlu: `colors.primary/background/text`, `fonts.heading/body`.
4. Renk kontrastı: `text` ile `background` arasında en az 4.5:1 (WCAG AA) olsun.
5. Kontrol: `pnpm lint && pnpm typecheck && pnpm test`.
6. Commit: `feat(theme-<id>): ...`.

## Yapma

- `packages/registry/src/generated.ts` veya registry `package.json` bağımlılıklarını elle düzenleme:
  `pnpm registry` üretir.
- Yeni blok tipi için temaya alan ekleme. Blok yapısı `@bykus/sdk` çekirdeğinde ya da bir eklentide
  tanımlanır; tema yalnızca görünüşü verir.
- Müşteriye ait gerçek veri (logo URL'si, e-posta, alan adı) koyma: repo public.

Blok görünümünü değiştirmek için `components/<blok>.astro`, iskelet için `Layout.astro` yaz; yazmadıkların
temel temadan gelir. Kurallar: THEME-GUIDE "Bileşenler". Sonucu `demo.localhost:4321` üzerinde, masaüstü ve
375 px genişlikte gözle kontrol et.
