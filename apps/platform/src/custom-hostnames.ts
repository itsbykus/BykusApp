import {
  APIError,
  type CollectionAfterDeleteHook,
  type CollectionBeforeChangeHook,
  type PayloadRequest,
} from 'payload'
import { idOf } from './access'
import { planOf } from './plan'

// Cloudflare for SaaS: platform alt alan adı dışındaki (müşterinin kendi) alan adları için özel hostname
// + SSL. PLATFORM_DOMAIN yoksa hiçbir alan adı "özel" sayılmaz; Cloudflare anahtarları yoksa API'ye
// gidilmez (yerel geliştirme).

/** Müşterinin kendi alan adı mı: PLATFORM_DOMAIN'in kendisi/alt alan adı ya da *.localhost değil. */
export const isCustomHostname = (host: string) => {
  const base = process.env.PLATFORM_DOMAIN
  if (!base) return false
  return host !== base && !host.endsWith(`.${base}`) && !host.endsWith('.localhost')
}

type CfHostname = { id: string; status?: string; ssl?: { status?: string } }

const cf = async (path: string, init?: RequestInit): Promise<CfHostname | null> => {
  const zone = process.env.CLOUDFLARE_ZONE_ID
  const token = process.env.CLOUDFLARE_API_TOKEN
  if (!zone || !token) return null
  const res = await fetch(
    `https://api.cloudflare.com/client/v4/zones/${zone}/custom_hostnames${path}`,
    {
      ...init,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10_000),
    },
  )
  const body = (await res.json().catch(() => null)) as {
    result?: CfHostname
    errors?: unknown
  } | null
  if (!res.ok) throw new Error(`Cloudflare ${res.status}: ${JSON.stringify(body?.errors ?? null)}`)
  return body?.result ?? null
}

const statusText = (h: CfHostname | null) =>
  h ? `${h.status ?? '?'} / SSL: ${h.ssl?.status ?? '?'}` : null

/**
 * Alan adı oluşturulunca/değişince özel hostname açar (önce yenisi, sonra eskisi silinir), aksi halde
 * kayıtta durumu yeniler. Paket özel alan adına izin vermiyorsa reddeder. Cloudflare hatasında kayıt
 * yapılmaz. shortcut: kayıt Cloudflare'den sonra DB'de başarısız olursa (ör. yeni müşteri işleminin
 * geri alınması) hostname Cloudflare'de sahipsiz kalır; panelden silinir.
 */
export const syncCustomHostname: CollectionBeforeChangeHook = async ({
  data,
  originalDoc,
  operation,
  req,
}) => {
  const host: string = data.hostname ?? originalDoc?.hostname
  const tenant = data.tenant ?? originalDoc?.tenant
  const changed = operation === 'create' || host !== originalDoc?.hostname
  const moved = idOf(tenant) !== idOf(originalDoc?.tenant)
  const custom = isCustomHostname(host)

  if (custom && (changed || moved) && !(await planOf(req, tenant))?.limits?.customDomain) {
    throw new APIError('Sitenin paketi özel alan adına izin vermiyor.', 403, undefined, true)
  }

  try {
    if (changed) {
      const created = custom
        ? await cf('', {
            method: 'POST',
            body: JSON.stringify({ hostname: host, ssl: { method: 'http', type: 'dv' } }),
          })
        : null
      data.cloudflareId = created?.id ?? null
      data.sslStatus = statusText(created)
      if (originalDoc?.cloudflareId) await removeHostname(req, originalDoc.cloudflareId)
    } else if (originalDoc?.cloudflareId) {
      data.sslStatus = statusText(await cf(`/${originalDoc.cloudflareId}`)) ?? originalDoc.sslStatus
    }
  } catch (err) {
    req.payload.logger.error({ err, host }, 'Cloudflare özel alan adı')
    throw new APIError(
      'Cloudflare özel alan adı işlemi başarısız; kayıt yapılmadı.',
      502,
      undefined,
      true,
    )
  }
  return data
}

const removeHostname = (req: PayloadRequest, id: string) =>
  cf(`/${id}`, { method: 'DELETE' }).catch((err) => {
    req.payload.logger.error({ err, id }, 'Cloudflare özel alan adı silinemedi')
  })

export const removeCustomHostname: CollectionAfterDeleteHook = async ({ doc, req }) => {
  if (doc.cloudflareId) await removeHostname(req, doc.cloudflareId)
}
