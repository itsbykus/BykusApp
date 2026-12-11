import type { Block, Field } from 'payload'

// Blok şemasını ajanların okuyacağı sade JSON'a çevirir (list_blocks) ve rich text alanlarını bulur.

type FieldInfo = {
  name: string
  type: string
  label?: string
  required?: boolean
  hasMany?: boolean
  maxLength?: number
  options?: string[]
  fields?: FieldInfo[]
}

const labelOf = (f: Field) => ('label' in f && typeof f.label === 'string' ? f.label : undefined)

export const describeFields = (fields: Field[]): FieldInfo[] =>
  fields.flatMap((f): FieldInfo[] => {
    if (!('name' in f)) return 'fields' in f ? describeFields(f.fields) : []
    const info: FieldInfo = {
      name: f.name,
      type: f.type === 'richText' ? 'markdown' : f.type === 'upload' ? 'media id (number)' : f.type,
      label: labelOf(f),
    }
    if ('required' in f && f.required) info.required = true
    if ('hasMany' in f && f.hasMany) info.hasMany = true
    if ('maxLength' in f && f.maxLength) info.maxLength = f.maxLength
    if (f.type === 'select' || f.type === 'radio') {
      info.options = f.options.map((o) => (typeof o === 'string' ? o : o.value))
    }
    if ((f.type === 'array' || f.type === 'group') && 'fields' in f) {
      info.fields = describeFields(f.fields)
    }
    return [info]
  })

export const describeBlock = (b: Block) => ({
  blockType: b.slug,
  label: typeof b.labels?.singular === 'string' ? b.labels.singular : b.slug,
  fields: describeFields(b.fields),
})

/** Bloğun üst düzey rich text alan adları. shortcut: dizi/grup içindeki rich text çevrilmez. */
export const richTextFields = (b: Block) =>
  b.fields.flatMap((f) => ('name' in f && f.type === 'richText' ? [f.name] : []))
