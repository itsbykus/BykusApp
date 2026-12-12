import { createLocalReq, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import { customerSummaries, onboardEndpoint } from '@/customers'
import type { Plan, User } from '@/payload-types'

// Faz 8: süper yönetici ekranları.
let payload: Payload
let superadmin: User
let plan: Plan

const as = (user: User) => ({ ...user, collection: 'users' as const })

const onboard = async (user: User, body: unknown) => {
  const req = await createLocalReq({ user: as(user) }, payload)
  Object.assign(req, { json: async () => body })
  const res = await onboardEndpoint.handler(req)
  return { status: res.status, body: await res.json() }
}

const countWhere = async (
  collection: 'tenants' | 'domains' | 'users',
  field: string,
  value: string,
) => (await payload.count({ collection, where: { [field]: { equals: value } } })).totalDocs

beforeAll(async () => {
  process.env.DATABASE_URL = inject('databaseUrl')
  process.env.PAYLOAD_SECRET = 'test-secret-only-for-tests'
  const { getPayload } = await import('payload')
  payload = await getPayload({ config: (await import('@/payload.config')).default })
  superadmin = await payload.create({
    collection: 'users',
    data: { email: 'sa-8@example.test', password: 'Test-12345!', roles: ['superadmin'] },
  })
  plan = await payload.create({
    collection: 'plans',
    data: { name: 'Başlangıç', slug: 'baslangic-8', themes: ['base'], limits: { maxPages: 5 } },
  })
})

afterAll(async () => {
  await payload?.destroy()
})

describe('yeni müşteri', () => {
  it('site, alan adı ve sahip hesabı tek adımda; sahip panele girebilir', async () => {
    const res = await onboard(superadmin, {
      name: 'Kuaför Ayşe',
      slug: 'kuafor-ayse',
      plan: plan.id,
      hostname: 'Kuafor-Ayse.example.test',
      ownerEmail: 'ayse-8@example.test',
      ownerName: 'Ayşe',
    })
    expect(res.status).toBe(201)
    expect(res.body.password).toMatch(/^[\w-]{16}$/)
    expect(await countWhere('domains', 'hostname', 'kuafor-ayse.example.test')).toBe(1)
    const login = await payload.login({
      collection: 'users',
      data: { email: 'ayse-8@example.test', password: res.body.password },
    })
    expect(login.user?.tenants?.[0]?.roles).toEqual(['owner'])
  })

  it('var olan hesap siteye sahip olarak eklenir, şifresi değişmez', async () => {
    const res = await onboard(superadmin, {
      name: 'Ayşe İkinci',
      slug: 'ayse-ikinci',
      ownerEmail: 'ayse-8@example.test',
    })
    expect(res.status).toBe(201)
    expect(res.body.password).toBeUndefined()
    const user = (
      await payload.find({
        collection: 'users',
        where: { email: { equals: 'ayse-8@example.test' } },
      })
    ).docs[0]
    expect(user?.tenants).toHaveLength(2)
  })

  it('hata olursa hiçbir şey kalmaz (transaction)', async () => {
    // Kısa ad alınmış: site oluşturulamaz; alan adı ve hesap da yazılmamalı.
    const res = await onboard(superadmin, {
      name: 'Kopya',
      slug: 'kuafor-ayse',
      hostname: 'kopya.example.test',
      ownerEmail: 'kopya-8@example.test',
    })
    expect(res.status).toBe(400)
    expect(await countWhere('domains', 'hostname', 'kopya.example.test')).toBe(0)
    expect(await countWhere('users', 'email', 'kopya-8@example.test')).toBe(0)
    // Geçersiz alan adı: site de geri alınır.
    const bad = await onboard(superadmin, {
      name: 'Bozuk',
      slug: 'bozuk-alan',
      hostname: 'bozuk alan',
      ownerEmail: 'bozuk-8@example.test',
    })
    expect(bad.status).toBe(400)
    expect(await countWhere('tenants', 'slug', 'bozuk-alan')).toBe(0)
  })

  it('süper yönetici olmayan kullanamaz', async () => {
    const owner = (
      await payload.find({
        collection: 'users',
        where: { email: { equals: 'ayse-8@example.test' } },
      })
    ).docs[0] as User
    const res = await onboard(owner, { name: 'X', slug: 'x-8', ownerEmail: 'x-8@example.test' })
    expect(res.status).toBe(403)
    expect(await countWhere('tenants', 'slug', 'x-8')).toBe(0)
  })
})

describe('müşteri özeti', () => {
  it('paket, sayfa sayısı, alan adı ve sahipler', async () => {
    const tenant = (
      await payload.find({ collection: 'tenants', where: { slug: { equals: 'kuafor-ayse' } } })
    ).docs[0]
    await payload.create({
      collection: 'pages',
      data: { tenant: tenant?.id, title: 'Ana', path: '/', _status: 'published' },
    })
    const req = await createLocalReq({ user: as(superadmin) }, payload)
    const row = (await customerSummaries(req)).find((c) => c.slug === 'kuafor-ayse')
    expect(row).toMatchObject({
      status: 'active',
      plan: { name: 'Başlangıç', maxPages: 5 },
      pages: 1,
      domains: ['kuafor-ayse.example.test'],
      owners: ['ayse-8@example.test'],
    })
  })
})
