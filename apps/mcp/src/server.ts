import { idOf } from '@bykus/platform/access'
import type { Scope } from '@bykus/platform/api-keys'
import { FALLBACK_THEME, themeAllowed } from '@bykus/platform/collections/SiteSettings'
import type { markdownConverters } from '@bykus/platform/markdown'
import type { Page, SiteSetting } from '@bykus/platform/payload-types'
import { blockAllowed } from '@bykus/platform/plan'
import { blocks, themes } from '@bykus/registry'
import { auditPage } from '@bykus/seo'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { APIError, type Payload, ValidationError } from 'payload'
import { z } from 'zod'
import type { KeyContext } from './context'
import { describeBlock, richTextFields } from './schema'

type Markdown = Awaited<ReturnType<typeof markdownConverters>>
type BlockRow = { blockType: string; id?: string | null; [k: string]: unknown }

const INSTRUCTIONS = `Bykus sitesini yönetir. Kurallar:
- Sayfa ve blok değişiklikleri her zaman TASLAK olarak kaydedilir; ziyaretçiler görmez. Yayına almak için
  kullanıcı açıkça isterse publish_page çağırın.
- Blok yazmadan önce list_blocks ile izinli blokları ve alanlarını öğrenin. Rich text alanları Markdown alır.
- Görsel alanları medya kimliği (sayı) alır: önce list_media ya da upload_media.
- Bağlantılar /, #, https://, mailto: veya tel: ile başlar.`

export const text = (value: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }],
})

/** Kullanıcıya gösterilebilir hata; iç hatalar (5xx) ayrıntı sızdırmaz. */
export const failure = (payload: Payload, err: unknown) => {
  let message = 'Beklenmeyen bir hata oluştu.'
  if (err instanceof ValidationError) {
    message = `Doğrulama hatası: ${err.data.errors.map((e) => `${e.path}: ${e.message}`).join('; ')}`
  } else if (err instanceof APIError && err.status < 500) {
    message = err.message
  } else {
    payload.logger.error({ err }, 'MCP aracı hata verdi')
  }
  return { isError: true, content: [{ type: 'text' as const, text: message }] }
}

const blockSchema = z
  .looseObject({ blockType: z.string().describe('list_blocks çıktısındaki blockType') })
  .describe('Blok: blockType + alanları')

const menuItem = z.object({ label: z.string().min(1), url: z.string().min(1) })

const seoSchema = z
  .object({
    title: z.string().max(70).nullable(),
    description: z.string().max(200).nullable(),
    image: z.number().int().nullable().describe('Paylaşım görseli (medya id)'),
    type: z.enum(['page', 'article']),
    noindex: z.boolean(),
  })
  .partial()
  .describe('SEO: başlık (30–60), açıklama (70–160), paylaşım görseli, tür, noindex')

export const createMcpServer = (payload: Payload, ctx: KeyContext, md: Markdown) => {
  const server = new McpServer({ name: 'bykus', version: '0.1.0' }, { instructions: INSTRUCTIONS })
  const tenant = ctx.tenant.id
  const as = { user: ctx.user, overrideAccess: false as const }
  const has = (scope: Scope) => ctx.scopes.includes(scope)
  const ofTenant = { tenant: { equals: tenant } }
  const pluginIds = ctx.plan?.plugins ?? []
  const allowedBlocks = blocks.filter((b) => blockAllowed(b.slug, pluginIds))

  /** Araç kaydı: hatalar MCP hata yanıtına çevrilir. */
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

  // Rich text: ajan Markdown yazar/okur; Payload Lexical JSON saklar.
  const toStored = (layout: BlockRow[]) =>
    layout.map((b) => {
      const def = blocks.find((d) => d.slug === b.blockType)
      if (!def) return b
      const out = { ...b }
      for (const name of richTextFields(def)) {
        if (typeof out[name] === 'string') out[name] = md.toLexical(out[name] as string)
      }
      return out
    })
  const toReadable = (layout: BlockRow[]) =>
    layout.map((b) => {
      const def = blocks.find((d) => d.slug === b.blockType)
      if (!def) return b
      const out = { ...b }
      for (const name of richTextFields(def)) {
        if (out[name] && typeof out[name] === 'object') {
          out[name] = md.toMarkdown(out[name] as Parameters<Markdown['toMarkdown']>[0])
        }
      }
      return out
    })

  /** Sayfanın son (taslak dahil) hali; başka sitenin sayfası bulunamaz sayılır. */
  const loadPage = async (id: number) => {
    const page = await payload
      .findByID({ collection: 'pages', id, draft: true, depth: 0, ...as })
      .catch(() => null)
    if (!page || idOf(page.tenant) !== tenant)
      throw new APIError('Sayfa bulunamadı.', 404, undefined, true)
    return page
  }
  const pageView = (p: Page) => ({
    id: p.id,
    title: p.title,
    path: p.path,
    status: p._status,
    updatedAt: p.updatedAt,
    seo: p.seo ?? {},
    layout: toReadable((p.layout ?? []) as BlockRow[]),
  })
  const saveDraft = async (id: number, data: Partial<Pick<Page, 'title' | 'path' | 'layout'>>) =>
    pageView(await payload.update({ collection: 'pages', id, data, draft: true, depth: 0, ...as }))

  const loadSettings = async () =>
    (
      await payload.find({
        collection: 'site-settings',
        where: ofTenant,
        depth: 0,
        limit: 1,
        ...as,
      })
    ).docs[0] as SiteSetting | undefined
  const saveSettings = async (data: Partial<SiteSetting>) => {
    const current = await loadSettings()
    return current
      ? payload.update({ collection: 'site-settings', id: current.id, data, depth: 0, ...as })
      : payload.create({ collection: 'site-settings', data: { ...data, tenant }, depth: 0, ...as })
  }
  const settingsView = (s: SiteSetting | undefined) => ({
    description: s?.description ?? null,
    theme: s?.theme ?? FALLBACK_THEME,
    logo: s?.logo ?? null,
    headerMenu: (s?.headerMenu ?? []).map(({ label, url }) => ({ label, url })),
    footerMenu: (s?.footerMenu ?? []).map(({ label, url }) => ({ label, url })),
  })

  if (has('content:read')) {
    tool(
      'site_info',
      'Sitenin adı, alan adları, paketi (limitler, izinli tema/eklentiler) ve sayfa sayısı.',
      {},
      async () => {
        const [domains, pages] = await Promise.all([
          payload.find({ collection: 'domains', where: ofTenant, depth: 0, ...as }),
          payload.count({ collection: 'pages', where: ofTenant, ...as }),
        ])
        return {
          name: ctx.tenant.name,
          domains: domains.docs.map((d) => ({ hostname: d.hostname, primary: Boolean(d.primary) })),
          plan: ctx.plan && {
            name: ctx.plan.name,
            limits: ctx.plan.limits,
            themes: ctx.plan.themes ?? [],
            plugins: pluginIds,
          },
          pageCount: pages.totalDocs,
          scopes: ctx.scopes,
        }
      },
      { readOnlyHint: true },
    )

    tool(
      'list_pages',
      'Sayfaları listeler (son taslak hâliyle). status: published = yayında, draft = taslak.',
      {},
      async () => {
        const res = await payload.find({
          collection: 'pages',
          where: ofTenant,
          draft: true,
          depth: 0,
          limit: 200,
          sort: 'path',
          ...as,
        })
        return res.docs.map((p) => ({
          id: p.id,
          title: p.title,
          path: p.path,
          status: p._status,
          updatedAt: p.updatedAt,
        }))
      },
      { readOnlyHint: true },
    )

    tool(
      'get_page',
      'Bir sayfanın son hâlini (taslak dahil) blokları ile döner. id ya da path verin.',
      { id: z.number().int().optional(), path: z.string().optional() },
      async ({ id, path }) => {
        if (id !== undefined) return pageView(await loadPage(id))
        if (!path) throw new APIError('id ya da path gerekli.', 400, undefined, true)
        const page = (
          await payload.find({
            collection: 'pages',
            where: { and: [ofTenant, { path: { equals: path } }] },
            draft: true,
            depth: 0,
            limit: 1,
            ...as,
          })
        ).docs[0]
        if (!page) throw new APIError('Sayfa bulunamadı.', 404, undefined, true)
        return pageView(page)
      },
      { readOnlyHint: true },
    )

    tool(
      'seo_audit',
      'Sayfanın SEO denetimi: başlık/açıklama uzunluğu, H1, içerik miktarı, alt metin, yinelenen başlık.',
      { id: z.number().int() },
      async ({ id }) => {
        const page = await loadPage(id)
        const others = await payload.find({
          collection: 'pages',
          where: { and: [ofTenant, { id: { not_equals: id } }] },
          select: { title: true },
          depth: 0,
          pagination: false,
          ...as,
        })
        return auditPage({
          siteName: ctx.tenant.name,
          path: page.path,
          title: page.title,
          seo: page.seo,
          layout: page.layout as BlockRow[],
          otherTitles: others.docs.map((d) => d.title),
        })
      },
      { readOnlyHint: true },
    )

    tool(
      'get_settings',
      'Site ayarları: açıklama, tema, logo, üst ve alt menü.',
      {},
      async () => settingsView(await loadSettings()),
      { readOnlyHint: true },
    )

    tool(
      'list_media',
      'Medya kütüphanesi (en yeni 100). Görsel alanlarına id verilir.',
      {},
      async () => {
        const res = await payload.find({
          collection: 'media',
          where: ofTenant,
          depth: 0,
          limit: 100,
          sort: '-createdAt',
          ...as,
        })
        return res.docs.map((m) => ({
          id: m.id,
          alt: m.alt,
          filename: m.filename,
          mimeType: m.mimeType,
          width: m.width,
          height: m.height,
          url: m.url,
        }))
      },
      { readOnlyHint: true },
    )

    tool(
      'list_themes',
      'Paketin izin verdiği temalar ve şu anki tema.',
      {},
      async () => ({
        current: (await loadSettings())?.theme ?? FALLBACK_THEME,
        available: themes
          .filter((t) => themeAllowed(ctx.plan, t.id))
          .map((t) => ({ id: t.id, name: t.name, description: t.description ?? null })),
      }),
      { readOnlyHint: true },
    )

    tool(
      'list_blocks',
      'Sayfaya eklenebilen bloklar ve alanları (paketin izin verdikleri).',
      {},
      async () => allowedBlocks.map(describeBlock),
      { readOnlyHint: true },
    )
  }

  if (has('content:write')) {
    tool(
      'create_page',
      'Yeni sayfa oluşturur (taslak). path: /hakkimizda gibi; ana sayfa için /.',
      {
        title: z.string().min(1),
        path: z.string().min(1),
        layout: z.array(blockSchema).optional(),
        seo: seoSchema.optional(),
      },
      async ({ title, path, layout, seo }) =>
        pageView(
          await payload.create({
            collection: 'pages',
            data: {
              tenant,
              title,
              path,
              layout: toStored((layout ?? []) as BlockRow[]) as Page['layout'],
              seo,
              _status: 'draft',
            },
            draft: true,
            depth: 0,
            ...as,
          }),
        ),
    )

    tool(
      'update_page',
      'Sayfanın başlığını, yolunu, SEO alanlarını ya da tüm blok listesini taslak olarak günceller.',
      {
        id: z.number().int(),
        title: z.string().min(1).optional(),
        path: z.string().min(1).optional(),
        layout: z
          .array(blockSchema)
          .optional()
          .describe('Verilirse tüm blok listesinin yerine geçer'),
        seo: seoSchema.optional().describe('Verilen SEO alanları değişir, diğerleri korunur'),
      },
      async ({ id, title, path, layout, seo }) => {
        const current = await loadPage(id)
        return saveDraft(id, {
          ...(seo && { seo: { ...current.seo, ...seo } }),
          ...(title !== undefined && { title }),
          ...(path !== undefined && { path }),
          ...(layout && { layout: toStored(layout as BlockRow[]) as Page['layout'] }),
        })
      },
    )

    tool(
      'add_block',
      'Sayfaya blok ekler (taslak). position verilmezse sona.',
      {
        pageId: z.number().int(),
        block: blockSchema,
        position: z.number().int().min(0).optional(),
      },
      async ({ pageId, block, position }) => {
        const layout = [...((await loadPage(pageId)).layout ?? [])] as BlockRow[]
        layout.splice(position ?? layout.length, 0, ...toStored([block as BlockRow]))
        return saveDraft(pageId, { layout: layout as Page['layout'] })
      },
    )

    tool(
      'update_block',
      'Bloğun verilen alanlarını değiştirir (taslak). blockId: get_page çıktısındaki id.',
      {
        pageId: z.number().int(),
        blockId: z.string(),
        fields: z.record(z.string(), z.unknown()),
      },
      async ({ pageId, blockId, fields }) => {
        const layout = ((await loadPage(pageId)).layout ?? []) as BlockRow[]
        const i = layout.findIndex((b) => b.id === blockId)
        if (i < 0) throw new APIError('Blok bulunamadı.', 404, undefined, true)
        const { blockType: _t, id: _i, ...rest } = fields
        layout[i] = toStored([{ ...layout[i], ...rest }])[0]
        return saveDraft(pageId, { layout: layout as Page['layout'] })
      },
    )

    tool(
      'remove_block',
      'Bloğu sayfadan kaldırır (taslak).',
      { pageId: z.number().int(), blockId: z.string() },
      async ({ pageId, blockId }) => {
        const layout = ((await loadPage(pageId)).layout ?? []) as BlockRow[]
        const next = layout.filter((b) => b.id !== blockId)
        if (next.length === layout.length)
          throw new APIError('Blok bulunamadı.', 404, undefined, true)
        return saveDraft(pageId, { layout: next as Page['layout'] })
      },
    )
  }

  if (has('content:publish')) {
    tool(
      'publish_page',
      'Sayfanın son taslağını yayına alır; ziyaretçiler hemen görür. Yalnızca kullanıcı isterse.',
      { id: z.number().int() },
      async ({ id }) => {
        const page = await loadPage(id)
        return pageView(
          await payload.update({
            collection: 'pages',
            id,
            data: { title: page.title, path: page.path, layout: page.layout, _status: 'published' },
            depth: 0,
            ...as,
          }),
        )
      },
      { destructiveHint: false },
    )

    tool(
      'unpublish_page',
      'Sayfayı yayından kaldırır (taslağa çeker); içerik silinmez.',
      { id: z.number().int() },
      async ({ id }) => {
        await loadPage(id)
        return pageView(
          await payload.update({
            collection: 'pages',
            id,
            data: { _status: 'draft' },
            depth: 0,
            ...as,
          }),
        )
      },
    )

    tool(
      'delete_page',
      'Sayfayı ve sürümlerini kalıcı olarak siler. Yalnızca kullanıcı açıkça isterse.',
      { id: z.number().int() },
      async ({ id }) => {
        await loadPage(id)
        await payload.delete({ collection: 'pages', id, ...as })
        return { deleted: id }
      },
      { destructiveHint: true },
    )
  }

  if (has('settings:write')) {
    tool(
      'update_settings',
      'Site açıklaması, tema (yalnızca site sahibi) ya da logo (medya id, kaldırmak için null).',
      {
        description: z.string().max(300).optional(),
        theme: z.string().optional(),
        logo: z.number().int().nullable().optional(),
      },
      async (args) =>
        settingsView(
          (await saveSettings(
            Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined)),
          )) as SiteSetting,
        ),
    )

    tool(
      'update_menus',
      'Üst (en fazla 8) ve/veya alt (en fazla 12) menüyü verilen listeyle değiştirir.',
      { header: z.array(menuItem).optional(), footer: z.array(menuItem).optional() },
      async ({ header, footer }) =>
        settingsView(
          (await saveSettings({
            ...(header && { headerMenu: header }),
            ...(footer && { footerMenu: footer }),
          })) as SiteSetting,
        ),
    )
  }

  if (has('media:write')) {
    tool(
      'upload_media',
      'Görsel/PDF yükler (base64, en fazla 10 MB). JPEG, PNG, WebP, AVIF, GIF, PDF.',
      {
        filename: z.string().min(1).max(200),
        mimeType: z.string(),
        dataBase64: z.string().max(14_000_000),
        alt: z.string().min(1).max(300).describe('Görselin ne gösterdiği (erişilebilirlik)'),
      },
      async ({ filename, mimeType, dataBase64, alt }) => {
        const data = Buffer.from(dataBase64, 'base64')
        const doc = await payload.create({
          collection: 'media',
          data: { alt, tenant },
          file: { data, mimetype: mimeType, name: filename, size: data.length },
          depth: 0,
          ...as,
        })
        return { id: doc.id, filename: doc.filename, url: doc.url }
      },
    )
  }

  return server
}
