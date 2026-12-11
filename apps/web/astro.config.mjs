import node from '@astrojs/node'
import { defineConfig, envField } from 'astro/config'

export default defineConfig({
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  trailingSlash: 'never',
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
