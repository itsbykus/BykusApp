/** Değer(ler) izinli listede mi? Tek değer ve hasMany alanlarda çalışır; boş değer serbest. */
export const oneOf = (allowed: string[]) => (value: unknown) => {
  const values = value == null ? [] : Array.isArray(value) ? value : [value]
  const unknown = values.filter((v) => !allowed.includes(v))
  return (
    unknown.length === 0 ||
    `Tanımsız: ${unknown.join(', ')}. Mevcut: ${allowed.join(', ') || '(yok)'}`
  )
}
