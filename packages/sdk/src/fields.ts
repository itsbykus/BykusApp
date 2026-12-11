import type { Field, TextFieldSingleValidation } from 'payload'

// Göreli yol, sayfa içi çapa, http(s), e-posta, telefon. `javascript:` vb. XSS kapıları kapalı.
const SAFE_URL = /^(?:\/(?!\/)|#|https?:\/\/|mailto:|tel:)/i

export const isSafeUrl = (value: string): boolean =>
  SAFE_URL.test(value) && !/[\s\p{Cc}]/u.test(value)

// Payload'da özel validate varsayılan kontrolün yerine geçer; required burada ele alınır.
export const validateUrl: TextFieldSingleValidation = (value, { required }) => {
  if (!value) return required ? 'Bu alan zorunlu.' : true
  return isSafeUrl(value) || 'Adres /, #, https://, mailto: veya tel: ile başlamalı.'
}

/** Buton/bağlantı: görünen metin + güvenli adres. */
export const linkField = (name: string, label: string, required = false): Field => ({
  name,
  label,
  type: 'group',
  fields: [
    { name: 'label', label: 'Metin', type: 'text', required },
    { name: 'url', label: 'Adres', type: 'text', required, validate: validateUrl },
  ],
})

export const headingField: Field = { name: 'heading', label: 'Başlık', type: 'text' }

export const introField: Field = { name: 'intro', label: 'Açıklama', type: 'textarea' }

export const imageField = (name: string, label: string, required = false): Field => ({
  name,
  label,
  type: 'upload',
  relationTo: 'media',
  required,
})
