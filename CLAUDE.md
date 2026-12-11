# BykusApp — Claude Code çalışma kuralları

Çok kiracılı site platformu (WordPress/Wix/Shopify benzeri). Mimari: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Oturum başında (her zaman)

1. Önce [docs/PROGRESS.md](docs/PROGRESS.md) dosyasını oku: aktif faz, son biten adım, sıradaki adım.
2. `git status` ve `git log -5 --oneline` ile yarım kalmış iş var mı bak. `wip:` commit'i varsa oradan devam et.
3. Kullanıcı "devam" ya da "kaldığın yerden devam et" derse PROGRESS'teki **sıradaki adım**dan başla.

## Faz disiplini

- Faz ortasında kullanıcıdan onay bekleme; fazın tüm adımlarını bitir.
- **Sadece faz sonunda dur:** testler yeşil, PROGRESS güncel, commit + push, kısa özet ver ve
  kullanıcıdan "devam" onayı bekle. Onay gelmeden yeni faza başlama.
- Gerçekten kullanıcıya ait bir karar çıkarsa (para, geri alınamaz işlem, dış servise yayın) sor.

## Kesintiye dayanıklılık

- Her adım bitince: [docs/ROADMAP.md](docs/ROADMAP.md) kutusunu işaretle, PROGRESS'i güncelle, commit'le.
- Uzun bir adımın ortasında anlamlı bir noktaya gelince `wip: <ne yapıldı>` commit'i at ve PROGRESS'e
  "yarım: ..." notu düş. Amaç: elektrik/limit kesintisinde en fazla bir adımlık iş kaybı.
- Push faz sonunda ve gün içinde ara ara yapılır.

## Kod kuralları

- TypeScript, pnpm workspaces + Turborepo. Format/lint: Biome (`pnpm lint`, `pnpm format`).
- Faz sonu kontrolü: `pnpm lint && pnpm typecheck && pnpm test`.
- Tema/eklenti yalnızca kod paketi olarak eklenir (`themes/*`, `plugins/*`); panelden kod yükleme yok.
- Her veri kaydı kiracıya bağlıdır; erişim kuralı olmayan koleksiyon/endpoint eklenmez.
- Commit mesajları Conventional Commits, Türkçe açıklama serbest.

## Güvenlik (repo PUBLIC)

- Gizli değerler sadece `.env` içinde; `.env` asla commit'lenmez. Yeni değişken adı `.env.example`'a
  değersiz eklenir.
- Anahtarlar `~/.secrets/anahtarlar.env` dosyasında: içeriğini okuma/yazdırma. Gerekeni komutla kopyala,
  ör. `grep '^SUPABASE_' ~/.secrets/anahtarlar.env >> .env`.
- Müşteri verisi, e-posta, alan adı listesi gibi bilgiler repoya girmez (seed verisi sahte olur).
