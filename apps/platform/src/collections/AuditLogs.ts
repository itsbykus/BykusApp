import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  CollectionConfig,
  PayloadRequest,
} from 'payload'
import { superAdminOnly } from '../access'

export const AUDIT_SLUG = 'audit-logs'

export const AuditLogs: CollectionConfig = {
  slug: AUDIT_SLUG,
  labels: { singular: 'Denetim kaydı', plural: 'Denetim kayıtları' },
  admin: {
    useAsTitle: 'action',
    defaultColumns: ['createdAt', 'action', 'targetCollection', 'docId', 'user'],
  },
  // Kayıtlar sadece hook'larla yazılır; API'den kimse ekleyemez/değiştiremez/silemez.
  access: {
    read: superAdminOnly,
    create: () => false,
    update: () => false,
    delete: () => false,
  },
  fields: [
    {
      name: 'action',
      type: 'select',
      required: true,
      options: ['create', 'update', 'delete'],
    },
    { name: 'targetCollection', type: 'text', required: true, index: true },
    { name: 'docId', type: 'text', required: true, index: true },
    { name: 'tenant', type: 'text', index: true },
    { name: 'user', type: 'relationship', relationTo: 'users' },
  ],
}

const write = (
  req: PayloadRequest,
  action: 'create' | 'update' | 'delete',
  collection: string,
  doc: { id: string | number; tenant?: unknown },
) => {
  const tenant = doc.tenant as { id?: unknown } | string | number | null | undefined
  return req.payload.create({
    collection: AUDIT_SLUG,
    data: {
      action,
      targetCollection: collection,
      docId: String(doc.id),
      tenant: tenant == null ? undefined : String(typeof tenant === 'object' ? tenant.id : tenant),
      user: req.user?.collection === 'users' ? req.user.id : undefined,
    },
    req,
    overrideAccess: true,
  })
}

/** Denetim kaydı hook'larını verilen koleksiyonlara ekler (audit-logs hariç). */
export const withAudit = (collections: CollectionConfig[]): CollectionConfig[] =>
  collections.map((c) => {
    if (c.slug === AUDIT_SLUG) return c
    const afterChange: CollectionAfterChangeHook = async ({ doc, operation, req }) => {
      await write(req, operation, c.slug, doc)
      return doc
    }
    const afterDelete: CollectionAfterDeleteHook = async ({ doc, req }) => {
      await write(req, 'delete', c.slug, doc)
    }
    return {
      ...c,
      hooks: {
        ...c.hooks,
        afterChange: [...(c.hooks?.afterChange ?? []), afterChange],
        afterDelete: [...(c.hooks?.afterDelete ?? []), afterDelete],
      },
    }
  })
