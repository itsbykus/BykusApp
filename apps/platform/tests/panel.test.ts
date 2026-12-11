import { createLocalReq, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import { themeAllowed } from '@/collections/SiteSettings'
import { formSubmitEndpoint } from '@/forms'
import type { Tenant, User } from '@/payload-types'
import { blockAllowed, gateByPlan, planBlocks, storedBytes } from '@/plan'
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
    expect(res.body.site).toMatchObject({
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

describe('paket kısıtları', () => {
  let tenantG: Tenant
  let ownerG: User

  // 1x1 PNG (~70 bayt)
  const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    'base64',
  )
  const upload = (name: string) =>
    payload.create({
      collection: 'media',
      data: { alt: name, tenant: tenantG.id },
      file: { data: PNG, mimetype: 'image/png', name, size: PNG.length },
      user: as(ownerG),
      overrideAccess: false,
    })

  beforeAll(async () => {
    const plan = await payload.create({
      collection: 'plans',
      data: {
        name: 'Sınırlı',
        slug: 'sinirli',
        themes: ['base'],
        limits: { maxPages: 2, storageMB: 100 / (1024 * 1024) },
      },
    })
    // Registry'de eklenti yok: doğrulamayı atlayıp sahte eklentiyi doğrudan yaz.
    await payload.db.updateOne({ collection: 'plans', id: plan.id, data: { plugins: ['demo'] } })
    tenantG = await payload.create({
      collection: 'tenants',
      data: { name: 'G Firma', slug: 'g-firma', status: 'active', plan: plan.id },
    })
    ownerG = await user('owner-g@example.test', tenantG, 'owner')
  })

  it('sayfa sınırı aşılamaz', async () => {
    const page = (path: string) =>
      payload.create({
        collection: 'pages',
        data: { tenant: tenantG.id, title: path, path },
        user: as(ownerG),
        overrideAccess: false,
      })
    await page('/')
    await page('/iki')
    await expect(page('/uc')).rejects.toThrow(/sayfa sınırına/)
  })

  it('depolama sınırı aşılamaz; kopyalama ve meta alan yazımıyla da', async () => {
    const first = await upload('bir.png')
    await expect(upload('iki.png')).rejects.toThrow(/depolama sınırı/)
    await expect(
      payload.duplicate({
        collection: 'media',
        id: first.id,
        user: as(ownerG),
        overrideAccess: false,
      }),
    ).rejects.toThrow(/depolama sınırı/)
    const updated = await payload.update({
      collection: 'media',
      id: first.id,
      data: { alt: 'yeni', filesize: 0, filename: 'baska-site.png' },
      user: as(ownerG),
      overrideAccess: false,
    })
    expect(updated).toMatchObject({
      alt: 'yeni',
      filesize: first.filesize,
      filename: first.filename,
    })
  })

  it('kota türetilmiş görsel boyutlarını da sayar', async () => {
    expect(
      storedBytes({ filesize: 100, sizes: { sm: { filesize: 40 }, md: { filesize: null } } }),
    ).toBe(140)
    expect(storedBytes({ filesize: -5, sizes: { sm: { filesize: -1e9 } } })).toBe(0)
    // Gürültülü 800px görsel: WebP türevi (sm) üretilir. Sınır = orijinal + 1 bayt → türevle aşılır.
    const sharp = (await import('sharp')).default
    const noise = Buffer.from(
      Array.from({ length: 800 * 800 * 3 }, () => Math.floor(Math.random() * 256)),
    )
    const png = await sharp(noise, { raw: { width: 800, height: 800, channels: 3 } })
      .png()
      .toBuffer()
    const plan = await payload.create({
      collection: 'plans',
      data: {
        name: 'Türev',
        slug: 'turev',
        limits: { storageMB: (png.length + 1) / (1024 * 1024) },
      },
    })
    const t = await payload.create({
      collection: 'tenants',
      data: { name: 'T Firma', slug: 't-firma', status: 'active', plan: plan.id },
    })
    await expect(
      payload.create({
        collection: 'media',
        data: { alt: 'gürültü', tenant: t.id },
        file: { data: png, mimetype: 'image/png', name: 'gurultu.png', size: png.length },
      }),
    ).rejects.toThrow(/depolama sınırı/)
  })

  it('düzenleyicide yalnız paketin blokları; kayıtlı olmayan blok reddedilir', async () => {
    const req = await createLocalReq({}, payload)
    const slugs = await planBlocks({ data: { tenant: tenantG.id }, req })
    expect(slugs).toEqual(expect.arrayContaining(['hero', 'text', 'contact']))
    expect(blockAllowed('demo-liste', [])).toBe(false)
    expect(blockAllowed('hero', [])).toBe(true)
  })

  it('eklenti koleksiyonu yalnızca paketi eklentiyi içeren sitelere açık', async () => {
    const all = () => true
    const access = gateByPlan(
      {
        slug: 'demo-items',
        fields: [],
        access: { read: all, create: all, update: all, delete: all },
      },
      'demo',
    ).access as Record<string, (a: object) => unknown>
    const reqE = await createLocalReq({ user: as(ownerE) }, payload)
    expect(await access.read({ req: reqE })).toEqual({ tenant: { in: [tenantG.id] } })
    expect(await access.create({ req: reqE, data: { tenant: tenantE.id } })).toBe(false)
    const reqG = await createLocalReq({ user: as(ownerG) }, payload)
    expect(await access.create({ req: reqG, data: { tenant: tenantG.id } })).toBe(true)
  })
})

describe('owner editör yönetimi', () => {
  const create = (actor: User, tenant: Tenant, roles: ('owner' | 'editor')[], email: string) =>
    payload.create({
      collection: 'users',
      data: {
        email,
        password: 'Test-12345!',
        roles: ['user'],
        tenants: [{ tenant: tenant.id, roles }],
      },
      user: as(actor),
      overrideAccess: false,
    })

  it('owner kendi sitesine editör ekler', async () => {
    const u = await create(ownerE, tenantE, ['editor'], 'yeni-editor@example.test')
    const fresh = await payload.findByID({ collection: 'users', id: u.id, depth: 0 })
    expect(fresh.tenants).toEqual([
      expect.objectContaining({ tenant: tenantE.id, roles: ['editor'] }),
    ])
    expect(fresh.roles).toEqual(['user'])
  })

  it('başka siteye, sahip rolüyle ya da süper yönetici olarak ekleyemez', async () => {
    await expect(create(ownerE, tenantF, ['editor'], 'x1@example.test')).rejects.toThrow(
      /kendi sitenize/,
    )
    await expect(create(ownerE, tenantE, ['owner'], 'x2@example.test')).rejects.toThrow(
      /kendi sitenize/,
    )
    const s = await payload.create({
      collection: 'users',
      data: {
        email: 'x3@example.test',
        password: 'Test-12345!',
        roles: ['superadmin'],
        tenants: [{ tenant: tenantE.id, roles: ['editor'] }],
      },
      user: as(ownerE),
      overrideAccess: false,
    })
    expect(s.roles).toEqual(['user'])
  })

  it('editör kullanıcı ekleyemez', async () => {
    await expect(create(editorE, tenantE, ['editor'], 'x4@example.test')).rejects.toThrow()
  })

  it('owner kendi editörünü düzenler ve siler', async () => {
    const u = await create(ownerE, tenantE, ['editor'], 'silinecek@example.test')
    const updated = await payload.update({
      collection: 'users',
      id: u.id,
      data: { name: 'Yeni Ad', password: 'Baska-12345!' },
      user: as(ownerE),
      overrideAccess: false,
    })
    expect(updated.name).toBe('Yeni Ad')
    await payload.delete({ collection: 'users', id: u.id, user: as(ownerE), overrideAccess: false })
    await expect(payload.findByID({ collection: 'users', id: u.id })).rejects.toThrow()
  })

  it('başka sitede de rolü olan hesabı ele geçiremez', async () => {
    // E'de editör, F'de sahip: E'nin sahibi bu hesabın şifresini değiştirirse F'yi ele geçirirdi.
    const both = (
      await payload.find({ collection: 'users', where: { email: { equals: 'both@example.test' } } })
    ).docs[0]
    await expect(
      payload.update({
        collection: 'users',
        id: both.id,
        data: { password: 'Ele-Gecir-1!' },
        user: as(ownerE),
        overrideAccess: false,
      }),
    ).rejects.toThrow()
    await expect(
      payload.delete({ collection: 'users', id: both.id, user: as(ownerE), overrideAccess: false }),
    ).rejects.toThrow()
    await expect(
      payload.update({
        collection: 'users',
        id: ownerF.id,
        data: { name: 'x' },
        user: as(ownerE),
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })

  it('owner tarafından açılan hesap şifre yenilenmeden başka siteye eklenemez', async () => {
    const u = await create(ownerE, tenantE, ['editor'], 'davetli@example.test')
    const superadmin = await payload.create({
      collection: 'users',
      data: { email: 'super-panel@example.test', password: 'Test-12345!', roles: ['superadmin'] },
    })
    const addF = (extra: object = {}) =>
      payload.update({
        collection: 'users',
        id: u.id,
        data: {
          ...extra,
          tenants: [
            { tenant: tenantE.id, roles: ['editor'] },
            { tenant: tenantF.id, roles: ['owner'] },
          ],
        },
        user: as(superadmin),
        overrideAccess: false,
      })
    await expect(addF()).rejects.toThrow(/yeni şifre/)
    // Owner şifreyi değiştirse de, hesap "kendi" şifresini değiştirse de işaret kalkmaz
    // (owner o hesapla giriş yapıp bunu yapabilir). Yalnızca süper yöneticinin şifresi kaldırır.
    await payload.update({
      collection: 'users',
      id: u.id,
      data: { password: 'Owner-Bilir-1!' },
      user: as(ownerE),
      overrideAccess: false,
    })
    await expect(addF()).rejects.toThrow(/yeni şifre/)
    const self = await payload.findByID({ collection: 'users', id: u.id, depth: 0 })
    await payload.update({
      collection: 'users',
      id: u.id,
      data: { password: 'Sadece-Ben-1!' },
      user: as(self),
      overrideAccess: false,
    })
    await expect(addF()).rejects.toThrow(/yeni şifre/)
    const ok = await addF({ password: 'Super-Belirledi-1!' })
    expect(ok.tenants?.length).toBe(2)

    // Süper yöneticinin açtığı editörün şifresini owner değiştirirse hesap işaretlenir.
    const clean = await payload.create({
      collection: 'users',
      data: {
        email: 'temiz@example.test',
        password: 'Test-12345!',
        roles: ['user'],
        tenants: [{ tenant: tenantE.id, roles: ['editor'] }],
      },
    })
    await payload.update({
      collection: 'users',
      id: clean.id,
      data: { password: 'Owner-Bilir-2!' },
      user: as(ownerE),
      overrideAccess: false,
    })
    const flagged = await payload.findByID({ collection: 'users', id: clean.id, depth: 0 })
    expect(flagged.ownerProvisioned).toBe(true)
  })

  it('editör yükseltilemez; owner kendi atamasını değiştiremez', async () => {
    await expect(
      payload.update({
        collection: 'users',
        id: editorE.id,
        data: { tenants: [{ tenant: tenantE.id, roles: ['owner'] }] },
        user: as(ownerE),
        overrideAccess: false,
      }),
    ).rejects.toThrow(/kendi sitenize/)
    await payload.update({
      collection: 'users',
      id: ownerE.id,
      data: { tenants: [{ tenant: tenantF.id, roles: ['owner'] }] },
      user: as(ownerE),
      overrideAccess: false,
    })
    const fresh = await payload.findByID({ collection: 'users', id: ownerE.id, depth: 0 })
    expect(fresh.tenants?.map((t) => t.tenant)).toEqual([tenantE.id])
  })
})
