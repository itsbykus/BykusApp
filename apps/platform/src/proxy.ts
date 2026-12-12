import { type NextRequest, NextResponse } from 'next/server'

// Panel (Payload admin) için istek başına nonce'lu CSP. Next, istek başlığındaki CSP'den nonce'u
// okuyup kendi betiklerine ekler; 'strict-dynamic' bu betiklerin yüklediği parçalara izin verir.
// Payload satır içi stil kullanır: style-src 'unsafe-inline' (betik değil, düşük risk).
// Canlı önizleme iframe'i müşteri alan adlarını açar: frame-src https:.

const local = !process.env.PLATFORM_URL?.startsWith('https://')
const dev = process.env.NODE_ENV !== 'production'

export const adminCsp = (nonce: string) =>
  [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: https:${local ? ' http:' : ''}`,
    "font-src 'self' data:",
    `connect-src 'self'${local ? ' ws: http://localhost:*' : ''}`,
    `frame-src 'self' https:${local ? ' http://localhost:* http://*.localhost:*' : ''}`,
    "media-src 'self' blob: https:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
    ...(local ? [] : ['upgrade-insecure-requests']),
  ].join('; ')

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64')
  const csp = adminCsp(nonce)
  const headers = new Headers(request.headers)
  headers.set('x-nonce', nonce)
  headers.set('Content-Security-Policy', csp)
  const response = NextResponse.next({ request: { headers } })
  response.headers.set('Content-Security-Policy', csp)
  return response
}

export const config = {
  matcher: [
    {
      source: '/admin/:path*',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
}
