// R2'deki yedeği bir veritabanına geri yükler (hedefin içi silinip yeniden kurulur).
// Kullanım: RESTORE_DATABASE_URL=postgres://.../bykus_geri pnpm --filter @bykus/platform restore
// RESTORE_KEY: yedek anahtarı (varsayılan en yenisi). Hedef DATABASE_URL ile aynıysa (canlı) yalnızca
// RESTORE_CONFIRM_LIVE=evet ile çalışır. Önerilen akış: önce ayrı veritabanına yükle, kontrol et.
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { backupStore, downloadBackup, latestKey, listBackups, restoreDatabase } from '../src/backup'

const target = process.env.RESTORE_DATABASE_URL
if (!target) throw new Error('RESTORE_DATABASE_URL gerekli (hedef veritabanı; içi silinir)')
if (target === process.env.DATABASE_URL && process.env.RESTORE_CONFIRM_LIVE !== 'evet') {
  throw new Error('Hedef canlı veritabanı. Bilinçliyse RESTORE_CONFIRM_LIVE=evet ekleyin.')
}

const store = backupStore()
const key = process.env.RESTORE_KEY || latestKey(await listBackups(store))
if (!key) throw new Error('Yedek bulunamadı')
const dir = await mkdtemp(path.join(tmpdir(), 'bykus-restore-'))
try {
  const file = path.join(dir, 'db.dump')
  await downloadBackup(store, key, file)
  await restoreDatabase(target, file)
  console.log(`Geri yüklendi: ${key}`)
} finally {
  await rm(dir, { recursive: true, force: true })
}
process.exit(0)
