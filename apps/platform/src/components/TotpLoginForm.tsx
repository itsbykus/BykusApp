'use client'
import {
  EmailField,
  Form,
  FormSubmit,
  Link,
  PasswordField,
  TextField,
  useAuth,
  useConfig,
  useTranslation,
} from '@payloadcms/ui'
import { email } from 'payload/shared'

/** Payload LoginForm'unun e-postalı hali + `totp` alanı (yalnızca 2FA açık hesaplar için gerekli). */
export const TotpLoginForm = ({ redirectTo }: { redirectTo: string }) => {
  const { config } = useConfig()
  const { setUser } = useAuth()
  const { t } = useTranslation()
  const { admin, api } = config.routes
  const userSlug = config.admin.user

  return (
    <Form
      action={`${api}/${userSlug}/login`}
      className="login__form"
      disableSuccessStatus
      method="POST"
      onSuccess={(data) => setUser(data as Parameters<typeof setUser>[0])}
      redirect={redirectTo}
      waitForAutocomplete
    >
      <div className="login__form__inputWrap">
        <EmailField
          field={{
            name: 'email',
            label: t('general:email'),
            required: true,
            admin: { autoComplete: 'email' },
          }}
          path="email"
          validate={email}
        />
        <PasswordField
          field={{ name: 'password', label: t('general:password'), required: true }}
          path="password"
        />
        <TextField
          field={{
            name: 'totp',
            label: 'Doğrulama kodu',
            admin: {
              autoComplete: 'one-time-code',
              description: 'Yalnızca iki adımlı doğrulama açıksa: uygulamadaki 6 haneli kod.',
            },
          }}
          path="totp"
        />
      </div>
      <Link href={`${admin}${config.admin.routes.forgot}`} prefetch={false}>
        {t('authentication:forgotPasswordQuestion')}
      </Link>
      <FormSubmit size="large">{t('authentication:login')}</FormSubmit>
    </Form>
  )
}
