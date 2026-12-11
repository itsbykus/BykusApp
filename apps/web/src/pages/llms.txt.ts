import { PLATFORM_URL } from 'astro:env/server'
import { llmsTxt } from '@bykus/seo'
import type { APIRoute } from 'astro'
import { fetchSiteIndex, siteOrigin, textHeaders } from '../lib/platform'

// https://llmstxt.org: yanıt motorları ve AI ajanları için site özeti.
export const GET: APIRoute = async ({ url }) => {
  const index = await fetchSiteIndex(PLATFORM_URL, url.hostname)
  if (!index) return new Response('Site bulunamadı.', { status: 404 })
  const origin = siteOrigin(index.site.primaryHost, url)
  return new Response(llmsTxt(index.site, origin, index.pages), {
    headers: textHeaders('text/markdown'),
  })
}
