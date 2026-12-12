import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import type { AdminViewServerProps } from 'payload'
import { isSuperAdmin } from '../access'
import { customerSummaries } from '../customers'
import { CustomerOnboard } from './CustomerOnboard'

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`
const ofLimit = (used: string | number, limit?: number | null) =>
  limit == null ? used : `${used} / ${limit}`

/** /admin/musteriler: tüm siteler, paket ve kullanım; yeni müşteri formu. Yalnızca süper yönetici. */
export const CustomersView = async ({
  initPageResult,
  params,
  searchParams,
}: AdminViewServerProps) => {
  const { req, permissions, locale, visibleEntities } = initPageResult
  const allowed = isSuperAdmin(req.user)
  const [customers, plans] = allowed
    ? await Promise.all([
        customerSummaries(req),
        req.payload.find({ collection: 'plans', pagination: false, overrideAccess: true, req }),
      ])
    : [[], { docs: [] }]
  const admin = req.payload.config.routes.admin

  return (
    <DefaultTemplate
      i18n={req.i18n}
      locale={locale}
      params={params}
      payload={req.payload}
      permissions={permissions}
      searchParams={searchParams}
      user={req.user ?? undefined}
      visibleEntities={visibleEntities}
    >
      <Gutter>
        <h1>Müşteriler</h1>
        {!allowed ? (
          <p>Bu ekran yalnızca süper yöneticiler içindir.</p>
        ) : (
          <>
            <table className="table" style={{ width: '100%', margin: '1.5rem 0' }}>
              <thead>
                <tr>
                  <th>Site</th>
                  <th>Durum</th>
                  <th>Paket</th>
                  <th>Sayfa</th>
                  <th>Depolama</th>
                  <th>Alan adları</th>
                  <th>Sahipler</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <a href={`${admin}/collections/tenants/${c.id}`}>{c.name}</a>
                      <br />
                      <small>{c.slug}</small>
                    </td>
                    <td>{c.status === 'active' ? 'Aktif' : 'Askıda'}</td>
                    <td>{c.plan?.name ?? '—'}</td>
                    <td>{ofLimit(c.pages, c.plan?.maxPages)}</td>
                    <td>
                      {c.plan?.storageMB == null
                        ? mb(c.storageBytes)
                        : `${mb(c.storageBytes)} / ${c.plan.storageMB} MB`}
                    </td>
                    <td>{c.domains.join(', ') || '—'}</td>
                    <td>{c.owners.join(', ') || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <CustomerOnboard plans={plans.docs.map((p) => ({ id: p.id, name: p.name }))} />
          </>
        )}
      </Gutter>
    </DefaultTemplate>
  )
}
