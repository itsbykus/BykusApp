import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import EmbeddedPostgres from 'embedded-postgres'
import type { TestProject } from 'vitest/node'

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string
  }
}

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const srv = createServer()
    srv.on('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address() as { port: number }
      srv.close(() => resolve(port))
    })
  })

// Her test koşusu için geçici, boş bir PostgreSQL açar ve sonunda siler.
export default async function setup(project: TestProject) {
  const databaseDir = await mkdtemp(path.join(tmpdir(), 'bykus-pg-'))
  const port = await freePort()
  const pg = new EmbeddedPostgres({
    databaseDir,
    port,
    user: 'postgres',
    password: 'postgres',
    persistent: false,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    // PG 18 io_worker süreçleri Windows'ta durdurulunca sahipsiz kalıyor (klasör kilitli: EBUSY).
    postgresFlags: ['-c', 'io_method=sync'],
    onLog: () => {},
  })
  await pg.initialise()
  await pg.start()
  await pg.createDatabase('test')
  project.provide('databaseUrl', `postgres://postgres:postgres@127.0.0.1:${port}/test`)

  return async () => {
    await pg.stop()
    await rm(databaseDir, { recursive: true, force: true })
  }
}
