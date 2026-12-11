// Yerel geliştirme veritabanı: Docker/kurulum gerektirmeyen gerçek PostgreSQL.
// Veri apps/platform/.data/postgres altında kalıcıdır. Durdurmak için Ctrl+C.
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import EmbeddedPostgres from 'embedded-postgres'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const databaseDir = path.join(root, '.data', 'postgres')
const port = Number(process.env.PGPORT || 5432)
const fresh = !existsSync(databaseDir)

const pg = new EmbeddedPostgres({
  databaseDir,
  port,
  user: 'postgres',
  password: 'postgres', // sadece yerel makine, dışarı açık değil
  persistent: true,
  // Windows'ta Türkçe locale adı (ASCII dışı) initdb'yi bozar.
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  // PG 18 io_worker süreçleri Windows'ta durdurulunca sahipsiz kalıyor.
  postgresFlags: ['-c', 'io_method=sync'],
})

if (fresh) await pg.initialise()
await pg.start()
if (fresh) await pg.createDatabase('bykus')

console.log(`PostgreSQL hazır: postgres://postgres:postgres@127.0.0.1:${port}/bykus`)

const stop = async () => {
  await pg.stop()
  process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
