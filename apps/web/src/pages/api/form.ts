// Sitelerdeki iletişim formu (JS'siz HTML formu): platforma iletir, sayfaya 303 ile döner.

import { PLATFORM_URL } from 'astro:env/server'
import { clientIp, createRateLimiter } from '@bykus/sdk'
import type { APIRoute } from 'astro'
import { returnPath, submitForm } from '../../lib/forms'

// Ziyaretçi IP'si başına; platform ayrıca IP + site başına sınırlar.
const allow = createRateLimiter(5, 10 * 60_000)

export const POST: APIRoute = async ({ request, url, clientAddress }) => {
  const form = await request.formData().catch(() => null)
  const path = returnPath(form?.get('path'))
  // Başlık yoksa soket adresi; o da yoksa ortak sayaç (sınır atlanmaz).
  const ip = clientIp(request.headers) ?? clientAddress ?? 'bilinmiyor'
  const ok = form && allow(ip) ? await submitForm(PLATFORM_URL, url.hostname, path, form) : false
  return new Response(null, {
    status: 303,
    headers: {
      Location: `${path}?form=${ok ? 'ok' : 'hata'}#iletisim`,
      'Cache-Control': 'no-store',
    },
  })
}
