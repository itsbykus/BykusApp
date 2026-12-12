import { spawn } from 'node:child_process'
import { createReadStream, createWriteStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'

// Veritabanı yedeği: pg_dump (custom biçim, sıkıştırılmış) → R2 (S3 uyumlu, özel bucket).
// Betikler: scripts/backup.ts, scripts/restore.ts. pg_dump/pg_restore sunucunun ana sürümüyle
// (PostgreSQL 18) aynı olmalı: PG_BIN klasörü ya da PATH.

export const BACKUP_PREFIX = 'postgres/'

/** `postgres/bykus-20261212T103000Z.dump`: ada göre sıralama tarihe göre sıralamadır. */
export const backupKey = (now = new Date()) =>
  `${BACKUP_PREFIX}bykus-${now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d+Z$/, 'Z')}.dump`

const dateOfKey = (key: string) => {
  const m = key.match(/bykus-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z\.dump$/)
  return m ? new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`) : null
}

/** Saklama süresini aşan yedekler; en yeni `keep` yedek her durumda kalır. */
export const expiredKeys = (keys: string[], retentionDays: number, now = new Date(), keep = 3) => {
  const dated = keys
    .map((key) => ({ key, date: dateOfKey(key) }))
    .filter((k): k is { key: string; date: Date } => k.date !== null)
    .sort((a, b) => b.date.getTime() - a.date.getTime())
  const limit = now.getTime() - retentionDays * 86_400_000
  return dated
    .slice(keep)
    .filter((k) => k.date.getTime() < limit)
    .map((k) => k.key)
}

export const latestKey = (keys: string[]) =>
  keys.filter((k) => dateOfKey(k)).sort((a, b) => (a < b ? 1 : -1))[0] ?? null

const bin = (name: string) => (process.env.PG_BIN ? path.join(process.env.PG_BIN, name) : name)

/** PG aracını çalıştırır; bağlantı adresi argüman yerine ortamdan (süreç listesinde şifre görünmesin). */
export const runPg = (tool: string, args: string[], databaseUrl: string) =>
  new Promise<string>((resolve, reject) => {
    const url = new URL(databaseUrl)
    const child = spawn(bin(tool), args, {
      env: {
        ...process.env,
        PGHOST: url.hostname,
        PGPORT: url.port || '5432',
        PGUSER: decodeURIComponent(url.username),
        PGPASSWORD: decodeURIComponent(url.password),
        PGDATABASE: url.pathname.slice(1),
        PGSSLMODE: url.searchParams.get('sslmode') ?? process.env.PGSSLMODE ?? 'prefer',
      },
    })
    let out = ''
    let err = ''
    child.stdout.on('data', (d) => {
      out += d
    })
    child.stderr.on('data', (d) => {
      err += d
    })
    child.on('error', reject)
    child.on('close', (code) =>
      code === 0 ? resolve(out) : reject(new Error(`${tool} çıkış ${code}: ${err.trim()}`)),
    )
  })

export const dumpDatabase = (databaseUrl: string, file: string) =>
  runPg('pg_dump', ['--format=custom', '--no-owner', '--no-acl', `--file=${file}`], databaseUrl)

/** Hedefteki nesneleri silip yeniden kurar. Tek transaction: yarıda kalırsa hedef değişmez. */
export const restoreDatabase = (databaseUrl: string, file: string) =>
  runPg(
    'pg_restore',
    [
      '--clean',
      '--if-exists',
      '--no-owner',
      '--no-acl',
      '--single-transaction',
      // pg_restore hedefi PGDATABASE'ten almaz; yalnızca ad (şifre ortamda).
      `--dbname=${decodeURIComponent(new URL(databaseUrl).pathname.slice(1))}`,
      file,
    ],
    databaseUrl,
  )

export type BackupStore = { client: S3Client; bucket: string }

export const backupStore = (): BackupStore => {
  const bucket = process.env.BACKUP_BUCKET
  if (!bucket) throw new Error('BACKUP_BUCKET tanımlı değil (.env.example)')
  return {
    bucket,
    client: new S3Client({
      endpoint: process.env.S3_ENDPOINT,
      region: process.env.S3_REGION || 'auto',
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY_ID || '',
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '',
      },
    }),
  }
}

export const uploadBackup = async ({ client, bucket }: BackupStore, key: string, file: string) =>
  client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: createReadStream(file),
      ContentLength: (await stat(file)).size,
      ContentType: 'application/octet-stream',
    }),
  )

export const listBackups = async ({ client, bucket }: BackupStore) => {
  const keys: string[] = []
  let token: string | undefined
  do {
    const page = await client.send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: BACKUP_PREFIX, ContinuationToken: token }),
    )
    keys.push(...(page.Contents ?? []).flatMap((o) => (o.Key ? [o.Key] : [])))
    token = page.NextContinuationToken
  } while (token)
  return keys
}

export const deleteBackups = async ({ client, bucket }: BackupStore, keys: string[]) => {
  for (let i = 0; i < keys.length; i += 1000) {
    await client.send(
      new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: { Objects: keys.slice(i, i + 1000).map((Key) => ({ Key })) },
      }),
    )
  }
}

export const downloadBackup = async (
  { client, bucket }: BackupStore,
  key: string,
  file: string,
) => {
  const res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }))
  if (!res.Body) throw new Error(`Yedek boş: ${key}`)
  await pipeline(res.Body as NodeJS.ReadableStream, createWriteStream(file))
}
