// Uçtan uca bağlantı testi: geçici PostgreSQL + gerçek MCP süreci (node --import tsx) + MCP istemcisi.
// Kullanım: pnpm --filter @bykus/mcp smoke   (çalışan bir veritabanı gerekmez)
import { type ChildProcess, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { generateApiKey, hashApiKey } from '@bykus/platform/api-keys'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import EmbeddedPostgres from 'embedded-postgres'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const port = 3199
let child: ChildProcess | undefined
const databaseDir = await mkdtemp(path.join(tmpdir(), 'bykus-smoke-'))
const pg = new EmbeddedPostgres({
  databaseDir,
  port: 54_399,
  user: 'postgres',
  password: 'postgres',
  persistent: false,
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  postgresFlags: ['-c', 'io_method=sync'],
  onLog: () => {},
})
await pg.initialise()
await pg.start()
await pg.createDatabase('smoke')
const databaseUrl = 'postgres://postgres:postgres@127.0.0.1:54399/smoke'

try {
  process.env.DATABASE_URL = databaseUrl
  process.env.PAYLOAD_SECRET = randomBytes(32).toString('hex')
  const { getPayload } = await import('payload')
  const config = (await import('@bykus/platform/payload.config')).default
  const payload = await getPayload({ config })

  const tenant = await payload.create({
    collection: 'tenants',
    data: { name: 'Duman Testi', slug: 'duman', status: 'active' },
  })
  const owner = await payload.create({
    collection: 'users',
    data: {
      email: 'duman@example.test',
      password: randomBytes(12).toString('hex'),
      roles: ['user'],
      tenants: [{ tenant: tenant.id, roles: ['owner'] }],
    },
  })
  const doc = await payload.create({
    collection: 'api-keys',
    data: {
      name: 'duman',
      tenant: tenant.id,
      user: owner.id,
      scopes: ['content:read', 'content:write'],
    },
  })
  const key = generateApiKey()
  await payload.db.updateOne({
    collection: 'api-keys',
    id: doc.id,
    data: { keyHash: hashApiKey(key) },
  })
  await payload.destroy()

  child = spawn(process.execPath, ['--import', 'tsx', 'src/main.ts'], {
    cwd: root,
    env: { ...process.env, MCP_PORT: String(port) },
    stdio: ['ignore', 'inherit', 'inherit'],
  })
  const deadline = Date.now() + 120_000
  while (
    !(await fetch(`http://127.0.0.1:${port}/health`).then(
      (r) => r.ok,
      () => false,
    ))
  ) {
    if (Date.now() > deadline || child.exitCode !== null) throw new Error('MCP sunucusu açılmadı')
    await new Promise((r) => setTimeout(r, 500))
  }

  const client = new Client({ name: 'duman', version: '1.0.0' })
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${key}` } },
    }),
  )
  const tools = (await client.listTools()).tools.map((t) => t.name)
  const created = (await client.callTool({
    name: 'create_page',
    arguments: { title: 'Duman', path: '/', layout: [{ blockType: 'text', content: '# Merhaba' }] },
  })) as { isError?: boolean; content: { text: string }[] }
  await client.close()
  if (created.isError) throw new Error(created.content[0]?.text)
  console.log(`\nMCP duman testi BAŞARILI. Araçlar (${tools.length}): ${tools.join(', ')}`)
} finally {
  if (child && child.exitCode === null) {
    const exited = new Promise((r) => child?.once('exit', r))
    child.kill()
    await exited
  }
  // DB dururken açık kalan havuz bağlantıları "Connection terminated" yayar; kapanışta beklenen.
  process.on('uncaughtException', (err) => {
    if (!/Connection terminated/.test(String(err))) throw err
  })
  await pg.stop()
  await rm(databaseDir, { recursive: true, force: true }).catch((err: Error) =>
    console.warn(`Geçici DB temizlenemedi: ${err.message}`),
  )
}
process.exit(0)
