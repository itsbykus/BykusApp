import { themes } from '@bykus/registry'
import type { Endpoint } from 'payload'
import sharp from 'sharp'
import { activeTenantByHost, normalizeHost, siteInfo } from './render'

// Otomatik paylaşım görseli (1200x630): sayfa başlığı + site adı, temanın renkleriyle.
//   GET /api/og?host=ornek.com&path=/hakkimizda   (apps/web /og.png?p=... üzerinden)
// Not: metin sistem fontlarıyla çizilir (librsvg/fontconfig); sunucu imajında font olmalı.

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Kelime sınırından en fazla `max` karakterlik satırlara böler; fazlası … ile kesilir. */
export const wrap = (text: string, max: number, lines: number) => {
  const out: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    if (next.length <= max) line = next
    else {
      if (line) out.push(line)
      line = word.slice(0, max)
    }
  }
  if (line) out.push(line)
  if (out.length > lines) {
    out.length = lines
    out[lines - 1] = `${out[lines - 1].slice(0, max - 1)}…`
  }
  return out
}

export const ogSvg = (
  title: string,
  site: string,
  colors: { bg: string; fg: string; accent: string },
) => {
  const lines = wrap(title, 26, 3)
  const tspans = lines
    .map((l, i) => `<tspan x="80" dy="${i === 0 ? 0 : 84}">${esc(l)}</tspan>`)
    .join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <rect width="1200" height="630" fill="${esc(colors.bg)}"/>
  <rect x="0" y="0" width="24" height="630" fill="${esc(colors.accent)}"/>
  <text x="80" y="${330 - (lines.length - 1) * 42}" font-family="sans-serif" font-size="72" font-weight="700" fill="${esc(colors.fg)}">${tspans}</text>
  <text x="80" y="560" font-family="sans-serif" font-size="34" fill="${esc(colors.accent)}">${esc(site)}</text>
</svg>`
}

export const ogEndpoint: Endpoint = {
  path: '/og',
  method: 'get',
  handler: async (req) => {
    const params = new URL(req.url ?? '', 'http://x').searchParams
    const host = normalizeHost(params.get('host'))
    const path = params.get('path') || '/'
    const tenant = host ? await activeTenantByHost(req, host) : null
    if (!tenant) return new Response('Bulunamadı', { status: 404 })

    const site = await siteInfo(req, tenant, host)
    const page = (
      await req.payload.find({
        collection: 'pages',
        where: {
          and: [
            { tenant: { equals: tenant.id } },
            { path: { equals: path } },
            { _status: { equals: 'published' } },
          ],
        },
        select: { title: true },
        depth: 0,
        limit: 1,
        overrideAccess: true,
        req,
      })
    ).docs[0]
    const c = (themes.find((t) => t.id === site.theme) ?? themes[0]).tokens.colors
    const svg = ogSvg(page && path !== '/' ? page.title : site.name, site.name, {
      bg: c.background,
      fg: c.text,
      accent: c.primary,
    })
    const png = await sharp(Buffer.from(svg)).png().toBuffer()
    return new Response(new Uint8Array(png), {
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=86400, s-maxage=86400',
      },
    })
  },
}
