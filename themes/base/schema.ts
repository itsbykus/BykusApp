import { defineTheme } from '@bykus/sdk'

export default defineTheme({
  id: 'base',
  name: 'Temel',
  description: '',
  tokens: {
    colors: { primary: '#1d4ed8', background: '#ffffff', text: '#111827', muted: '#6b7280' },
    fonts: { heading: 'system-ui, sans-serif', body: 'system-ui, sans-serif' },
    radius: '0.5rem',
  },
})
