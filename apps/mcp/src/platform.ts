// Platform geneli (süper yönetici) MCP araçları: siteler arası yönetim. Site içeriği yok.
import { customerSummaries, onboardCustomer } from '@bykus/platform/customers'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { APIError, createLocalReq, type Payload } from 'payload'
import { z } from 'zod'
import type { PlatformContext } from './context'
import { failure, text } from './server'

const INSTRUCTIONS = `Bykus platformunu (tüm müşteri siteleri) yönetir. Kurallar:
- Site içeriği (sayfa, menü, medya) bu anahtarla değiştirilmez; o işler sitenin kendi anahtarıyla yapılır.
- create_site gerçek bir müşteri sitesi ve sahip hesabı açar; set_site_status askıya alınan siteyi
  ziyaretçilere kapatır. Kullanıcı açıkça istemedikçe bu araçları çağırmayın.
- create_site'ın döndürdüğü ilk şifreyi yalnızca kullanıcıya iletin; başka yere yazmayın.`

export const createPlatformMcpServer = (payload: Payload, ctx: PlatformContext) => {
  const server = new McpServer(
    { name: 'bykus-platform', version: '0.1.0' },
    { instructions: INSTRUCTIONS },
  )
  const has = (scope: PlatformContext['scopes'][number]) => ctx.scopes.includes(scope)
  // Süper yöneticinin erişim kurallarıyla; değişiklikler denetim kaydına onun adıyla yazılır.
  const reqOf = () => createLocalReq({ user: ctx.user }, payload)
  const as = { user: ctx.user, overrideAccess: false as const }

  const tool = <S extends z.ZodRawShape>(
    name: string,
    description: string,
    inputSchema: S,
    run: (args: z.infer<z.ZodObject<S>>) => Promise<unknown>,
    annotations: { readOnlyHint?: boolean; destructiveHint?: boolean } = {},
  ) =>
    server.registerTool(name, { description, inputSchema, annotations }, (async (
      args: z.infer<z.ZodObject<S>>,
    ) => {
      try {
        return text(await run(args))
      } catch (err) {
        return failure(payload, err)
      }
    }) as never)

  const tenantBySlug = async (slug: string) => {
    const tenant = (
      await payload.find({
        collection: 'tenants',
        where: { slug: { equals: slug } },
        depth: 0,
        limit: 1,
        ...as,
      })
    ).docs[0]
    if (!tenant) throw new APIError(`Site bulunamadı: ${slug}`, 404, undefined, true)
    return tenant
  }

  if (has('platform:read')) {
    tool(
      'list_sites',
      'Tüm siteler: durum, paket, sayfa/depolama kullanımı, alan adları, sahipler.',
      {},
      async () => customerSummaries(await reqOf()),
      { readOnlyHint: true },
    )
    tool(
      'list_plans',
      'Paketler: izinli temalar, eklentiler ve limitler.',
      {},
      async () =>
        (await payload.find({ collection: 'plans', pagination: false, depth: 0, ...as })).docs.map(
          (p) => ({
            id: p.id,
            name: p.name,
            slug: p.slug,
            themes: p.themes,
            plugins: p.plugins,
            limits: p.limits,
          }),
        ),
      { readOnlyHint: true },
    )
  }

  if (has('platform:write')) {
    tool(
      'create_site',
      'Yeni müşteri sitesi + (isteğe bağlı) birincil alan adı + sahip hesabı. Sahip yeniyse ilk şifre bir kez döner.',
      {
        name: z.string().min(1).max(200),
        slug: z
          .string()
          .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
          .describe('Kısa ad: küçük harf, rakam, tire'),
        plan: z.number().int().optional().describe('list_plans çıktısındaki id'),
        hostname: z.string().optional().describe('ör. ornek.com'),
        ownerEmail: z.email(),
        ownerName: z.string().max(200).optional(),
      },
      async (args) => onboardCustomer(await reqOf(), args),
      { destructiveHint: false },
    )
    tool(
      'set_site_status',
      'Siteyi askıya alır (ziyaretçilere ve site anahtarlarına kapanır) ya da yeniden açar.',
      { slug: z.string(), status: z.enum(['active', 'suspended']) },
      async ({ slug, status }) => {
        const tenant = await tenantBySlug(slug)
        const doc = await payload.update({
          collection: 'tenants',
          id: tenant.id,
          data: { status },
          ...as,
        })
        return { slug: doc.slug, status: doc.status }
      },
      { destructiveHint: true },
    )
    tool(
      'set_site_plan',
      'Sitenin paketini değiştirir (plan: list_plans id; null = paketsiz).',
      { slug: z.string(), plan: z.number().int().nullable() },
      async ({ slug, plan }) => {
        const tenant = await tenantBySlug(slug)
        const doc = await payload.update({
          collection: 'tenants',
          id: tenant.id,
          data: { plan },
          ...as,
        })
        return { slug: doc.slug, plan: doc.plan }
      },
    )
  }

  return server
}
