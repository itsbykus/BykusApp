import { clientIp, createRateLimiter } from '@bykus/sdk'
import type {
  Access,
  CollectionBeforeChangeHook,
  CollectionBeforeOperationHook,
  CollectionConfig,
  FieldAccess,
  PayloadRequest,
} from 'payload'
import { APIError } from 'payload'
import {
  authenticated,
  idOf,
  isManagedEditor,
  isSuperAdmin,
  ownedTenantIds,
  superAdminField,
} from '../access'
import {
  exitImpersonationEndpoint,
  IMPERSONATION_DENIED,
  impersonateEndpoint,
  impersonationStatusEndpoint,
  impersonationStrategy,
  isImpersonating,
} from '../impersonation'
import {
  countTotpFailure,
  requireTotp,
  syncTotp,
  totpDisableEndpoint,
  totpEnableEndpoint,
  totpSetupEndpoint,
} from '../totp'

/** Owner'ın yönetebildiği kullanıcılar (istek boyunca önbellekte). */
const manageableUserIds = async (req: PayloadRequest): Promise<number[]> => {
  const owned = ownedTenantIds(req.user)
  if (!owned.length) return []
  if (!('manageable-users' in req.context)) {
    const { docs } = await req.payload.find({
      collection: 'users',
      where: { 'tenants.tenant': { in: owned } },
      select: { roles: true, tenants: true },
      depth: 0,
      pagination: false,
      overrideAccess: true,
      req,
    })
    req.context['manageable-users'] = docs.filter((u) => isManagedEditor(u, owned)).map((u) => u.id)
  }
  return req.context['manageable-users'] as number[]
}

const updateAccess: Access = async ({ req }) => {
  if (!req.user) return false
  if (isSuperAdmin(req.user)) return true
  return { id: { in: [req.user.id, ...(await manageableUserIds(req))] } }
}

const deleteAccess: Access = async ({ req }) => {
  if (isSuperAdmin(req.user)) return true
  const ids = await manageableUserIds(req)
  return ids.length > 0 && { id: { in: ids } }
}

const selfOrSuperAdmin: FieldAccess = ({ req, id, doc }) =>
  isSuperAdmin(req.user) || (req.user !== null && req.user.id === (doc?.id ?? id))
const nobody: FieldAccess = () => false

/** IP başına giriş/şifre işlemi sınırı (hesap başına kilit ayrıca: maxLoginAttempts). */
const authLimits: Partial<Record<string, (key: string) => boolean>> = {
  login: createRateLimiter(20, 10 * 60_000),
  forgotPassword: createRateLimiter(5, 60 * 60_000),
  resetPassword: createRateLimiter(10, 10 * 60_000),
}

const limitAuth: CollectionBeforeOperationHook = ({ args, operation, req }) => {
  const allow = authLimits[operation]
  // IP yoksa (Local API, yerel geliştirme) sınır uygulanmaz.
  const ip = allow && clientIp(req.headers)
  if (ip && !allow(ip)) {
    throw new APIError('Çok fazla deneme. Biraz sonra tekrar deneyin.', 429, undefined, true)
  }
  return args
}

const guardImpersonation: CollectionBeforeChangeHook = ({ data, originalDoc, req }) => {
  const credential =
    Boolean(data.password) || (data.email !== undefined && data.email !== originalDoc?.email)
  if (isImpersonating(req) && credential)
    throw new APIError(IMPERSONATION_DENIED, 403, undefined, true)
  return data
}

const deny = (message: string) => new APIError(message, 403, undefined, true)

const tenantIdsOf = (rows: unknown) =>
  ((rows as { tenant?: unknown }[] | null | undefined) ?? []).map((r) => idOf(r.tenant))

/**
 * Şifresini (ya da e-postasını) bir site sahibinin belirlediği hesap `ownerProvisioned` işaretlidir:
 * owner bu hesapla giriş yapabilir. İşareti yalnızca süper yöneticinin belirlediği şifre kaldırır;
 * hesabın "kendi" şifre değişikliği yetmez, çünkü onu da owner yapabilir. İşaretli hesap başka
 * siteye eklenemez.
 */
const trackOwnerProvisioning: CollectionBeforeChangeHook = ({
  data,
  originalDoc,
  operation,
  req,
}) => {
  const actor = req.user
  const system = !actor || isSuperAdmin(actor)
  const self = Boolean(actor && actor.id === originalDoc?.id)
  const credentialChange =
    Boolean(data.password) || (data.email !== undefined && data.email !== originalDoc?.email)
  let flag: boolean = operation === 'create' ? !system : Boolean(originalDoc?.ownerProvisioned)
  if (operation === 'update' && credentialChange && !system && !self) flag = true
  if (operation === 'update' && data.password && system) flag = false
  if (flag && operation === 'update') {
    const before = tenantIdsOf(originalDoc?.tenants)
    const added = tenantIdsOf(data.tenants).filter((t) => !before.includes(t))
    if (data.tenants !== undefined && added.length && isSuperAdmin(actor)) {
      throw deny(
        'Bu hesabı bir site sahibi oluşturdu ve şifresini biliyor. Başka siteye eklemeden önce yeni şifre belirleyin.',
      )
    }
  }
  return { ...data, ownerProvisioned: flag }
}

/** Owner yalnızca kendi sitelerine, yalnızca editör rolüyle atama yapar; kendi atamasını değiştiremez. */
const guardTenantAssignments: CollectionBeforeChangeHook = ({
  data,
  originalDoc,
  operation,
  req,
}) => {
  // Kullanıcısız yerel API (seed, sistem işleri) güvenilir; süper yönetici serbest.
  if (!req.user || isSuperAdmin(req.user) || data.tenants === undefined) return data
  if (operation === 'update' && originalDoc?.id === req.user.id) {
    return { ...data, tenants: originalDoc.tenants }
  }
  const owned = ownedTenantIds(req.user)
  const rows: { tenant?: unknown; roles?: string[] }[] = data.tenants ?? []
  if (!rows.length) throw deny('Kullanıcı en az bir siteye bağlı olmalı.')
  const ok = rows.every(
    (r) =>
      owned.includes(idOf(r.tenant)) &&
      Boolean(r.roles?.length) &&
      r.roles?.every((role) => role === 'editor'),
  )
  if (!ok) throw deny('Yalnızca kendi sitenize editör ekleyebilirsiniz.')
  return data
}

export const Users: CollectionConfig = {
  slug: 'users',
  labels: { singular: 'Kullanıcı', plural: 'Kullanıcılar' },
  admin: {
    useAsTitle: 'email',
    defaultColumns: ['email', 'name', 'tenants'],
  },
  auth: {
    // Payload varsayılanı secure: false; https'te çerez yalnızca şifreli bağlantıda gider.
    cookies: { secure: Boolean(process.env.PLATFORM_URL?.startsWith('https://')), sameSite: 'Lax' },
    maxLoginAttempts: 5,
    // Süper yöneticinin müşteri hesabına girişi; JWT stratejisinden önce çalışır.
    strategies: [impersonationStrategy],
    lockTime: 10 * 60 * 1000,
  },
  access: {
    admin: ({ req }) => Boolean(req.user),
    // Çoklu kiracı eklentisi listeyi ortak sitelerle sınırlar.
    read: authenticated,
    // Site sahibi kendi sitesine editör ekler; atamalar guardTenantAssignments ile denetlenir.
    create: ({ req }) => isSuperAdmin(req.user) || ownedTenantIds(req.user).length > 0,
    update: updateAccess,
    delete: deleteAccess,
  },
  hooks: {
    beforeOperation: [limitAuth],
    beforeChange: [guardImpersonation, guardTenantAssignments, trackOwnerProvisioning, syncTotp],
    beforeLogin: [requireTotp],
    afterError: [countTotpFailure],
  },
  endpoints: [
    totpSetupEndpoint,
    totpEnableEndpoint,
    totpDisableEndpoint,
    impersonateEndpoint,
    exitImpersonationEndpoint,
    impersonationStatusEndpoint,
  ],
  fields: [
    {
      name: 'ownerProvisioned',
      type: 'checkbox',
      defaultValue: false,
      // Yalnızca trackOwnerProvisioning yazar (istekteki değer her seferinde ezilir).
      access: { read: superAdminField },
      admin: { hidden: true },
    },
    {
      name: 'name',
      label: 'Ad Soyad',
      type: 'text',
    },
    {
      name: 'roles',
      label: 'Platform rolü',
      type: 'select',
      hasMany: true,
      required: true,
      defaultValue: ['user'],
      saveToJWT: true,
      options: [
        { label: 'Süper yönetici', value: 'superadmin' },
        { label: 'Kullanıcı', value: 'user' },
      ],
      access: {
        create: superAdminField,
        update: superAdminField,
      },
      admin: { condition: (_, __, { user }) => isSuperAdmin(user) },
    },
    {
      name: 'impersonate',
      type: 'ui',
      admin: {
        position: 'sidebar',
        components: { Field: '/components/ImpersonateButton#ImpersonateButton' },
        condition: (data, _, { user }) =>
          isSuperAdmin(user) &&
          Boolean(data?.id) &&
          data?.id !== user?.id &&
          !data?.roles?.includes('superadmin'),
      },
    },
    {
      name: 'twoFactor',
      label: 'İki adımlı doğrulama',
      type: 'ui',
      admin: {
        components: { Field: '/components/TotpSetup#TotpSetup' },
        condition: (data, _, { user }) => Boolean(user && data?.id === user.id),
      },
    },
    {
      // Yalnızca süper yönetici kapatabilir (telefon kaybı); açmak /api/users/totp/enable ile.
      name: 'totpEnabled',
      label: 'İki adımlı doğrulama açık',
      type: 'checkbox',
      defaultValue: false,
      access: { read: selfOrSuperAdmin, update: superAdminField },
      admin: {
        position: 'sidebar',
        condition: (_, __, { user }) => isSuperAdmin(user),
        description: 'İşareti kaldırmak hesabın 2FA kurulumunu siler.',
      },
    },
    {
      name: 'totpSecret',
      type: 'text',
      access: { read: nobody, create: nobody, update: nobody },
      admin: { hidden: true },
    },
    {
      name: 'totpLastStep',
      type: 'number',
      access: { read: nobody, create: nobody, update: nobody },
      admin: { hidden: true },
    },
  ],
}
