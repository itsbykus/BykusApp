import { PLATFORM_URL } from 'astro:env/server'
import type { APIRoute } from 'astro'
import { fetchSiteIndex, textHeaders } from '../lib/platform'

// IndexNow anahtar dosyası: /<anahtar>.txt yalnızca sitenin anahtarıyla eşleşirse.
export const GET: APIRoute = async ({ params, url }) => {
  const key = params.key ?? ''
  if (!/^[0-9a-f]{32}$/.test(key)) return new Response('Bulunamadı', { status: 404 })
  const index = await fetchSiteIndex(PLATFORM_URL, url.hostname)
  if (!index || index.site.indexNowKey !== key) return new Response('Bulunamadı', { status: 404 })
  return new Response(key, { headers: textHeaders('text/plain') })
}
