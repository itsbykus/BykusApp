# BykusApp

Çok kiracılı site platformu: müşteri siteleri, müşteri paneli, superadmin paneli, modüler tema ve
eklentiler, pakete göre açılan özellikler ve MCP ile yapay zekâ destekli yönetim.

- Mimari: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Yol haritası: [docs/ROADMAP.md](docs/ROADMAP.md)
- Güncel durum: [docs/PROGRESS.md](docs/PROGRESS.md)

## Geliştirme

Gereksinim: Node `>=26.13.1`, pnpm 12.

```sh
pnpm install
pnpm lint
pnpm typecheck
pnpm test
```

Ortam değişkenleri için `.env.example` dosyasını `.env` olarak kopyalayıp doldurun.
