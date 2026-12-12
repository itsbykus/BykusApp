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

## Bileşenler

```
themes/<id>/
  schema.ts               defineTheme (tokenlar)
  Layout.astro            sayfa iskeleti (isteğe bağlı)
  components/<slug>.astro blok bileşeni (isteğe bağlı), ör. components/hero.astro
  parts/*.astro           yardımcı bileşenler (components/ dışında tutun)
```

- Eksik olan her dosya için **temel tema** (`themes/base`) kullanılır. Yalnızca tokenlardan oluşan bir tema
  da çalışır; değiştirmek istediğiniz blokları yazmanız yeterli.
- Blok bileşeni props: `{ block, site }`. `block` tipleri `@bykus/sdk` içinde: `HeroBlockData`,
  `TextBlockData` ... Görseller `isMedia()` ile kontrol edilir (silinmiş görsel `null` gelebilir).
- `text` bloğunun `content.html` alanı platformda üretilmiş, temizlenmiş HTML'dir: `set:html` ile basılır.
  Başka hiçbir alanı `set:html` ile basmayın.
- Layout props: `{ site, page, tokens }`. `page` 404'te `null`. Tokenları `tokensToCss(tokens)` ile
  `<style set:html>` içine yazın; `page.draft` ise taslak şeridi gösterin.
- `site`: `{ name, theme, description?, logo?, menus?: { header, footer }, ... }`. Menü öğeleri
  `{ label, url }` (adres platformda doğrulanmış). Aktif menü bağlantısına `aria-current="page"` verin.
- **`<head>` içinde `<slot name="head" />` zorunlu** (registry testi denetler). Başlık, meta açıklama,
  canonical, hreflang, Open Graph ve JSON-LD buradan gelir (`@bykus/seo`); temada `<title>` yazmayın.
- Görsellerde `srcSet(media)` (`@bykus/sdk`) ile WebP boyutlarını `srcset` olarak verin; `sizes`
  niteliğini blok düzenine göre yazın (örnek: `themes/base/parts/Image.astro`).
- Bileşenler JS göndermez (Astro varsayılanı). İstemci betiği gerekiyorsa önce tartışın: hedef sayfa başı
  JS ≈ 0.
- **CSP (hash tabanlı):** `<style>` blokları ve Astro'nun işlediği betikler serbest. Satır içi `style=""`
  niteliği, `is:inline` betik, `onclick` gibi olay nitelikleri ve dış kaynak (CDN font/betik) tarayıcıda
  engellenir. Görseller `https:` adreslerinden yüklenebilir. Tokenların `<style>`'ı sayfada hash'lenir:
  içeriği `tokensToCss(tokens)` ile birebir aynı olmalı. Tek istisna Cloudflare Turnstile betiği.
- `contact` bloğunu yeniden yazan tema formu `POST /api/form`'a gönderir (alanlar: `path`, `name`, `email`,
  `phone`, `message`, bal küpü `website`) ve `site.turnstileSiteKey` doluysa Turnstile parçacığını ekler
  (örnek: `themes/base/components/contact.astro`); yoksa o sitede form gönderimi reddedilir.
- Çocuk bileşene verilen `class` için stili `:global(.ad)` ile yazın (Astro stil kapsamı).

## Yerelde görmek

```sh
pnpm --filter @bykus/platform db      # 1. terminal
pnpm --filter @bykus/platform dev     # 2. terminal
pnpm --filter @bykus/platform seed    # bir kez: demo site
pnpm --filter @bykus/web dev          # 3. terminal → http://demo.localhost:4321
```

Demo sitenin temasını panelden (**Site ayarları → Genel → Tema**) değiştirerek yeni temayı görün.

## Paketlere açma

Tema registry'ye girdikten sonra superadmin panelde **Paketler → İzinli temalar** alanına kimliği yazar;
site sahibi **Site ayarları → Tema** alanında yalnızca paketinin izin verdiği temaları seçebilir (temel
tema her zaman serbest). Paket sonradan daraltılırsa site temel temaya düşer.

## Kontrol

```sh
pnpm lint && pnpm typecheck && pnpm test
```

`packages/registry` testi registry'nin güncel olduğunu da denetler; hata verirse `pnpm registry`.
