// JSON içinde <, >, & ve satır ayırıcıları (U+2028/2029) Unicode kaçışına çevrilir.
const CODES = [0x3c, 0x3e, 0x26, 0x2028, 0x2029]
const ESCAPES = new Map(
  CODES.map((c) => [String.fromCharCode(c), `\\u${c.toString(16).padStart(4, '0')}`]),
)
const PATTERN = new RegExp(`[${[...ESCAPES.keys()].join('')}]`, 'g')

/** <script type="application/ld+json"> içine güvenle basılabilen JSON (`</script>` kaçamaz). */
export const jsonLdString = (data: unknown) =>
  JSON.stringify(data).replace(PATTERN, (c) => ESCAPES.get(c) ?? c)
