import { PLATFORM_URL } from 'astro:env/server'
import type { APIRoute } from 'astro'
import { normalizePath } from '../lib/platform'

// Otomatik paylaşım görseli: platformda üretilir, sitenin alan adından (CDN) sunulur.
export const GET: APIRoute = async ({ url }) => {
  const path = normalizePath(url.searchParams.get('p') ?? '/')
  const res = await fetch(
    `${PLATFORM_URL}/api/og?${new URLSearchParams({ host: url.hostname, path })}`,
    { signal: AbortSignal.timeout(10_000) },
  )
  if (!res.ok) return new Response('Bulunamadı', { status: 404 })
  return new Response(await res.arrayBuffer(), {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=86400, s-maxage=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
