import { PLATFORM_URL } from 'astro:env/server'
import { robotsTxt } from '@bykus/seo'
import type { APIRoute } from 'astro'
import { fetchSiteIndex, siteOrigin, textHeaders } from '../lib/platform'

export const GET: APIRoute = async ({ url }) => {
  const index = await fetchSiteIndex(PLATFORM_URL, url.hostname)
  if (!index) return new Response('Site bulunamadı.', { status: 404 })
  return new Response(robotsTxt(siteOrigin(index.site.primaryHost, url)), {
    headers: textHeaders('text/plain'),
  })
}
