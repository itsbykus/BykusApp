import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import type { Tenant, User } from '@/payload-types'

let payload: Payload
let tenantA: Tenant
let tenantB: Tenant
let superadmin: User
let ownerA: User

// Local API'de erişim kuralları, kullanıcı nesnesinde koleksiyon adı varsa doğru uygulanır.
const as = (user: User) => ({ ...user, collection: 'users' as const })

// 1x1 şeffaf PNG
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
)

beforeAll(async () => {
  process.env.DATABASE_URL = inject('databaseUrl')
  process.env.PAYLOAD_SECRET = 'test-secret-only-for-tests'
  const { getPayload } = await import('payload')
  const config = (await import('@/payload.config')).default
  payload = await getPayload({ config })

  const plan = await payload.create({
    collection: 'plans',
    data: { name: 'Başlangıç', slug: 'baslangic', themes: ['base'] },
  })
  tenantA = await payload.create({
    collection: 'tenants',
    data: { name: 'A Firma', slug: 'a-firma', status: 'active', plan: plan.id },
  })
  tenantB = await payload.create({
    collection: 'tenants',
    data: { name: 'B Firma', slug: 'b-firma', status: 'active', plan: plan.id },
  })
  superadmin = await payload.create({
    collection: 'users',
    data: { email: 'super@example.test', password: 'Test-12345!', roles: ['superadmin'] },
  })
  ownerA = await payload.create({
    collection: 'users',
    data: {
      email: 'a@example.test',
      password: 'Test-12345!',
      roles: ['user'],
      tenants: [{ tenant: tenantA.id, roles: ['owner'] }],
    },
  })
  await payload.create({
    collection: 'users',
    data: {
      email: 'b@example.test',
      password: 'Test-12345!',
      roles: ['user'],
      tenants: [{ tenant: tenantB.id, roles: ['owner'] }],
    },
  })
  await payload.create({
    collection: 'domains',
    data: { hostname: 'a.example.test', tenant: tenantA.id },
  })
  await payload.create({
    collection: 'domains',
    data: { hostname: 'b.example.test', tenant: tenantB.id },
  })
})

afterAll(async () => {
  await payload?.destroy()
})

describe('kiracı izolasyonu', () => {
  it('owner sadece kendi sitesini görür', async () => {
    const res = await payload.find({
      collection: 'tenants',
      user: as(ownerA),
      overrideAccess: false,
    })
    expect(res.docs.map((t) => t.slug)).toEqual(['a-firma'])
  })

  it('owner sadece kendi alan adlarını görür', async () => {
    const res = await payload.find({
      collection: 'domains',
      user: as(ownerA),
      overrideAccess: false,
    })
    expect(res.docs.map((d) => d.hostname)).toEqual(['a.example.test'])
  })

  it('owner başka sitenin kullanıcılarını görmez', async () => {
    const res = await payload.find({ collection: 'users', user: as(ownerA), overrideAccess: false })
    expect(res.docs.map((u) => u.email)).not.toContain('b@example.test')
    expect(res.docs.map((u) => u.email)).not.toContain('super@example.test')
  })

  it('owner başka siteye medya yükleyemez', async () => {
    await expect(
      payload.create({
        collection: 'media',
        data: { alt: 'x', tenant: tenantB.id },
        file: { data: PNG, mimetype: 'image/png', name: 'x.png', size: PNG.length },
        user: as(ownerA),
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })

  it('owner kendi sitesine medya yükleyebilir', async () => {
    const doc = await payload.create({
      collection: 'media',
      data: { alt: 'logo', tenant: tenantA.id },
      file: { data: PNG, mimetype: 'image/png', name: 'logo.png', size: PNG.length },
      user: as(ownerA),
      overrideAccess: false,
    })
    expect(doc.id).toBeDefined()
  })

  it('anonim istek medya kayıtlarını listeleyemez, dosya erişimi açık', async () => {
    const { Media } = await import('@/collections/Media')
    const read = Media.access?.read
    const anon = { req: { user: null } } as never
    await expect(payload.find({ collection: 'media', overrideAccess: false })).rejects.toThrow()
    expect(await read?.(anon)).toBe(false)
    expect(await read?.({ req: { user: null }, isReadingStaticFile: true } as never)).toBe(true)
  })

  it('SVG yüklenemez', async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    )
    await expect(
      payload.create({
        collection: 'media',
        data: { alt: 'svg', tenant: tenantA.id },
        file: { data: svg, mimetype: 'image/svg+xml', name: 'x.svg', size: svg.length },
      }),
    ).rejects.toThrow()
  })

  it('süper yönetici tüm siteleri görür', async () => {
    const res = await payload.find({
      collection: 'tenants',
      user: as(superadmin),
      overrideAccess: false,
      pagination: false,
    })
    // DB diğer test dosyalarıyla ortak: kendi sitelerimizin ikisi de görünmeli.
    const ids = res.docs.map((t) => t.id)
    expect(ids).toEqual(expect.arrayContaining([tenantA.id, tenantB.id]))
  })

  it('giriş yapmamış kullanıcı alan adlarını okuyamaz', async () => {
    await expect(payload.find({ collection: 'domains', overrideAccess: false })).rejects.toThrow()
  })
})

describe('yetki yükseltme', () => {
  it('kullanıcı kendine superadmin rolü veremez', async () => {
    await payload.update({
      collection: 'users',
      id: ownerA.id,
      data: { roles: ['superadmin'] },
      user: as(ownerA),
      overrideAccess: false,
    })
    const fresh = await payload.findByID({ collection: 'users', id: ownerA.id })
    expect(fresh.roles).toEqual(['user'])
  })

  it('kullanıcı kendini başka siteye ekleyemez', async () => {
    await payload.update({
      collection: 'users',
      id: ownerA.id,
      data: {
        tenants: [
          { tenant: tenantA.id, roles: ['owner'] },
          { tenant: tenantB.id, roles: ['owner'] },
        ],
      },
      user: as(ownerA),
      overrideAccess: false,
    })
    const fresh = await payload.findByID({ collection: 'users', id: ownerA.id, depth: 0 })
    expect(fresh.tenants?.map((t) => t.tenant)).toEqual([tenantA.id])
  })

  it('owner site oluşturamaz ve plan değiştiremez', async () => {
    await expect(
      payload.create({
        collection: 'tenants',
        data: { name: 'X', slug: 'x', status: 'active' },
        user: as(ownerA),
        overrideAccess: false,
      }),
    ).rejects.toThrow()
    await expect(
      payload.update({
        collection: 'tenants',
        id: tenantA.id,
        data: { status: 'active' },
        user: as(ownerA),
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })
})

describe('denetim kaydı', () => {
  it('değişiklikler kaydedilir', async () => {
    const res = await payload.find({
      collection: 'audit-logs',
      where: { targetCollection: { equals: 'domains' }, action: { equals: 'create' } },
      pagination: false,
    })
    const tenants = res.docs.map((l) => l.tenant)
    expect(tenants).toEqual(expect.arrayContaining([String(tenantA.id), String(tenantB.id)]))
  })

  it('owner denetim kaydını okuyamaz', async () => {
    await expect(
      payload.find({ collection: 'audit-logs', user: as(ownerA), overrideAccess: false }),
    ).rejects.toThrow()
  })

  it('denetim kaydı silinemez', async () => {
    const res = await payload.find({ collection: 'audit-logs', limit: 1 })
    await expect(
      payload.delete({
        collection: 'audit-logs',
        id: res.docs[0].id,
        user: as(superadmin),
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })
})

describe('registry doğrulaması', () => {
  it('pakette kayıtlı olmayan eklentiyi reddeder', async () => {
    await expect(
      payload.create({
        collection: 'plans',
        data: { name: 'X', slug: 'x', themes: ['base'], plugins: ['yok-boyle'] },
      }),
    ).rejects.toThrow(/İzinli eklentiler/)
  })
})
