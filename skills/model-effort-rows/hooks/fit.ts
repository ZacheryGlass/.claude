// The app takes no width for a button on the line under the message box, so its
// words are padded with thin spaces until the line is full. All sizes are in em,
// measured on the desktop app, and follow its zoom.

// The message box stops growing at 768px; this is the line inside it.
const LINE = 56.5
const THIN = 0.128
const PILL_PADDING = 0.64
const GAP = 0.6
const DIVIDER = 0.6
const BOLD = 1.06

const charWidth = (char: string): number => {
  if (/[mM]/.test(char)) return 0.87
  if (/[wW]/.test(char)) return 0.75
  if (/[iljtfrI. ]/.test(char)) return 0.28
  if (/[A-Z]/.test(char)) return 0.68

  return 0.56
}
const textWidth = (text: string) => [...text].reduce((sum, char) => sum + charWidth(char), 0) * 1.00

export type Row = { names: string[]; bold: string[]; others: string[]; dividers: number }

/** How many thin spaces go on each side of each name to fill the line. */
export function sidePadding({ names, bold, others, dividers }: Row): number[] {
  const words = [...names, ...others].reduce(
    (sum, name) => sum + textWidth(name) * (bold.includes(name) ? BOLD : 1),
    dividers * DIVIDER,
  )
  const pills = names.length + others.length + dividers
  const spare = LINE - words - pills * PILL_PADDING - (pills - 1) * GAP
  const pairs = Math.max(0, Math.floor(spare / (2 * THIN)))

  return names.map((_, at) => Math.floor(pairs / names.length) + (at < pairs % names.length ? 1 : 0))
}
