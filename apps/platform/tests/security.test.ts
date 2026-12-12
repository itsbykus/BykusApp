import { describe, expect, it } from 'vitest'
import { adminCsp } from '@/proxy'

// Faz 7.2: panel CSP'si.
describe('panel CSP', () => {
  it('betikler yalnızca nonce ile; satır içi betik, eval (üretimde) ve çerçeveleme kapalı', () => {
    const csp = adminCsp('abc123')
    const script = csp.split('; ').find((d) => d.startsWith('script-src')) ?? ''
    expect(script).toContain("'nonce-abc123'")
    expect(script).toContain("'strict-dynamic'")
    expect(script).not.toContain("'unsafe-inline'")
    expect(csp).toContain("object-src 'none'")
    expect(csp).toContain("base-uri 'self'")
    expect(csp).toContain("frame-ancestors 'self'")
  })
})
