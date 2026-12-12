import { randomBytes } from 'node:crypto'
import {
  APIError,
  commitTransaction,
  type Endpoint,
  initTransaction,
  killTransaction,
  type PayloadRequest,
  ValidationError,
} from 'payload'
import { idOf as anyIdOf, isSuperAdmin } from './access'
import { storedBytes } from './plan'
import { json } from './render'

// Süper yönetici müşteri yönetimi: özet (CustomersView) ve tek adımda yeni müşteri.

export type CustomerSummary = {
  id: number
  name: string
  slug: string
  status: 'active' | 'suspended'
  plan: { name: string; maxPages?: number | null; storageMB?: number | null } | null
  pages: number
  storageBytes: number
  domains: string[]
  owners: string[]
}

const idOf = (v: unknown) => Number(anyIdOf(v))

const countBy = (ids: unknown[]) => {
  const counts = new Map<number, number>()
  for (const id of ids) counts.set(idOf(id), (counts.get(idOf(id)) ?? 0) + 1)
  return counts
}

/** Tüm siteler; sayfa sayısı, depolama, alan adları ve sahipler (sabit sayıda sorgu). */
export const customerSummaries = async (req: PayloadRequest): Promise<CustomerSummary[]> => {
  const all = { pagination: false, overrideAccess: true, req } as const
  const [tenants, pages, media, domains, users] = await Promise.all([
    req.payload.find({ collection: 'tenants', depth: 1, sort: 'name', ...all }),
    req.payload.find({ collection: 'pages', select: { tenant: true }, depth: 0, ...all }),
    req.payload.find({
      collection: 'media',
      select: { tenant: true, filesize: true, sizes: true },
      depth: 0,
      ...all,
    }),
    req.payload.find({ collection: 'domains', select: { tenant: true, hostname: true }, ...all }),
    req.payload.find({
      collection: 'users',
      where: { 'tenants.roles': { equals: 'owner' } },
      select: { email: true, tenants: true },
      depth: 0,
      ...all,
    }),
  ])
  const pageCounts = countBy(pages.docs.map((p) => p.tenant))
  const storage = new Map<number, number>()
  for (const m of media.docs) {
    storage.set(idOf(m.tenant), (storage.get(idOf(m.tenant)) ?? 0) + storedBytes(m))
  }
  return tenants.docs.map((t) => {
    const plan = typeof t.plan === 'object' ? t.plan : null
    return {
      id: t.id,
      name: t.name,
      slug: t.slug,
      status: t.status,
      plan: plan && {
        name: plan.name,
        maxPages: plan.limits?.maxPages,
        storageMB: plan.limits?.storageMB,
      },
      pages: pageCounts.get(t.id) ?? 0,
      storageBytes: storage.get(t.id) ?? 0,
      domains: domains.docs.filter((d) => idOf(d.tenant) === t.id).map((d) => d.hostname),
      owners: users.docs
        .filter((u) =>
          u.tenants?.some((r) => idOf(r.tenant) === t.id && r.roles?.includes('owner')),
        )
        .map((u) => u.email),
    }
  })
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export type OnboardResult = {
  tenant: { id: number; slug: string }
  ownerEmail: string
  password?: string
}

/**
 * Site + (varsa) birincil alan adı + sahip hesabı tek transaction'da. Sahip yeniyse rastgele şifre bir
 * kez döner; hesap zaten varsa siteye sahip olarak eklenir (şifresi değişmez). Çağıran süper yönetici
 * olmalı (req.user); işlemler onun erişim kurallarıyla (overrideAccess: false) çalışır.
 */
export const onboardCustomer = async (
  req: PayloadRequest,
  input: Record<string, unknown>,
): Promise<OnboardResult> => {
  if (!isSuperAdmin(req.user)) throw new APIError('Yalnızca süper yönetici', 403, undefined, true)
  const name = str(input.name, 200)
  const slug = str(input.slug, 100)
  const ownerEmail = str(input.ownerEmail, 200).toLowerCase()
  const hostname = str(input.hostname, 253).toLowerCase()
  const plan = Number(input.plan) || undefined
  if (!name || !slug || !ownerEmail) {
    throw new APIError('Site adı, kısa ad ve sahip e-postası gerekli', 400, undefined, true)
  }

  const as = { req, overrideAccess: false } as const
  const shouldCommit = await initTransaction(req)
  try {
    const tenant = await req.payload.create({
      collection: 'tenants',
      data: { name, slug, status: 'active', plan },
      ...as,
    })
    if (hostname) {
      await req.payload.create({
        collection: 'domains',
        data: { hostname, tenant: tenant.id, primary: true },
        ...as,
      })
    }
    const role = { tenant: tenant.id, roles: ['owner' as const] }
    const existing = (
      await req.payload.find({
        collection: 'users',
        where: { email: { equals: ownerEmail } },
        depth: 0,
        limit: 1,
        ...as,
      })
    ).docs[0]
    let password: string | undefined
    if (existing) {
      await req.payload.update({
        collection: 'users',
        id: existing.id,
        data: {
          tenants: [
            ...(existing.tenants ?? []).map((r) => ({ tenant: idOf(r.tenant), roles: r.roles })),
            role,
          ],
        },
        ...as,
      })
    } else {
      password = randomBytes(12).toString('base64url')
      await req.payload.create({
        collection: 'users',
        data: {
          email: ownerEmail,
          name: str(input.ownerName, 200) || undefined,
          password,
          roles: ['user'],
          tenants: [role],
        },
        ...as,
      })
    }
    if (shouldCommit) await commitTransaction(req)
    return { tenant: { id: tenant.id, slug: tenant.slug }, ownerEmail, password }
  } catch (err) {
    await killTransaction(req)
    throw err
  }
}

/** POST /api/customers/onboard { name, slug, plan?, hostname?, ownerEmail, ownerName? } (panel formu). */
export const onboardEndpoint: Endpoint = {
  path: '/customers/onboard',
  method: 'post',
  handler: async (req) => {
    const body = ((await req.json?.().catch(() => null)) ?? {}) as Record<string, unknown>
    try {
      return Response.json(await onboardCustomer(req, body), {
        status: 201,
        headers: { 'Cache-Control': 'no-store' },
      })
    } catch (err) {
      if (err instanceof ValidationError) {
        return json(400, {
          error: err.data.errors.map((e) => `${e.path}: ${e.message}`).join('; '),
        })
      }
      if (err instanceof APIError && err.status < 500) {
        return json(err.status, { error: err.message })
      }
      throw err
    }
  },
}
