import type { DialStyle, HourOverride, NumberAppearance, Numbering, NumberMode } from './model'

const roman = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI']

export function numberLabel(index: number, mode: NumberMode = 'arabic'): string {
  if (mode === 'none') return ''
  if (mode === 'arabic') return String(index || 12)
  if (mode === 'clock-roman' && index === 4) return 'IIII'
  return roman[index]
}

function defined<T extends object>(source?: T): Partial<T> {
  if (!source) return {}
  return Object.fromEntries(Object.entries(source).filter(([, value]) => value !== undefined)) as Partial<T>
}

export function numberAppearance(dial: DialStyle, hour?: HourOverride): NumberAppearance {
  return {
    font: dial.font, fontSize: dial.fontSize, color: dial.color, weight: 600,
    opacity: 100, rotation: 0, spacing: 0, outline: 0, outlineColor: '#000000',
    shadow: 0, shadowColor: '#000000', ...defined(dial.numbering), ...defined(hour),
  }
}

export function applyHourAppearance(dial: DialStyle, index: number): Numbering {
  const numbering = dial.numbering ?? {}
  const { font, fontSize, color, weight, opacity, rotation, spacing, outline, outlineColor, shadow, shadowColor } =
    numberAppearance(dial, numbering.hours?.[index])
  const appearance = { font, fontSize, color, weight, opacity, rotation, spacing, outline, outlineColor, shadow, shadowColor }
  const keys = Object.keys(appearance) as (keyof NumberAppearance)[]
  const hours = { ...numbering.hours }
  for (const [id, hour] of Object.entries(hours)) {
    const override = { ...hour }
    for (const key of keys) delete override[key]
    if (Object.keys(override).length) hours[Number(id)] = override
    else delete hours[Number(id)]
  }
  return { ...numbering, ...appearance, hours }
}

export function hourImageSlot(filename: string): string | undefined {
  const match = /^(?:hora[-_ ]|hour[-_ ]|numero[-_ ]|number[-_ ])?(0?[1-9]|1[0-2])(?:_[a-z0-9]+(?:[-_][a-z0-9]+)*)?\.(?:png|jpe?g|webp)$/i.exec(filename)
  if (match) return 'hour-' + (Number(match[1]) % 12)
}
