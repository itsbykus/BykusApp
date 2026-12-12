'use client'
import { Button, useConfig, useDocumentInfo } from '@payloadcms/ui'
import { useState } from 'react'

/** "Yeni anahtar üret": anahtarı bir kez gösterir (veritabanında yalnızca özeti durur). */
export const ApiKeyGenerate = () => {
  const { id, collectionSlug } = useDocumentInfo()
  const { config } = useConfig()
  const [key, setKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (!id) return <p>Anahtar, kaydettikten sonra buradan üretilir.</p>

  const generate = async () => {
    setError(null)
    const res = await fetch(
      `${config.serverURL}${config.routes.api}/${collectionSlug}/${id}/generate`,
      {
        method: 'POST',
        credentials: 'include',
      },
    )
    const body = await res.json().catch(() => ({}))
    if (res.ok) setKey(body.key)
    else setError(body.error ?? 'Anahtar üretilemedi.')
  }

  return (
    <div className="field-type" style={{ marginBottom: '1.5rem' }}>
      <Button buttonStyle="secondary" onClick={generate}>
        Yeni anahtar üret
      </Button>
      <p>Yeni anahtar üretilince eskisi hemen geçersiz olur.</p>
      {error && <p style={{ color: 'var(--theme-error-500)' }}>{error}</p>}
      {key && (
        <>
          <p>
            <strong>Anahtarı şimdi kopyalayın; tekrar gösterilmez.</strong>
          </p>
          <input
            readOnly
            value={key}
            aria-label="API anahtarı"
            onFocus={(e) => e.currentTarget.select()}
            style={{ width: '100%', fontFamily: 'monospace' }}
          />
        </>
      )}
    </div>
  )
}
