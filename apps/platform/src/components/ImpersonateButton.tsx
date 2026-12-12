'use client'
import { Button, useConfig, useDocumentInfo } from '@payloadcms/ui'
import { useState } from 'react'

/** Kullanıcı ekranında (süper yönetici): bu hesap olarak panele gir. Denetim kaydına yazılır. */
export const ImpersonateButton = () => {
  const { id } = useDocumentInfo()
  const { config } = useConfig()
  const [error, setError] = useState<string | null>(null)

  const enter = async () => {
    const res = await fetch(`${config.serverURL}${config.routes.api}/users/${id}/impersonate`, {
      method: 'POST',
      credentials: 'include',
    })
    if (res.ok) window.location.assign(config.routes.admin)
    else setError((await res.json().catch(() => ({}))).error ?? 'Girilemedi.')
  }

  return (
    <div style={{ marginBottom: '1.5rem' }}>
      <Button buttonStyle="secondary" onClick={enter}>
        Bu kullanıcı olarak gir
      </Button>
      <p style={{ fontSize: '0.85em' }}>
        1 saat geçerli; her işlem denetim kaydına sizin adınızla yazılır.
      </p>
      {error && <p style={{ color: 'var(--theme-error-500)' }}>{error}</p>}
    </div>
  )
}
