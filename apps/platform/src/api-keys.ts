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

// Platform geneli (süper yönetici) anahtarları: ayrı önek ve kapsamlar; site içeriğine erişmez.
export const PLATFORM_KEY_PREFIX = 'bka_'

export const PLATFORM_SCOPES = [
  { value: 'platform:read', label: 'Siteleri ve paketleri listele' },
  { value: 'platform:write', label: 'Site oluştur, durumunu ve paketini değiştir' },
] as const

export type PlatformScope = (typeof PLATFORM_SCOPES)[number]['value']

export const generatePlatformKey = () => PLATFORM_KEY_PREFIX + randomBytes(32).toString('base64url')
