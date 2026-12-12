import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Page, Tenant, User } from '@bykus/platform/payload-types'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { createLocalReq, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'

let payload: Payload
let server: Server
let url: string
let tenantM: Tenant
let tenantN: Tenant
let ownerM: User
let editorM: User
let pageN: Page

const as = (user: User) => ({ ...user, collection: 'users' as const })

const user = (email: string, tenant: Tenant, role: 'owner' | 'editor') =>
  payload.create({
    collection: 'users',
    data: {
      email,
      password: 'Test-12345!',
      roles: ['user'],
      tenants: [{ tenant: tenant.id, roles: [role] }],
    },
  })

/** Paneldeki akış: anahtarı kullanıcı oluşturur, sonra "Yeni anahtar üret" ile düz anahtarı alır. */
const issueKey = async (owner: User, tenant: Tenant, scopes: string[], extra: object = {}) => {
  const doc = await payload.create({
    collection: 'api-keys',
    data: { name: 'test', tenant: tenant.id, scopes: scopes as never, ...extra },
    user: as(owner),
    overrideAccess: false,
  })
  const res = await generate(owner, doc.id)
  expect(res.status).toBe(200)
  return { id: doc.id, key: (await res.json()).key as string }
}

const generate = async (actor: User, id: number) => {
  const { generateEndpoint } = await import('@bykus/platform/collections/ApiKeys')
  const req = await createLocalReq({ user: as(actor) }, payload)
  Object.assign(req, { routeParams: { id: String(id) } })
  return generateEndpoint.handler(req)
}

const connect = async (key: string) => {
  const client = new Client({ name: 'test', version: '1.0.0' })
  await client.connect(
    new StreamableHTTPClientTransport(new URL(url), {
      requestInit: { headers: { Authorization: `Bearer ${key}` } },
    }),
  )
  return client
}

type ToolResult = { isError?: boolean; content: { type: string; text: string }[] }
const call = async (client: Client, name: string, args: Record<string, unknown> = {}) => {
  const res = (await client.callTool({ name, arguments: args })) as ToolResult
  const text = res.content[0]?.text ?? ''
  return { error: res.isError ? text : null, data: res.isError ? null : JSON.parse(text) }
}

beforeAll(async () => {
  process.env.DATABASE_URL = inject('databaseUrl')
  process.env.PAYLOAD_SECRET = 'test-secret-only-for-tests'
  const { getPayload } = await import('payload')
  payload = await getPayload({ config: (await import('@bykus/platform/payload.config')).default })
  const { createHttpServer } = await import('../src/http')
  server = await createHttpServer(payload)
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`

  const plan = await payload.create({
    collection: 'plans',
    data: { name: 'MCP', slug: 'mcp', themes: ['base'], limits: { maxPages: 3 } },
  })
  tenantM = await payload.create({
    collection: 'tenants',
    data: { name: 'M Firma', slug: 'm-firma', status: 'active', plan: plan.id },
  })
  tenantN = await payload.create({
    collection: 'tenants',
    data: { name: 'N Firma', slug: 'n-firma', status: 'active', plan: plan.id },
  })
  ownerM = await user('owner-m@example.test', tenantM, 'owner')
  editorM = await user('editor-m@example.test', tenantM, 'editor')
  await user('owner-n@example.test', tenantN, 'owner')
  await payload.create({
    collection: 'domains',
    data: { hostname: 'm.example.test', tenant: tenantM.id },
  })
  pageN = await payload.create({
    collection: 'pages',
    data: { tenant: tenantN.id, title: 'N gizli', path: '/', _status: 'published' },
  })
})

afterAll(async () => {
  await new Promise((r) => server?.close(r))
  await payload?.destroy()
})

const ALL = ['content:read', 'content:write', 'content:publish', 'settings:write', 'media:write']

describe('kimlik doğrulama', () => {
  it('anahtarsız ya da geçersiz anahtarla 401', async () => {
    const post = (auth?: string) =>
      fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          ...(auth && { Authorization: auth }),
        },
        body: '{}',
      })
    expect((await post()).status).toBe(401)
    expect((await post('Bearer bk_yanlis')).status).toBe(401)
    expect((await post()).headers.get('www-authenticate')).toBe('Bearer')
  })

  it('IP başına hız sınırı (anahtar denemeleri dahil)', async () => {
    const post = () =>
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.9.9.9' },
        body: '{}',
      })
    for (let i = 0; i < 300; i++) await post()
    const res = await post()
    expect(res.status).toBe(429)
    expect(res.headers.get('retry-after')).toBe('60')
  })

  it('anahtar yalnızca özetiyle saklanır ve API yanıtında görünmez', async () => {
    const { id, key } = await issueKey(ownerM, tenantM, ['content:read'])
    const doc = await payload.findByID({
      collection: 'api-keys',
      id,
      user: as(ownerM),
      overrideAccess: false,
    })
    expect(JSON.stringify(doc)).not.toContain(key)
    expect(doc).not.toHaveProperty('keyHash')
    expect(doc.keyPrefix).toBe(`${key.slice(0, 10)}…`)
    expect(doc.user).toMatchObject({ id: ownerM.id })
  })

  it('başkasının anahtarı üretilemez (editör, sahibin anahtarını alamaz)', async () => {
    const { id } = await issueKey(ownerM, tenantM, ['content:read'])
    const res = await generate(editorM, id)
    expect(res.status).toBe(403)
  })

  it('yeniden üretilen, süresi dolan ve kullanıcısı siteden çıkarılan anahtar geçersiz', async () => {
    const { id, key } = await issueKey(ownerM, tenantM, ['content:read'])
    await generate(ownerM, id)
    await expect(connect(key)).rejects.toThrow()

    const expired = await issueKey(ownerM, tenantM, ['content:read'], {
      expiresAt: new Date(Date.now() - 1000).toISOString(),
    })
    await expect(connect(expired.key)).rejects.toThrow()

    const temp = await user('gecici@example.test', tenantM, 'editor')
    const tempKey = await issueKey(temp, tenantM, ['content:read'])
    await payload.update({
      collection: 'users',
      id: temp.id,
      data: { tenants: [{ tenant: tenantN.id, roles: ['editor'] }] },
    })
    await expect(connect(tempKey.key)).rejects.toThrow()
  })
})

describe('araçlar', () => {
  it('kapsamlar araç listesini belirler', async () => {
    const read = await connect((await issueKey(ownerM, tenantM, ['content:read'])).key)
    const names = (await read.listTools()).tools.map((t) => t.name)
    expect(names).toEqual(
      expect.arrayContaining([
        'site_info',
        'list_pages',
        'get_page',
        'list_blocks',
        'list_themes',
        'seo_audit',
      ]),
    )
    expect(names).not.toContain('create_page')
    expect(names).not.toContain('publish_page')
    await expect(
      read.callTool({ name: 'create_page', arguments: { title: 'x', path: '/x' } }),
    ).resolves.toMatchObject({ isError: true })
    await read.close()
  })

  it('site bilgisi, bloklar ve temalar paketle sınırlı', async () => {
    const c = await connect((await issueKey(ownerM, tenantM, ['content:read'])).key)
    const info = (await call(c, 'site_info')).data
    expect(info).toMatchObject({
      name: 'M Firma',
      domains: [{ hostname: 'm.example.test' }],
      plan: { name: 'MCP' },
    })
    const blocks = (await call(c, 'list_blocks')).data as {
      blockType: string
      fields: { name: string; type: string }[]
    }[]
    expect(blocks.map((b) => b.blockType)).toEqual(
      expect.arrayContaining(['hero', 'text', 'contact']),
    )
    expect(blocks.find((b) => b.blockType === 'text')?.fields[0]).toMatchObject({
      name: 'content',
      type: 'markdown',
    })
    expect((await call(c, 'list_themes')).data).toEqual({
      current: 'base',
      available: [expect.objectContaining({ id: 'base' })],
    })
    await c.close()
  })

  it('sayfa taslak oluşur, Markdown rich text olur, yayınlanınca ziyaretçiye açılır', async () => {
    const c = await connect((await issueKey(ownerM, tenantM, ALL)).key)
    const created = (
      await call(c, 'create_page', {
        title: 'Hakkımızda',
        path: '/hakkimizda',
        layout: [
          { blockType: 'hero', heading: 'Biz kimiz' },
          { blockType: 'text', content: 'Merhaba **dünya**' },
        ],
      })
    ).data
    expect(created.status).toBe('draft')
    expect(created.layout[1].content).toContain('**dünya**')

    const published = () =>
      payload.find({
        collection: 'pages',
        where: { and: [{ path: { equals: '/hakkimizda' } }, { _status: { equals: 'published' } }] },
      })
    expect((await published()).totalDocs).toBe(0)

    const added = (
      await call(c, 'add_block', {
        pageId: created.id,
        block: {
          blockType: 'cta',
          heading: 'Arayın',
          action: { label: 'Ara', url: 'tel:+900000' },
        },
      })
    ).data
    expect(added.layout.map((b: { blockType: string }) => b.blockType)).toEqual([
      'hero',
      'text',
      'cta',
    ])
    const heroId = added.layout[0].id
    const updated = (
      await call(c, 'update_block', {
        pageId: created.id,
        blockId: heroId,
        fields: { heading: 'Biz buyuz' },
      })
    ).data
    expect(updated.layout[0].heading).toBe('Biz buyuz')
    const removed = (await call(c, 'remove_block', { pageId: created.id, blockId: heroId })).data
    expect(removed.layout).toHaveLength(2)

    const seo = (
      await call(c, 'update_page', {
        id: created.id,
        seo: { description: 'Biz kimiz, ne yapıyoruz.', type: 'article' },
      })
    ).data.seo
    expect(seo).toMatchObject({ description: 'Biz kimiz, ne yapıyoruz.', type: 'article' })
    const audit = (await call(c, 'seo_audit', { id: created.id })).data as { message: string }[]
    expect(audit.some((i) => /Açıklama kısa/.test(i.message))).toBe(true)

    expect((await call(c, 'publish_page', { id: created.id })).data.status).toBe('published')
    const live = (await published()).docs[0]
    expect(live.layout?.map((b) => b.blockType)).toEqual(['text', 'cta'])

    // Yayındaki sayfada düzenleme yine taslak: ziyaretçi eski hâli görür.
    await call(c, 'update_page', { id: created.id, title: 'Yeni başlık' })
    expect((await published()).docs[0].title).toBe('Hakkımızda')
    expect((await call(c, 'get_page', { path: '/hakkimizda' })).data.title).toBe('Yeni başlık')
    await c.close()
  })

  it('geçersiz blok, güvensiz bağlantı ve sayfa sınırı anlaşılır hata döner', async () => {
    const c = await connect((await issueKey(ownerM, tenantM, ALL)).key)
    const bad = await call(c, 'create_page', {
      title: 'X',
      path: '/x',
      layout: [
        { blockType: 'cta', heading: 'x', action: { label: 'x', url: 'javascript:alert(1)' } },
      ],
    })
    expect(bad.error).toMatch(/Doğrulama hatası/)
    expect(
      (
        await call(c, 'create_page', {
          title: 'X',
          path: '/x',
          layout: [{ blockType: 'yok-boyle' }],
        })
      ).error,
    ).toBeTruthy()
    await call(c, 'create_page', { title: 'İki', path: '/iki' })
    await call(c, 'create_page', { title: 'Üç', path: '/uc' })
    expect((await call(c, 'create_page', { title: 'Dört', path: '/dort' })).error).toMatch(
      /sayfa sınırına/,
    )
    await c.close()
  })

  it('başka sitenin sayfası okunamaz, değiştirilemez, yayınlanamaz', async () => {
    const c = await connect((await issueKey(ownerM, tenantM, ALL)).key)
    expect((await call(c, 'get_page', { id: pageN.id })).error).toMatch(/bulunamadı/)
    expect((await call(c, 'update_page', { id: pageN.id, title: 'ele geçti' })).error).toMatch(
      /bulunamadı/,
    )
    expect((await call(c, 'delete_page', { id: pageN.id })).error).toMatch(/bulunamadı/)
    const pages = (await call(c, 'list_pages')).data as { id: number }[]
    expect(pages.map((p) => p.id)).not.toContain(pageN.id)
    const fresh = await payload.findByID({ collection: 'pages', id: pageN.id })
    expect(fresh.title).toBe('N gizli')
    await c.close()
  })

  it('editör anahtarı menüyü değiştirir, temayı değiştiremez', async () => {
    const c = await connect(
      (await issueKey(editorM, tenantM, ['content:read', 'settings:write'])).key,
    )
    const res = (
      await call(c, 'update_settings', { theme: 'yok-boyle', description: 'Editör açıklaması' })
    ).data
    expect(res).toMatchObject({ theme: 'base', description: 'Editör açıklaması' })
    const menus = (await call(c, 'update_menus', { header: [{ label: 'Ana', url: '/' }] })).data
    expect(menus.headerMenu).toEqual([{ label: 'Ana', url: '/' }])
    expect(
      (await call(c, 'update_menus', { header: [{ label: 'x', url: 'javascript:x' }] })).error,
    ).toBeTruthy()
    await c.close()
  })

  it('medya yükler ve listeler', async () => {
    const c = await connect((await issueKey(ownerM, tenantM, ['content:read', 'media:write'])).key)
    const png =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='
    const up = (
      await call(c, 'upload_media', {
        filename: 'logo.png',
        mimeType: 'image/png',
        dataBase64: png,
        alt: 'Logo',
      })
    ).data
    expect(up.id).toBeTypeOf('number')
    const list = (await call(c, 'list_media')).data as { id: number; alt: string }[]
    expect(list[0]).toMatchObject({ id: up.id, alt: 'Logo' })
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64')
    expect(
      (
        await call(c, 'upload_media', {
          filename: 'x.svg',
          mimeType: 'image/svg+xml',
          dataBase64: svg,
          alt: 'x',
        })
      ).error,
    ).toBeTruthy()
    await c.close()
  })

  it('son kullanım zamanı yazılır', async () => {
    const { id, key } = await issueKey(ownerM, tenantM, ['content:read'])
    const c = await connect(key)
    await call(c, 'site_info')
    const doc = await payload.findByID({ collection: 'api-keys', id })
    expect(doc.lastUsedAt).toBeTruthy()
    await c.close()
  })
})

describe('platform anahtarı (süper yönetici)', () => {
  const issuePlatformKey = async (actor: User, scopes: string[]) => {
    const { platformKeyGenerateEndpoint } = await import('@bykus/platform/collections/PlatformKeys')
    const doc = await payload.create({
      collection: 'platform-keys',
      data: { name: 'platform', scopes: scopes as never },
      user: as(actor),
      overrideAccess: false,
    })
    const req = await createLocalReq({ user: as(actor) }, payload)
    Object.assign(req, { routeParams: { id: String(doc.id) } })
    const res = await platformKeyGenerateEndpoint.handler(req)
    return { id: doc.id, key: (await res.json()).key as string }
  }

  let admin: User
  beforeAll(async () => {
    admin = await payload.create({
      collection: 'users',
      data: { email: 'sa-mcp@example.test', password: 'Test-12345!', roles: ['superadmin'] },
    })
  })

  it('yalnızca süper yönetici oluşturur; anahtar bka_ önekli', async () => {
    await expect(
      payload.create({
        collection: 'platform-keys',
        data: { name: 'x', scopes: ['platform:read'] },
        user: as(ownerM),
        overrideAccess: false,
      }),
    ).rejects.toThrow()
    const { key } = await issuePlatformKey(admin, ['platform:read'])
    expect(key).toMatch(/^bka_/)
  })

  it('okuma kapsamı siteleri listeler; site araçları ve yazma araçları yok', async () => {
    const { key } = await issuePlatformKey(admin, ['platform:read'])
    const c = await connect(key)
    const tools = (await c.listTools()).tools.map((t) => t.name).sort()
    expect(tools).toEqual(['list_plans', 'list_sites'])
    const sites = (await call(c, 'list_sites')).data as { slug: string; owners: string[] }[]
    expect(sites.find((s) => s.slug === 'm-firma')?.owners).toContain('owner-m@example.test')
    await c.close()
  })

  it('yazma kapsamı site açar, askıya alır; askıdaki sitenin anahtarı çalışmaz', async () => {
    const { key } = await issuePlatformKey(admin, ['platform:read', 'platform:write'])
    const c = await connect(key)
    const created = await call(c, 'create_site', {
      name: 'MCP Kafe',
      slug: 'mcp-kafe',
      ownerEmail: 'kafe-mcp@example.test',
    })
    expect(created.error).toBeNull()
    expect(created.data.password).toBeTruthy()
    const siteKey = await issueKey(ownerM, tenantM, ['content:read'])
    expect(
      (await call(c, 'set_site_status', { slug: 'm-firma', status: 'suspended' })).data,
    ).toEqual({
      slug: 'm-firma',
      status: 'suspended',
    })
    await expect(connect(siteKey.key)).rejects.toThrow()
    await call(c, 'set_site_status', { slug: 'm-firma', status: 'active' })
    expect((await call(c, 'set_site_status', { slug: 'yok', status: 'active' })).error).toMatch(
      /bulunamadı/,
    )
    const log = await payload.find({
      collection: 'audit-logs',
      where: { targetCollection: { equals: 'tenants' }, user: { equals: admin.id } },
    })
    expect(log.totalDocs).toBeGreaterThanOrEqual(3)
    await c.close()
  })

  it('sahibi süper yönetici olmaktan çıkınca anahtar geçersiz', async () => {
    const other = await payload.create({
      collection: 'users',
      data: { email: 'sa2-mcp@example.test', password: 'Test-12345!', roles: ['superadmin'] },
    })
    const { key } = await issuePlatformKey(other, ['platform:read'])
    await payload.update({ collection: 'users', id: other.id, data: { roles: ['user'] } })
    await expect(connect(key)).rejects.toThrow()
  })
})
