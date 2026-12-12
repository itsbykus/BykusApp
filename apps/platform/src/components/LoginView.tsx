import { PayloadLogo } from '@payloadcms/ui/shared'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'
import { getSafeRedirect } from 'payload/shared'
import { TotpLoginForm } from './TotpLoginForm'

/** Payload'ın giriş ekranı; forma iki adımlı doğrulama kodu alanı eklenmiş hali. */
export const LoginView = ({ initPageResult, searchParams }: AdminViewServerProps) => {
  const { req } = initPageResult
  const redirectTo = getSafeRedirect({
    fallbackTo: req.payload.config.routes.admin,
    redirectTo: searchParams?.redirect ?? '',
  })
  if (req.user) redirect(redirectTo)
  return (
    <>
      <div className="login__brand">
        <PayloadLogo />
      </div>
      <TotpLoginForm redirectTo={redirectTo} />
    </>
  )
}
