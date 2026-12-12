import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto'
import { type PostgresAdapter, sql } from '@payloadcms/db-postgres'
import type {
  CollectionAfterErrorHook,
  CollectionBeforeChangeHook,
  CollectionBeforeLoginHook,
  Endpoint,
  PayloadRequest,
} from 'payload'
import { APIError, incrementLoginAttempts } from 'payload'
import QRCode from 'qrcode'
import { IMPERSONATION_DENIED, isImpersonating } from './impersonation'
import type { User } from './payload-types'

// İki adımlı doğrulama (RFC 6238 TOTP: SHA-1, 6 hane, 30 sn). Kod giriş isteğinde `totp` alanıyla
// gelir; Payload'ın beforeLogin kancası şifre doğrulandıktan sonra çalışır, şifre sıfırlama da
// aynı kancadan geçer. Gizli anahtar veritabanında PAYLOAD_SECRET'tan türeyen anahtarla şifreli
// durur: PAYLOAD_SECRET değişirse açık 2FA'lar süper yönetici tarafından sıfırlanmalı.

const STEP_SECONDS = 30
const ISSUER = 'Bykus'
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const SECRET_PATTERN = /^[A-Z2-7]{32}$/

export const base32Encode = (buf: Buffer) => {
  let bits = 0
  let value = 0
  let out = ''
  for (const byte of buf) {
    value = ((value << 8) | byte) & 0xfff
    bits += 8
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31]
  return out
}

export const base32Decode = (text: string) => {
  let bits = 0
  let value = 0
  const out: number[] = []
  for (const char of text.replace(/=+$/, '').toUpperCase()) {
    const index = B32.indexOf(char)
    if (index < 0) throw new Error('Geçersiz base32')
    value = ((value << 5) | index) & 0xfff
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return Buffer.from(out)
}

export const hotp = (key: Buffer, counter: number, digits = 6) => {
  const message = Buffer.alloc(8)
  message.writeBigUInt64BE(BigInt(counter))
  const hash = createHmac('sha1', key).update(message).digest()
  const offset = (hash.at(-1) ?? 0) & 15
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits).padStart(digits, '0')
}

/** Kod geçerliyse zaman adımını döner (±1 adım saat kayması); hatalı ya da tekrar kullanılan kodda null. */
export const verifyTotp = (secret: string, code: string, lastStep = -1, now = Date.now()) => {
  if (!/^\d{6}$/.test(code)) return null
  const key = base32Decode(secret)
  const current = Math.floor(now / 1000 / STEP_SECONDS)
  for (const step of [current - 1, current, current + 1]) {
    if (step > lastStep && timingSafeEqual(Buffer.from(hotp(key, step)), Buffer.from(code))) {
      return step
    }
  }
  return null
}

export const generateTotpSecret = () => base32Encode(randomBytes(20))

const encryptionKey = () =>
  createHash('sha256').update(`totp:${process.env.PAYLOAD_SECRET}`).digest()

export const sealSecret = (secret: string) => {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv)
  const data = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64url')).join('.')
}

export const openSecret = (sealed: string) => {
  const [iv, tag, data] = sealed.split('.').map((part) => Buffer.from(part, 'base64url'))
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
}

type TotpState = { totpSecret?: string | null; totpLastStep?: number | null }
const FAILED_USER = 'totp-failed-user'

/**
 * Adımı tüketir: yalnızca öncekinden büyükse yazılır. Tek koşullu UPDATE, eşzamanlı iki isteğin
 * aynı kodu kullanmasını engeller; giriş işleminin transaction'ı içinde çalışır.
 */
const dbOf = async (req: PayloadRequest) => {
  const adapter = req.payload.db as unknown as PostgresAdapter
  return (req.transactionID && adapter.sessions[await req.transactionID]?.db) || adapter.drizzle
}

const consumeStep = async (req: PayloadRequest, id: number, step: number) => {
  const db = await dbOf(req)
  const { rows } = await db.execute(
    sql`UPDATE users SET totp_last_step = ${step} WHERE id = ${id} AND (totp_last_step IS NULL OR totp_last_step < ${step}) RETURNING id`,
  )
  return rows.length > 0
}

/** Hatalı kod, hatalı şifre gibi sayılır: Payload'ın kilidi (maxLoginAttempts/lockTime) devreye girer. */
const countFailure = async (req: PayloadRequest, id: number) => {
  const user = await req.payload.db.findOne<User>({
    collection: 'users',
    where: { id: { equals: id } },
  })
  if (user) {
    await incrementLoginAttempts({
      collection: req.payload.collections.users.config,
      payload: req.payload,
      user,
    })
  }
}

/**
 * Denemeyi tek atomik UPDATE ile sayar (süresi dolan kilit sıfırlanır, sınıra ulaşan kilitlenir).
 * Sonuç dönen satırdan okunur: eşzamanlı istekler satır kilidiyle sıralanır. Kilitliyse false.
 */
const countAttempt = async (req: PayloadRequest, id: number) => {
  const { maxLoginAttempts, lockTime } = req.payload.collections.users.config.auth
  const attempts = sql`CASE WHEN lock_until IS NOT NULL AND lock_until < now() THEN 1 ELSE COALESCE(login_attempts, 0) + 1 END`
  const { rows } = await (await dbOf(req)).execute(
    sql`UPDATE users SET login_attempts = ${attempts}, lock_until = CASE
      WHEN lock_until IS NOT NULL AND lock_until >= now() THEN lock_until
      WHEN ${attempts} >= ${maxLoginAttempts} THEN now() + ${lockTime} * interval '1 millisecond'
      ELSE NULL END
    WHERE id = ${id} RETURNING lock_until`,
  )
  return rows.length > 0 && rows[0].lock_until === null
}

const isLocked = (user: { lockUntil?: string | null }) =>
  Boolean(user.lockUntil && new Date(user.lockUntil) > new Date())

const check = (user: TotpState, code: unknown) =>
  user.totpSecret && typeof code === 'string'
    ? verifyTotp(openSecret(user.totpSecret), code.trim(), user.totpLastStep ?? -1)
    : null

/** Giriş (ve şifre sıfırlama): 2FA açık hesapta geçerli kod şart; kullanılan kod tekrar geçmez. */
export const requireTotp: CollectionBeforeLoginHook = async ({ req, user }) => {
  if (!user.totpEnabled) return user
  const code = req.data?.totp
  const step = check(user, code)
  if (step === null || !(await consumeStep(req, user.id, step))) {
    req.context[FAILED_USER] = user.id
    throw new APIError(
      code
        ? 'Doğrulama kodu hatalı.'
        : 'Bu hesapta iki adımlı doğrulama açık: doğrulama uygulamanızdaki kodu girin.',
      401,
      undefined,
      true,
    )
  }
  return user
}

/** Giriş işlemi geri alındıktan sonra (REST) hatalı kodu deneme sayacına yazar. */
export const countTotpFailure: CollectionAfterErrorHook = async ({ req }) => {
  const id = req.context[FAILED_USER]
  if (typeof id === 'number') await countFailure(req, id)
}

/** 2FA yalnızca gizli anahtarla birlikte açık durur; kapanınca anahtar silinir. */
export const syncTotp: CollectionBeforeChangeHook = ({ data, originalDoc }) => {
  if (data.totpEnabled === false) return { ...data, totpSecret: null, totpLastStep: null }
  if (data.totpEnabled && !(data.totpSecret ?? originalDoc?.totpSecret)) {
    return { ...data, totpEnabled: false }
  }
  return data
}

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

const bodyOf = async (req: Parameters<Endpoint['handler']>[0]) =>
  ((await req.json?.().catch(() => null)) ?? {}) as Record<string, unknown>

/** Ham kayıt (gizli anahtar, kilit alanları dahil); req.user yerine güncel durum. */
const currentUser = (req: PayloadRequest, id: number) =>
  req.payload.db.findOne<
    {
      id: number
      totpEnabled?: boolean | null
      lockUntil?: string | null
    } & TotpState
  >({ collection: 'users', where: { id: { equals: id } }, req })

/** POST /api/users/totp/setup → { secret, uri, qr }. Kaydetmez: anahtar etkinleştirmede doğrulanıp yazılır. */
export const totpSetupEndpoint: Endpoint = {
  path: '/totp/setup',
  method: 'post',
  handler: async (req) => {
    if (!req.user) return json({ error: 'Giriş gerekli' }, 401)
    if (isImpersonating(req)) return json({ error: IMPERSONATION_DENIED }, 403)
    if ((await currentUser(req, req.user.id))?.totpEnabled) {
      return json({ error: 'İki adımlı doğrulama zaten açık.' }, 409)
    }
    const secret = generateTotpSecret()
    const label = encodeURIComponent(`${ISSUER}:${req.user.email}`)
    const uri = `otpauth://totp/${label}?secret=${secret}&issuer=${ISSUER}&algorithm=SHA1&digits=6&period=${STEP_SECONDS}`
    const qr = await QRCode.toString(uri, { type: 'svg', margin: 1 })
    return json({ secret, uri, qr })
  },
}

/** POST /api/users/totp/enable { secret, code }: uygulamadaki kod doğruysa 2FA açılır. */
export const totpEnableEndpoint: Endpoint = {
  path: '/totp/enable',
  method: 'post',
  handler: async (req) => {
    if (!req.user) return json({ error: 'Giriş gerekli' }, 401)
    if (isImpersonating(req)) return json({ error: IMPERSONATION_DENIED }, 403)
    // Açıkken anahtar değiştirilemez: çalınan oturum 2FA'yı ele geçiremesin (önce kodla kapatılır).
    if ((await currentUser(req, req.user.id))?.totpEnabled) {
      return json({ error: 'İki adımlı doğrulama zaten açık.' }, 409)
    }
    const { secret, code } = await bodyOf(req)
    if (typeof secret !== 'string' || !SECRET_PATTERN.test(secret)) {
      return json({ error: 'Geçersiz anahtar. Kurulumu yeniden başlatın.' }, 400)
    }
    const step = typeof code === 'string' ? verifyTotp(secret, code.trim()) : null
    if (step === null) return json({ error: 'Kod doğrulanamadı. Yeni kodu deneyin.' }, 400)
    await req.payload.update({
      collection: 'users',
      id: req.user.id,
      data: { totpEnabled: true, totpSecret: sealSecret(secret), totpLastStep: step },
      overrideAccess: true,
      req,
    })
    return json({ enabled: true })
  },
}

/** POST /api/users/totp/disable { code }: oturum çalınsa bile kodsuz kapatılamaz. */
export const totpDisableEndpoint: Endpoint = {
  path: '/totp/disable',
  method: 'post',
  handler: async (req) => {
    if (!req.user) return json({ error: 'Giriş gerekli' }, 401)
    if (isImpersonating(req)) return json({ error: IMPERSONATION_DENIED }, 403)
    const user = await currentUser(req, req.user.id)
    if (!user?.totpEnabled) return json({ enabled: false })
    const tooMany = json({ error: 'Çok fazla hatalı deneme. Biraz sonra deneyin.' }, 429)
    if (isLocked(user)) return tooMany
    // Deneme koddan önce sayılır: eşzamanlı istek seli kilidi atlayamaz; başarıda sıfırlanır.
    if (!(await countAttempt(req, user.id))) return tooMany
    const step = check(user, (await bodyOf(req)).code)
    if (step === null || !(await consumeStep(req, user.id, step))) {
      return json({ error: 'Doğrulama kodu hatalı.' }, 400)
    }
    await req.payload.update({
      collection: 'users',
      id: user.id,
      data: { totpEnabled: false },
      overrideAccess: true,
      req,
    })
    await req.payload.db.updateOne({
      collection: 'users',
      id: user.id,
      data: { loginAttempts: 0, lockUntil: null },
      req,
    })
    return json({ enabled: false })
  },
}
