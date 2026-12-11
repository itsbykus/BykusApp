import { createHash, randomBytes } from 'node:crypto'

// MCP API anahtarları: `bk_` + 32 bayt rastgele. Veritabanında yalnızca SHA-256 özeti durur;
// anahtar üretildiği anda bir kez gösterilir.

export const API_KEY_PREFIX = 'bk_'

export const SCOPES = [
  { value: 'content:read', label: 'İçeriği oku (sayfalar, ayarlar, medya, şemalar)' },
  { value: 'content:write', label: 'Sayfa ve blokları taslak olarak düzenle' },
  { value: 'content:publish', label: 'Yayınla, yayından kaldır, sayfa sil' },
  { value: 'settings:write', label: 'Site ayarları ve menüler' },
  { value: 'media:write', label: 'Medya yükle' },
] as const

export type Scope = (typeof SCOPES)[number]['value']

export const generateApiKey = () => API_KEY_PREFIX + randomBytes(32).toString('base64url')

export const hashApiKey = (key: string) => createHash('sha256').update(key).digest('hex')
