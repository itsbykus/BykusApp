# Tema rehberi

Tema, içeriğin **görünüşüdür**: tasarım tokenları + (Faz 3'ten itibaren) Astro bileşenleri. İçerik
yapısını tema belirlemez; blok tipleri `@bykus/sdk` çekirdek kütüphanesinden gelir. Bu yüzden müşteri tema
değiştirdiğinde içeriği kaybolmaz.

## Yeni tema

```sh
pnpm new:theme <id> --name "Görünen ad"
```

Komut şunları yapar:

1. `themes/<id>/package.json` (`@bykus/theme-<id>`) ve `themes/<id>/schema.ts` dosyalarını yazar.
2. `pnpm registry` ile `packages/registry` listesini ve bağımlılıklarını günceller.
3. `pnpm install` çalıştırır.

Kimlik kuralı: küçük harf, rakam, tire (`koyu`, `kurumsal-mavi`). Klasör adı = kimlik = paket soneki.

## schema.ts

```ts
import { defineTheme } from '@bykus/sdk'

export default defineTheme({
  id: 'koyu',
  name: 'Koyu',
  description: 'Koyu zeminli, sade tema',
  tokens: {
    colors: { primary: '#f59e0b', background: '#0b0b0c', text: '#f4f4f5', muted: '#a1a1aa' },
    fonts: { heading: 'Georgia, serif', body: 'system-ui, sans-serif' },
    radius: '0.25rem',
  },
})
```

`colors.primary`, `colors.background`, `colors.text` ve `fonts.heading`, `fonts.body` zorunludur; başka
renk anahtarları serbesttir.

## Bloklar

Her tema şu çekirdek blokları render etmelidir (`coreBlocks`, `packages/sdk/src/blocks`):

| slug       | Ne işe yarar                             |
| ---------- | ---------------------------------------- |
| `hero`     | Giriş: başlık, açıklama, görsel, 2 buton |
| `text`     | Zengin metin (Lexical)                   |
| `features` | Özellik kartları (en fazla 12)           |
| `gallery`  | Görsel galerisi                          |
| `pricing`  | Fiyat paketleri                          |
| `faq`      | Soru-cevap (FAQPage JSON-LD'ye kaynak)   |
| `cta`      | Çağrı + tek buton                        |
| `contact`  | E-posta, telefon, adres                  |

Eklentiler ek blok getirebilir (`<eklenti-id>-...`); tema bunları da stillendirebilir.

> Bileşen sözleşmesi (`components/<slug>.astro`, layout'lar, `preview.png`) Faz 3'te renderer ile
> birlikte tanımlanır ve bu rehbere eklenir.

## Paketlere açma

Tema registry'ye girdikten sonra superadmin panelde **Paketler → İzinli temalar** alanına kimliği yazar;
kiracının **Tema** alanı da yalnızca registry'deki kimlikleri kabul eder.

## Kontrol

```sh
pnpm lint && pnpm typecheck && pnpm test
```

`packages/registry` testi registry'nin güncel olduğunu da denetler; hata verirse `pnpm registry`.
