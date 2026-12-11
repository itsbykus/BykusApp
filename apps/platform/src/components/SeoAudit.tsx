'use client'
import { type AuditInput, auditPage } from '@bykus/seo'
import { useAllFormFields, useConfig, useDocumentInfo } from '@payloadcms/ui'
import { reduceFieldsToValues } from 'payload/shared'
import { useEffect, useMemo, useState } from 'react'

const COLORS = {
  error: 'var(--theme-error-500)',
  warning: 'var(--theme-warning-500)',
  ok: 'var(--theme-success-500)',
}
const ICONS = { error: '✕', warning: '!', ok: '✓' }

/** SEO sekmesi: formdaki değerlerle canlı denetim (MCP seo_audit aracıyla aynı kurallar). */
export const SeoAudit = () => {
  const [fields] = useAllFormFields()
  const { id } = useDocumentInfo()
  const { config } = useConfig()
  const values = useMemo(() => reduceFieldsToValues(fields, true), [fields])
  const tenant =
    values.tenant && typeof values.tenant === 'object' ? values.tenant.id : values.tenant
  const [site, setSite] = useState<{ name: string; titles: string[] }>({ name: '', titles: [] })

  useEffect(() => {
    if (!tenant) return
    const api = `${config.serverURL}${config.routes.api}`
    const others = new URLSearchParams({
      'where[tenant][equals]': String(tenant),
      'select[title]': 'true',
      limit: '200',
      depth: '0',
      ...(id ? { 'where[id][not_equals]': String(id) } : {}),
    })
    Promise.all([
      fetch(`${api}/tenants/${tenant}?depth=0`, { credentials: 'include' }).then((r) => r.json()),
      fetch(`${api}/pages?${others}`, { credentials: 'include' }).then((r) => r.json()),
    ])
      .then(([t, p]) =>
        setSite({
          name: t?.name ?? '',
          titles: (p?.docs ?? []).map((d: { title: string }) => d.title),
        }),
      )
      .catch(() => {})
  }, [tenant, id, config.serverURL, config.routes.api])

  const issues = auditPage({
    siteName: site.name,
    path: values.path ?? '/',
    title: values.title,
    seo: values.seo,
    layout: values.layout as AuditInput['layout'],
    otherTitles: site.titles,
  })

  return (
    <div className="field-type" style={{ marginBottom: '2rem' }}>
      <h4 style={{ marginBottom: '0.75rem' }}>SEO denetimi</h4>
      <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: '0.4rem' }}>
        {issues.map((i) => (
          <li key={i.message} style={{ display: 'flex', gap: '0.6rem' }}>
            <span aria-hidden style={{ color: COLORS[i.level], fontWeight: 700, width: '1rem' }}>
              {ICONS[i.level]}
            </span>
            <span>{i.message}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
