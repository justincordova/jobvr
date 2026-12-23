// Spread round the wheel, so two neighbours in a list rarely look alike
const HUES = [15, 45, 75, 130, 160, 195, 225, 255, 285, 315, 345]

/** The same colour for a company everywhere, whatever the case its boards write it in. */
export function companyHue(name: string): number {
  let hash = 0
  for (const c of name.trim().toLowerCase()) hash = (hash * 31 + (c.codePointAt(0) ?? 0)) >>> 0
  return HUES[hash % HUES.length] ?? 0
}

/** Its first letter or digit ("(ISC)²" is I), or a dot when it has neither. */
export const companyInitial = (name: string) =>
  name.match(/[\p{L}\p{N}]/u)?.[0]?.toUpperCase() ?? '·'
