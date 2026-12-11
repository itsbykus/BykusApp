import { createLocalReq, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import { themeAllowed } from '@/collections/SiteSettings'
import { formSubmitEndpoint } from '@/forms'
import type { Tenant, User } from '@/payload-types'
import { renderEndpoint } from '@/render'

// Faz 4: müşteri paneli (site ayarları, menüler, tema).
let payload: Payload
let tenantE: Tenant
let tenantF: Tenant
let ownerE: User
let editorE: User
let ownerF: User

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

const render = async (host: string, path = '/') => {
  const req = await createLocalReq({}, payload)
  Object.assign(req, {
    url: `http://platform.test/api/render?${new URLSearchParams({ host, path })}`,
  })
  const res = await renderEndpoint.handler(req)
  return { status: res.status, body: await res.json() }
}

const submit = async (body: unknown) => {
  const req = await createLocalReq({}, payload)
  Object.assign(req, { json: async () => body })
  const res = await formSubmitEndpoint.handler(req)
  return { status: res.status, body: await res.json() }
}

const messagesOf = (tenant: Tenant) =>
  payload.find({ collection: 'form-submissions', where: { tenant: { equals: tenant.id } } })

beforeAll(async () => {
  process.env.DATABASE_URL = inject('databaseUrl')
  process.env.PAYLOAD_SECRET = 'test-secret-only-for-tests'
  const { getPayload } = await import('payload')
  payload = await getPayload({ config: (await import('@/payload.config')).default })

  const plan = await payload.create({
    collection: 'plans',
    data: { name: 'Panel', slug: 'panel', themes: ['base'] },
  })
  tenantE = await payload.create({
    collection: 'tenants',
    data: { name: 'E Firma', slug: 'e-firma', status: 'active', plan: plan.id },
  })
  tenantF = await payload.create({
    collection: 'tenants',
    data: { name: 'F Firma', slug: 'f-firma', status: 'active', plan: plan.id },
  })
  ownerE = await user('owner-e@example.test', tenantE, 'owner')
  editorE = await user('editor-e@example.test', tenantE, 'editor')
  ownerF = await user('owner-f@example.test', tenantF, 'owner')
  await payload.create({
    collection: 'domains',
    data: { hostname: 'e.example.test', tenant: tenantE.id },
  })
  await payload.create({
    collection: 'pages',
    data: { tenant: tenantE.id, title: 'Ana', path: '/', _status: 'published' },
  })
})

afterAll(async () => {
  await payload?.destroy()
})

describe('site ayarları', () => {
  it('owner ayarları ve menüleri kaydeder; renderer site bilgisiyle döner', async () => {
    await payload.create({
      collection: 'site-settings',
      data: {
        tenant: tenantE.id,
        theme: 'base',
        description: 'E açıklama',
        headerMenu: [
          { label: 'Ana sayfa', url: '/' },
          { label: 'Hizmetler', url: '/hizmetler' },
        ],
        footerMenu: [{ label: 'KVKK', url: '/kvkk' }],
      },
      user: as(ownerE),
      overrideAccess: false,
    })
    const res = await render('e.example.test')
    expect(res.status).toBe(200)
    expect(res.body.site).toEqual({
      name: 'E Firma',
      theme: 'base',
      description: 'E açıklama',
      logo: null,
      menus: {
        header: [
          { label: 'Ana sayfa', url: '/' },
          { label: 'Hizmetler', url: '/hizmetler' },
        ],
        footer: [{ label: 'KVKK', url: '/kvkk' }],
      },
    })
  })

  it('site başına tek ayar kaydı', async () => {
    await expect(
      payload.create({ collection: 'site-settings', data: { tenant: tenantE.id } }),
    ).rejects.toThrow()
  })

  it('menüde güvensiz adres reddedilir', async () => {
    const [settings] = (
      await payload.find({ collection: 'site-settings', where: { tenant: { equals: tenantE.id } } })
    ).docs
    await expect(
      payload.update({
        collection: 'site-settings',
        id: settings.id,
        data: { headerMenu: [{ label: 'x', url: 'javascript:alert(1)' }] },
      }),
    ).rejects.toThrow(/Adres/)
  })

  it('başka sitenin ayarları okunamaz ve değiştirilemez', async () => {
    const res = await payload.find({
      collection: 'site-settings',
      user: as(ownerF),
      overrideAccess: false,
    })
    expect(res.docs).toEqual([])
    const [settings] = (
      await payload.find({ collection: 'site-settings', where: { tenant: { equals: tenantE.id } } })
    ).docs
    await expect(
      payload.update({
        collection: 'site-settings',
        id: settings.id,
        data: { description: 'ele geçirildi' },
        user: as(ownerF),
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })

  it('editör menüyü değiştirir ama temayı değiştiremez', async () => {
    const [settings] = (
      await payload.find({ collection: 'site-settings', where: { tenant: { equals: tenantE.id } } })
    ).docs
    // Alan erişimi reddedilen değer sessizce yok sayılır; kayıtlı tema korunur.
    await payload.update({
      collection: 'site-settings',
      id: settings.id,
      data: { theme: 'yok-boyle', footerMenu: [{ label: 'İletişim', url: '/iletisim' }] },
      user: as(editorE),
      overrideAccess: false,
    })
    const fresh = await payload.findByID({ collection: 'site-settings', id: settings.id })
    expect(fresh.theme).toBe('base')
    expect(fresh.footerMenu?.map((l) => l.label)).toEqual(['İletişim'])
  })

  it('iki sitede rolü olan kullanıcı: yetki istekteki siteden alınamaz, kayıt taşınamaz', async () => {
    // E'de editör, F'de sahip.
    const both = await payload.create({
      collection: 'users',
      data: {
        email: 'both@example.test',
        password: 'Test-12345!',
        roles: ['user'],
        tenants: [
          { tenant: tenantE.id, roles: ['editor'] },
          { tenant: tenantF.id, roles: ['owner'] },
        ],
      },
    })
    const [settings] = (
      await payload.find({ collection: 'site-settings', where: { tenant: { equals: tenantE.id } } })
    ).docs
    await payload
      .update({
        collection: 'site-settings',
        id: settings.id,
        data: { tenant: tenantF.id, theme: 'yok-boyle' },
        user: as(both),
        overrideAccess: false,
      })
      .catch(() => null)
    const fresh = await payload.findByID({ collection: 'site-settings', id: settings.id, depth: 0 })
    expect(fresh.tenant).toBe(tenantE.id)
    expect(fresh.theme).toBe('base')
  })

  it('kayıtlı olmayan tema reddedilir', async () => {
    const [settings] = (
      await payload.find({ collection: 'site-settings', where: { tenant: { equals: tenantE.id } } })
    ).docs
    await expect(
      payload.update({
        collection: 'site-settings',
        id: settings.id,
        data: { theme: 'yok-boyle' },
        user: as(ownerE),
        overrideAccess: false,
      }),
    ).rejects.toThrow(/Tema/)
  })

  it('tema paketin izin listesine bağlı; temel tema her zaman serbest', () => {
    expect(themeAllowed({ themes: ['modern'] }, 'modern')).toBe(true)
    expect(themeAllowed({ themes: ['modern'] }, 'klasik')).toBe(false)
    expect(themeAllowed(null, 'base')).toBe(true)
    expect(themeAllowed(null, 'modern')).toBe(false)
  })
})

describe('formlar', () => {
  const valid = {
    host: 'E.example.test',
    path: '/iletisim',
    name: 'Ayşe',
    email: 'ayse@example.test',
    message: 'Merhaba',
    website: '',
  }

  it('ziyaretçi mesajı alan adının sitesine kaydedilir', async () => {
    expect((await submit(valid)).status).toBe(201)
    const res = await messagesOf(tenantE)
    expect(res.docs[0]).toMatchObject({
      name: 'Ayşe',
      email: 'ayse@example.test',
      message: 'Merhaba',
      path: '/iletisim',
      status: 'new',
    })
  })

  it('bal küpü dolu: başarı döner, kaydedilmez', async () => {
    const before = (await messagesOf(tenantE)).totalDocs
    expect((await submit({ ...valid, website: 'http://spam.test' })).status).toBe(201)
    expect((await messagesOf(tenantE)).totalDocs).toBe(before)
  })

  it('hatalı alanlar, bilinmeyen site ve bozuk gövde', async () => {
    const bad = await submit({ ...valid, email: 'eposta-degil', message: '' })
    expect(bad.status).toBe(400)
    expect(bad.body.fields).toEqual(expect.arrayContaining(['email', 'message']))
    expect((await submit({ ...valid, message: 'x'.repeat(5001) })).status).toBe(400)
    expect((await submit({ ...valid, host: 'yok.example.test' })).status).toBe(404)
    expect((await submit(null)).status).toBe(400)
  })

  it('mesajlar site ekibine görünür, başka siteye görünmez; içerik değiştirilemez', async () => {
    const own = await payload.find({
      collection: 'form-submissions',
      user: as(editorE),
      overrideAccess: false,
    })
    expect(own.totalDocs).toBeGreaterThan(0)
    const other = await payload.find({
      collection: 'form-submissions',
      user: as(ownerF),
      overrideAccess: false,
    })
    expect(other.docs).toEqual([])

    const msg = own.docs[0]
    await payload.update({
      collection: 'form-submissions',
      id: msg.id,
      data: { status: 'read', message: 'değiştirildi' },
      user: as(editorE),
      overrideAccess: false,
    })
    const fresh = await payload.findByID({ collection: 'form-submissions', id: msg.id })
    expect(fresh.status).toBe('read')
    expect(fresh.message).toBe('Merhaba')
  })

  it('panelden mesaj oluşturulamaz', async () => {
    await expect(
      payload.create({
        collection: 'form-submissions',
        data: {
          tenant: tenantE.id,
          name: 'x',
          email: 'x@example.test',
          message: 'x',
          status: 'new',
        },
        user: as(ownerE),
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })
})
