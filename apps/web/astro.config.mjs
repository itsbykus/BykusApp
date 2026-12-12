import node from '@astrojs/node'
import { defineConfig, envField } from 'astro/config'

export default defineConfig({
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  trailingSlash: 'never',
  // CSP: sayfalar CDN'de önbelleklenir, bu yüzden nonce değil hash. Astro işlediği betik/stillerin
  // özetini <meta> CSP'ye yazar; elle eklenen satır içi içerik sayfada insert*Hash ile eklenir.
  // Node adapter'ında CSP HTTP başlığıyla gider (frame-ancestors bu yüzden etkili; sayfada eklenir).
  security: {
    csp: {
      directives: [
        "default-src 'self'",
        "img-src 'self' data: https:",
        "font-src 'self'",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ],
    },
  },
  env: {
    schema: {
      // Platform API'si (apps/platform). Medya URL'leri de buna göre tamamlanır.
      PLATFORM_URL: envField.string({
        context: 'server',
        access: 'secret',
        default: 'http://localhost:3000',
      }),
    },
  },
  vite: {
    // Temalar ve eklentiler monorepo kökünde (themes/*, plugins/*).
    server: { fs: { allow: ['../..'] } },
  },
})
