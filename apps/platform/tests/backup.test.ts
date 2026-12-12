import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import {
  type BackupStore,
  backupKey,
  deleteBackups,
  dumpDatabase,
  expiredKeys,
  latestKey,
  listBackups,
  restoreDatabase,
  runPg,
} from '@/backup'

// Faz 7.4: yedekleme ve geri yükleme.
describe('yedek adları ve saklama', () => {
  it('anahtar tarihten türer ve sıralanabilir', () => {
    expect(backupKey(new Date('2026-12-12T10:30:05.123Z'))).toBe(
      'postgres/bykus-20261212T103005Z.dump',
    )
  })

  it('süresi geçenler silinir, en yeni 3 yedek her durumda kalır', () => {
    const now = new Date('2026-12-31T00:00:00Z')
    const keys = ['01', '02', '03', '20', '30'].map((d) => `postgres/bykus-202612${d}T000000Z.dump`)
    expect(expiredKeys([...keys, 'postgres/baska.txt'], 7, now)).toEqual([
      'postgres/bykus-20261202T000000Z.dump',
      'postgres/bykus-20261201T000000Z.dump',
    ])
    // Hepsi eski olsa da son üçü kalır (yedekleme durduysa son kopyalar silinmesin).
    expect(expiredKeys(keys, 1, new Date('2027-06-01T00:00:00Z'))).toHaveLength(2)
    expect(latestKey(keys)).toBe('postgres/bykus-20261230T000000Z.dump')
    expect(latestKey([])).toBeNull()
  })

  it('liste sayfalanır, silme 1000lik gruplarla', async () => {
    const sent: { name: string; input: Record<string, unknown> }[] = []
    const store = {
      bucket: 'b',
      client: {
        send: async (cmd: { constructor: { name: string }; input: Record<string, unknown> }) => {
          sent.push({ name: cmd.constructor.name, input: cmd.input })
          if (cmd.constructor.name === 'ListObjectsV2Command') {
            return cmd.input.ContinuationToken
              ? { Contents: [{ Key: 'postgres/b' }] }
              : { Contents: [{ Key: 'postgres/a' }], NextContinuationToken: 't' }
          }
          return {}
        },
      },
    } as unknown as BackupStore
    expect(await listBackups(store)).toEqual(['postgres/a', 'postgres/b'])
    await deleteBackups(
      store,
      Array.from({ length: 1500 }, (_, i) => `k${i}`),
    )
    const deletes = sent.filter((s) => s.name === 'DeleteObjectsCommand')
    expect(deletes.map((d) => (d.input.Delete as { Objects: unknown[] }).Objects.length)).toEqual([
      1000, 500,
    ])
  })
})

// pg_dump/pg_restore sunucuyla aynı ana sürüm (18) olmalı: CI'da PG_BIN ile koşar, yerelde atlanır.
describe.skipIf(!process.env.PG_BIN)('geri yükleme testi (gerçek PostgreSQL)', () => {
  let payload: Payload
  let dir: string
  let source: string
  let target: string

  const count = async (url: string, table: string) =>
    Number((await runPg('psql', ['-At', '-c', `SELECT count(*) FROM ${table}`], url)).trim())

  beforeAll(async () => {
    source = inject('databaseUrl')
    process.env.DATABASE_URL = source
    process.env.PAYLOAD_SECRET = 'test-secret-only-for-tests'
    const { getPayload } = await import('payload')
    payload = await getPayload({ config: (await import('@/payload.config')).default })
    const plan = await payload.create({
      collection: 'plans',
      data: { name: 'Yedek', slug: 'yedek', themes: ['base'] },
    })
    const tenant = await payload.create({
      collection: 'tenants',
      data: { name: 'Yedek Firma', slug: 'yedek-firma', status: 'active', plan: plan.id },
    })
    await payload.create({
      collection: 'pages',
      data: { tenant: tenant.id, title: 'Yedeklenen', path: '/', _status: 'published' },
    })
    dir = await mkdtemp(path.join(tmpdir(), 'bykus-backup-test-'))
    const url = new URL(source)
    url.pathname = '/bykus_geri_test'
    target = url.toString()
    await runPg('psql', ['-c', 'CREATE DATABASE bykus_geri_test'], source)
  })

  afterAll(async () => {
    await payload?.destroy()
    if (dir) await rm(dir, { recursive: true, force: true })
  })

  it('döküm boş veritabanına geri yüklenir, veriler aynı; tekrar yükleme de çalışır', async () => {
    const file = path.join(dir, 'db.dump')
    await dumpDatabase(source, file)
    await restoreDatabase(target, file)
    for (const table of ['tenants', 'plans', 'pages', 'users']) {
      expect(await count(target, table)).toBe(await count(source, table))
    }
    const sql = "SELECT count(*) FROM pages WHERE title = 'Yedeklenen'"
    expect((await runPg('psql', ['-At', '-c', sql], target)).trim()).toBe('1')
    // --clean: dolu hedefe ikinci kez yükleme çakışmadan çalışır.
    await restoreDatabase(target, file)
    expect(await count(target, 'pages')).toBe(await count(source, 'pages'))
  })
})
