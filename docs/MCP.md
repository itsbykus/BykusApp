# MCP sunucusu

Site sahipleri ve editörler sitelerini AI ajanlarından (Claude Code, Claude Desktop vb.) yönetir.
`apps/mcp`, Streamable HTTP (durumsuz), tek uç nokta: `POST /mcp`.

## Anahtar

1. Panel → **API anahtarları** → yeni kayıt: ad, kapsamlar, isteğe bağlı son geçerlilik.
2. Kaydet → **Yeni anahtar üret**. Anahtar (`bk_...`) bir kez gösterilir; veritabanında yalnızca
   SHA-256 özeti durur. Yeniden üretmek eskisini geçersiz kılar.

Anahtar, oluşturan kullanıcının yetkileriyle çalışır (editör anahtarı temayı değiştiremez, başka siteyi
göremez). Kullanıcı siteden çıkarılınca, site askıya alınınca ya da süre dolunca anahtar çalışmaz.
Anahtarı yalnızca kendi kullanıcısı üretebilir; site sahibi sitedeki anahtarları silebilir.

| Kapsam            | Araçlar                                                                                        |
| ----------------- | ---------------------------------------------------------------------------------------------- |
| `content:read`    | site_info, list_pages, get_page, get_settings, list_media, list_themes, list_blocks, seo_audit |
| `content:write`   | create_page, update_page, add_block, update_block, remove_block (hep taslak)                   |
| `content:publish` | publish_page, unpublish_page, delete_page                                                      |
| `settings:write`  | update_settings, update_menus                                                                  |
| `media:write`     | upload_media (base64, en fazla 10 MB)                                                          |

Kapsamı olmayan araç listelenmez. Paket kısıtları (sayfa/depolama sınırı, izinli bloklar ve temalar)
panelle aynı kodla uygulanır. Rich text alanları Markdown olarak yazılır ve okunur.

## Platform anahtarı (süper yönetici)

Panelde **Platform anahtarları** (yalnızca süper yönetici) → kayıt → "Yeni anahtar üret". Anahtar `bka_`
ile başlar, kiracıya bağlı değildir ve site içeriğine dokunmaz. Kapsamlar:

- `platform:read`: `list_sites` (durum, paket, kullanım, alan adları, sahipler), `list_plans`
- `platform:write`: `create_site` (site + alan adı + sahip hesabı), `set_site_status` (askıya al/aç),
  `set_site_plan`

Anahtar oluşturan süper yöneticinin yetkisiyle çalışır; değişiklikler denetim kaydına onun adıyla yazılır.
Kişi süper yönetici olmaktan çıkınca anahtar geçersizdir. Bağlantı adresi site anahtarıyla aynı (`/mcp`).

## Çalıştırmak

```sh
# apps/mcp/.env: platformla aynı DATABASE_URL ve PAYLOAD_SECRET, MCP_PORT=3100
pnpm --filter @bykus/mcp dev
```

Claude Code'a bağlamak:

```sh
claude mcp add --transport http bykus http://localhost:3100/mcp --header "Authorization: Bearer bk_..."
```

## Bağlantı testi

```sh
pnpm --filter @bykus/mcp smoke
```

Geçici PostgreSQL açar, örnek site + anahtar oluşturur, MCP sürecini gerçek çalışma zamanıyla
(`node --import tsx`) başlatır ve MCP istemcisiyle araçları listeleyip sayfa oluşturur.
