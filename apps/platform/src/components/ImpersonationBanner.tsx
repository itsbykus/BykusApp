'use client'
import { useConfig } from '@payloadcms/ui'
import { useEffect, useState } from 'react'

/** Süper yönetici başka hesapla girmişse panelin üstünde uyarı şeridi ve "Çık". */
export const ImpersonationBanner = () => {
  const { config } = useConfig()
  const api = `${config.serverURL}${config.routes.api}/users/impersonate`
  const [email, setEmail] = useState<string | null>(null)

  useEffect(() => {
    fetch(`${api}/status`, { credentials: 'include' })
      .then((r) => r.json())
      .then((s) => setEmail(s.impersonating ? s.email : null))
      .catch(() => setEmail(null))
  }, [api])

  if (!email) return null
  const exit = async () => {
    await fetch(`${api}/exit`, { method: 'POST', credentials: 'include' })
    window.location.assign(`${config.routes.admin}/musteriler`)
  }
  return (
    <div
      role="status"
      style={{
        background: 'var(--theme-warning-500)',
        color: '#000',
        padding: '0.5rem 1rem',
        display: 'flex',
        gap: '1rem',
        alignItems: 'center',
      }}
    >
      <span>
        <strong>{email}</strong> olarak görüntülüyorsunuz. Yaptığınız değişiklikler denetim kaydına
        yazılır.
      </span>
      <button type="button" onClick={exit}>
        Çık
      </button>
    </div>
  )
}
