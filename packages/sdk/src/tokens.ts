import type { ThemeTokens } from './define'

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)
// <style> içine yazılır: `<`, `>`, `{`, `}`, `;` gibi kaçış karakterleri kabul edilmez.
const SAFE_VALUE = /^[\w\s#.,'"()%+-]+$/

/** Tokenları `:root { --color-primary: ...; --font-heading: ...; --radius: ... }` CSS'ine çevirir. */
export const tokensToCss = (tokens: ThemeTokens): string => {
  const vars = [
    ...Object.entries(tokens.colors).map(([k, v]) => [`--color-${kebab(k)}`, v]),
    ...Object.entries(tokens.fonts).map(([k, v]) => [`--font-${kebab(k)}`, v]),
    ...(tokens.radius ? [['--radius', tokens.radius]] : []),
  ]
  for (const [name, value] of vars) {
    if (!SAFE_VALUE.test(value)) throw new Error(`[@bykus/sdk] Geçersiz token değeri: ${name}`)
  }
  return `:root{${vars.map(([n, v]) => `${n}:${v}`).join(';')}}`
}
