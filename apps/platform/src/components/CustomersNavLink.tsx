'use client'
import { Link, useAuth, useConfig } from '@payloadcms/ui'

/** Yan menüde "Müşteriler" (yalnızca süper yönetici). */
export const CustomersNavLink = () => {
  const { user } = useAuth()
  const { config } = useConfig()
  if (!(user?.roles as string[] | undefined)?.includes('superadmin')) return null
  return (
    <Link className="nav__link" href={`${config.routes.admin}/musteriler`} prefetch={false}>
      <span className="nav__link-label">Müşteriler</span>
    </Link>
  )
}
