'use client'
import { Button, useConfig } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import { type FormEvent, useState } from 'react'

type Result = { tenant: { id: number; slug: string }; ownerEmail: string; password?: string }

/** Yeni müşteri: site + alan adı + sahip hesabı tek adımda (POST /api/customers/onboard). */
export const CustomerOnboard = ({ plans }: { plans: { id: number; name: string }[] }) => {
  const { config } = useConfig()
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const form = e.currentTarget
    const res = await fetch(`${config.serverURL}${config.routes.api}/customers/onboard`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
    })
    const body = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) return setError(body.error ?? 'Müşteri oluşturulamadı.')
    setResult(body)
    form.reset()
    router.refresh()
  }

  const field = { display: 'block', width: '100%', marginTop: '0.25rem' } as const
  return (
    <section style={{ maxWidth: '36rem' }}>
      <h2>Yeni müşteri</h2>
      <form onSubmit={submit} style={{ display: 'grid', gap: '0.75rem' }}>
        <label>
          Site adı
          <input name="name" required maxLength={200} style={field} />
        </label>
        <label>
          Kısa ad (küçük harf, rakam, tire)
          <input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" style={field} />
        </label>
        <label>
          Paket
          <select name="plan" style={field} defaultValue="">
            <option value="">(paketsiz)</option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Alan adı (isteğe bağlı)
          <input name="hostname" placeholder="ornek.com" style={field} />
        </label>
        <label>
          Sahip e-postası
          <input name="ownerEmail" type="email" required style={field} />
        </label>
        <label>
          Sahip adı (isteğe bağlı)
          <input name="ownerName" style={field} />
        </label>
        <div>
          <Button type="submit" disabled={busy}>
            Müşteriyi oluştur
          </Button>
        </div>
      </form>
      {error && <p style={{ color: 'var(--theme-error-500)' }}>{error}</p>}
      {result && (
        <div role="status">
          <p>
            <strong>{result.tenant.slug}</strong> oluşturuldu; sahip: {result.ownerEmail}.
          </p>
          {result.password ? (
            <p>
              İlk şifre (bir kez gösterilir, sahibe güvenli kanaldan iletin):{' '}
              <code>{result.password}</code>
            </p>
          ) : (
            <p>Bu e-postayla kayıtlı hesap vardı; siteye sahip olarak eklendi.</p>
          )}
        </div>
      )}
    </section>
  )
}
