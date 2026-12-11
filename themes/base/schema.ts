import { defineTheme } from '@bykus/sdk'

export default defineTheme({
  id: 'base',
  name: 'Temel',
  description:
    'Sade, hızlı, her sektöre uyan tema. Kobalt vurgu, serif başlıklar, kemer biçimli giriş görseli.',
  tokens: {
    colors: {
      primary: '#1e4fa3',
      background: '#ffffff',
      text: '#17212b',
      muted: '#5b6670',
      surface: '#f2f5f4',
      line: '#dde3e8',
      accent: '#0e7c7b',
      onPrimary: '#ffffff',
    },
    fonts: {
      heading: "Charter, 'Bitstream Charter', 'Sitka Text', Cambria, Georgia, serif",
      body: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif",
    },
    radius: '0.375rem',
  },
})
