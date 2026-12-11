# Eklenti rehberi

Eklenti, platforma **yeni veri ve yeni bloklar** ekleyen kod paketidir (blog, randevu, e-ticaret...).
Hangi kiracıda açık olduğu paket (plan) ayarıyla belirlenir. Panelden kod yükleme yoktur; eklenti repoda
yazılır, push ile deploy edilir.

## Yeni eklenti

```sh
pnpm new:plugin <id> --name "Görünen ad"
```

`plugins/<id>/package.json` (`@bykus/plugin-<id>`) ve `plugins/<id>/index.ts` oluşur, registry güncellenir,
`pnpm install` çalışır.

## index.ts

```ts
import type { Access } from 'payload'
import { definePlugin, linkField } from '@bykus/sdk'

const loggedIn: Access = ({ req }) => Boolean(req.user)

export default definePlugin({
  id: 'blog',
  name: 'Blog',
  collections: [
    {
      slug: 'blog-posts',
      labels: { singular: 'Yazı', plural: 'Yazılar' },
      admin: { useAsTitle: 'title' },
      access: { read: loggedIn, create: loggedIn, update: loggedIn, delete: loggedIn },
      fields: [
        { name: 'title', label: 'Başlık', type: 'text', required: true },
        { name: 'content', label: 'İçerik', type: 'richText' },
      ],
    },
  ],
  blocks: [
    {
      slug: 'blog-latest',
      interfaceName: 'BlogLatestBlock',
      labels: { singular: 'Son yazılar', plural: 'Son yazılar' },
      fields: [
        { name: 'count', label: 'Adet', type: 'number', defaultValue: 3, min: 1, max: 12 },
        linkField('more', 'Tümü butonu'),
      ],
    },
  ],
})
```

İskelet `payload` paketini yalnızca tipler için devDependency olarak ekler; platform sürümüyle aynı
tutun.

## Kurallar (`definePlugin` ve registry denetler)

- Kimlik: küçük harf, rakam, tire. Klasör adı = kimlik.
- Koleksiyon ve blok slug'ları `<id>-` ile başlar (çakışmayı önler: `blog-posts`, `blog-latest`).
- Her koleksiyonda `access.read/create/update/delete` fonksiyon olarak tanımlı olmalı.
- `auth` koleksiyonu açılamaz; kullanıcı ve roller yalnızca çekirdekte.
- Blok slug'ları çekirdek bloklarla ve diğer eklentilerle çakışamaz.
- Bağlantı alanlarında `linkField` kullanın: `javascript:` gibi adresleri reddeder.

## Kiracı izolasyonu

Platform, eklenti koleksiyonlarını **otomatik** olarak multi-tenant eklentisine ekler: her kayda `tenant`
alanı gelir, okuma/yazma kullanıcının sitesiyle sınırlanır. Erişim kurallarınız bunun üstüne uygulanır;
kiracı filtresini kendiniz yazmanız gerekmez, ama kaldıramazsınız.

## Blok bileşenleri

Eklenti bloğunun görünümü `plugins/<id>/components/<blok-slug>.astro` dosyasıdır (ör.
`plugins/blog/components/blog-latest.astro`). Tema aynı adla bir bileşen verirse temanınki kullanılır.
Props ve kurallar tema bileşenleriyle aynı: [THEME-GUIDE.md](THEME-GUIDE.md#bileşenler).

Paket eklentiye izin vermiyorsa bloğu renderer hiç almaz (`/api/render` ayıklar).

## Sonraki fazlarda

Paket kısıtının panelde uygulanması (Faz 4), MCP araçları (Faz 5), eklentiye özel Astro rotaları.

## Kontrol

```sh
pnpm lint && pnpm typecheck && pnpm test
```
