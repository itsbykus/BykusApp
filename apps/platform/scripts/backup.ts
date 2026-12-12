// Veritabanı yedeği → R2. Coolify'da zamanlanmış görev olarak (ör. her gece) çalışır.
// Kullanım: pnpm --filter @bykus/platform backup
// Gerekli: DATABASE_URL, BACKUP_BUCKET (özel bucket; medya bucket'ı değil), S3_ENDPOINT,
// S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY. İsteğe bağlı: BACKUP_RETENTION_DAYS (30), PG_BIN.
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  backupKey,
  backupStore,
  deleteBackups,
  dumpDatabase,
  expiredKeys,
  listBackups,
  uploadBackup,
} from '../src/backup'

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) throw new Error('DATABASE_URL tanımlı değil')

const store = backupStore()
const dir = await mkdtemp(path.join(tmpdir(), 'bykus-backup-'))
try {
  const file = path.join(dir, 'db.dump')
  const key = backupKey()
  await dumpDatabase(databaseUrl, file)
  await uploadBackup(store, key, file)
  const old = expiredKeys(await listBackups(store), Number(process.env.BACKUP_RETENTION_DAYS || 30))
  await deleteBackups(store, old)
  console.log(`Yedek yüklendi: ${key}. Silinen eski yedek: ${old.length}`)
} finally {
  await rm(dir, { recursive: true, force: true })
}
process.exit(0)
