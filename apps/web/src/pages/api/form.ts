// Sitelerdeki iletişim formu (JS'siz HTML formu): platforma iletir, sayfaya 303 ile döner.

import { PLATFORM_URL } from 'astro:env/server'
import type { APIRoute } from 'astro'
import { returnPath, submitForm } from '../../lib/forms'

export const POST: APIRoute = async ({ request, url }) => {
  const form = await request.formData().catch(() => null)
  const path = returnPath(form?.get('path'))
  const ok = form ? await submitForm(PLATFORM_URL, url.hostname, path, form) : false
  return new Response(null, {
    status: 303,
    headers: {
      Location: `${path}?form=${ok ? 'ok' : 'hata'}#iletisim`,
      'Cache-Control': 'no-store',
    },
  })
}
