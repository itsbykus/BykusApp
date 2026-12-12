'use client'
import { Button, useAuth, useConfig } from '@payloadcms/ui'
import { useState } from 'react'

type Setup = { secret: string; qr: string }

/** Hesap ekranında 2FA aç/kapat. Anahtar yalnızca kod doğrulanınca kaydedilir. */
export const TotpSetup = () => {
  const { user } = useAuth()
  const { config } = useConfig()
  const [enabled, setEnabled] = useState(Boolean(user?.totpEnabled))
  const [setup, setSetup] = useState<Setup | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)

  const call = async (action: string, body?: object) => {
    setError(null)
    const res = await fetch(`${config.serverURL}${config.routes.api}/users/totp/${action}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) setError(data.error ?? 'İşlem başarısız.')
    return res.ok ? data : null
  }

  const start = async () => setSetup(await call('setup'))
  const finish = async (action: 'enable' | 'disable') => {
    if (!(await call(action, { secret: setup?.secret, code }))) return
    setEnabled(action === 'enable')
    setSetup(null)
    setCode('')
  }

  const codeInput = (
    <input
      value={code}
      onChange={(e) => setCode(e.target.value)}
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={6}
      placeholder="123456"
      aria-label="Doğrulama kodu"
      style={{ width: '8rem', marginRight: '0.5rem', fontFamily: 'monospace' }}
    />
  )

  return (
    <div className="field-type" style={{ marginBottom: '1.5rem' }}>
      <h3>İki adımlı doğrulama</h3>
      {enabled ? (
        <>
          <p>Açık. Girişte şifreyle birlikte doğrulama uygulamasındaki kod istenir.</p>
          {codeInput}
          <Button buttonStyle="secondary" onClick={() => finish('disable')}>
            Kapat
          </Button>
        </>
      ) : setup ? (
        <>
          <p>
            Google Authenticator, Microsoft Authenticator ya da benzeri bir uygulamayla kodu okutun,
            sonra uygulamadaki 6 haneli kodu girin.
          </p>
          {/* biome-ignore lint/performance/noImgElement: sunucuda üretilen data URI; optimize edilecek dosya yok */}
          <img
            src={`data:image/svg+xml;utf8,${encodeURIComponent(setup.qr)}`}
            alt="İki adımlı doğrulama QR kodu"
            width={180}
            height={180}
            style={{ background: '#fff' }}
          />
          <p>
            Okutamıyorsanız anahtar: <code>{setup.secret}</code>
          </p>
          {codeInput}
          <Button onClick={() => finish('enable')}>Doğrula ve aç</Button>
        </>
      ) : (
        <>
          <p>Kapalı. Açınca girişte şifrenin yanında telefonunuzdaki kod da istenir.</p>
          <Button buttonStyle="secondary" onClick={start}>
            Etkinleştir
          </Button>
        </>
      )}
      {error && <p style={{ color: 'var(--theme-error-500)' }}>{error}</p>}
    </div>
  )
}
