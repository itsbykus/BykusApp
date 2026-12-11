// Kiracı başına sitemap.xml, robots.txt ve llms.txt.

export type IndexEntry = {
  path: string
  title: string
  description?: string | null
  updatedAt?: string | null
}

const xml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export const sitemapXml = (origin: string, entries: IndexEntry[]) =>
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries
  .map(
    (e) =>
      `  <url><loc>${xml(`${origin}${e.path}`)}</loc>${
        e.updatedAt ? `<lastmod>${xml(e.updatedAt)}</lastmod>` : ''
      }</url>`,
  )
  .join('\n')}
</urlset>
`

/** Tüm tarayıcılara (AI tarayıcıları dahil) açık; sitenin uç noktaları hariç. */
export const robotsTxt = (origin: string) => `User-agent: *
Allow: /
Disallow: /api/

Sitemap: ${origin}/sitemap.xml
`

const md = (s: string) => s.replace(/[\r\n]+/g, ' ').trim()

/** https://llmstxt.org biçimi: başlık, özet, sayfa listesi. */
export const llmsTxt = (
  site: { name: string; description?: string | null },
  origin: string,
  entries: IndexEntry[],
) => {
  const lines = [`# ${md(site.name)}`, '']
  if (site.description) lines.push(`> ${md(site.description)}`, '')
  lines.push('## Sayfalar', '')
  for (const e of entries) {
    const desc = e.description ? `: ${md(e.description)}` : ''
    lines.push(`- [${md(e.title).replace(/[[\]]/g, '')}](${origin}${e.path})${desc}`)
  }
  return `${lines.join('\n')}\n`
}
