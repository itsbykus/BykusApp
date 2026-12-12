import { normalizePath } from './platform'

/** Formdan dönülecek yol: yalnızca sitenin kendi yolu (açık yönlendirme olmasın). */
export const returnPath = (value: unknown) =>
  typeof value === 'string' && /^\/[a-z0-9/-]*$/.test(value) ? normalizePath(value) : '/'

const FIELDS = ['name', 'email', 'phone', 'message', 'website'] as const

/** Form gönderimini platforma iletir; başarılıysa true. Site Host'tan belirlenir, formdan değil. */
export const submitForm = async (
  platformUrl: string,
  host: string,
  path: string,
  form: FormData,
): Promise<boolean> => {
  const data = Object.fromEntries(FIELDS.map((k) => [k, form.get(k)?.toString() ?? '']))
  // Turnstile parçacığı belirteci bu adla ekler; doğrulama platformda.
  const turnstile = form.get('cf-turnstile-response')?.toString() || undefined
  const res = await fetch(`${platformUrl}/api/forms/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...data, host, path, turnstile }),
    signal: AbortSignal.timeout(5_000),
  }).catch(() => null)
  return res?.status === 201
}
