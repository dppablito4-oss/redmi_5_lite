import type { ComplicationsSpec, DataStyle, DateFormat, IconPosition, ModulePosition, ModuleSpec, ModuleStyleOverride, NumberFormat, Pair, Rect } from './model'

export const SPLIT_DATE_IDS = ['day', 'month', 'monthName', 'weekday'] as const
export const AOD_DATE_MODULES = new Set(['date', 'year', ...SPLIT_DATE_IDS])
const HEX_COLOR = /^#[0-9a-f]{6}$/i
const ICON_POSITIONS: readonly IconPosition[] = ['top', 'top-left', 'left', 'right']
const DATE_FIELDS = {
  'day-month': ['day', 'month'],
  'month-day': ['month', 'day'],
  'day-month-year': ['day', 'month', 'year'],
  'month-name-day': ['monthName', 'day'],
  'day-month-name': ['day', 'monthName'],
} as const satisfies Record<DateFormat, readonly string[]>
type DateParts = Partial<Record<'day' | 'month' | 'monthName' | 'year' | 'weekday', Pair>>

export interface ResolvedModuleStyle {
  font: string
  fontSize: number
  label?: string
  digitSet?: string
  weekdaySet?: string
  monthSet?: string
  valueRow?: boolean
  unit?: string
  valueColor: string
  valueOpacity: number
  labelColor: string
  showPanels: boolean
  panelFill: string
  panelBorder: string
  bevel: boolean
  aboveHands: boolean
  strokePx: number
  halo: number
  effectColor: string
  iconPosition: IconPosition
  iconSize: number
  iconDx: number
  iconDy: number
  panelScale: number
  panelDx: number
  panelDy: number
}

export interface GlyphPlanItem {
  key: string
  kind: 'digit' | 'weekday' | 'month'
  size: Pair
  style: ResolvedModuleStyle
}

export interface PlacedNumber {
  name: string
  position: Pair
  count: number
  preview: string
  alignment: number
  spacing: number
  angle: number
  digitSize: Pair
  listKey: string
  aboveHands: boolean
  style: ResolvedModuleStyle
}

interface PlacedLabel {
  position: Pair
  size: Pair
  listKey: string
  aboveHands: boolean
  style: ResolvedModuleStyle
}

export interface ModuleLayoutEntry {
  item: ModulePosition
  spec: ModuleSpec
  panel: Rect
  label: { text: string; x: number; y: number }
  style: ResolvedModuleStyle
  digitSize: Pair
  weekdaySize: Pair
  monthSize: Pair
  listKey: string
  aboveHands: boolean
  dateParts?: DateParts
  dateSeparators?: Pair[]
  valueRowAnchor?: Pair
  valueRowWidth?: number
}

export function positions(data: DataStyle, spec: ComplicationsSpec): ModulePosition[] {
  return spec.modules.map(({ id, panel: [x, y] }) =>
    data.modules?.find(item => item.id === id) ?? {
      id, x, y, visible: !data.modules && ['date', 'steps', 'calories'].includes(id),
    })
}

export function replaceModule(items: ModulePosition[], next: ModulePosition): ModulePosition[] {
  const isSplitDate = (id: string) => (SPLIT_DATE_IDS as readonly string[]).includes(id)
  return items.map(item => {
    if (item.id === next.id) return next
    const conflicts = (next.id === 'date' && isSplitDate(item.id)) || (isSplitDate(next.id) && item.id === 'date') ||
      (next.id === 'date' && next.style?.dateFormat === 'day-month-year' && item.id === 'year') ||
      (next.id === 'year' && item.id === 'date' && item.style?.dateFormat === 'day-month-year')
    return next.visible && conflicts ? { ...item, visible: false } : item
  })
}

export function rectFor(item: ModulePosition, spec: ModuleSpec): Rect {
  const [l, t, r, b] = spec.panel
  return [item.x, item.y, item.x + r - l, item.y + b - t]
}

export function inside([l, t, r, b]: Rect) {
  return [l, r].every(x => [t, b].every(y =>
    Math.hypot(Math.max(0, Math.abs(x - 205) - 95), Math.max(0, Math.abs(y - 251) - 141)) <= 110))
}

export function clampModulePosition(
  origin: ModulePosition,
  targetX: number,
  targetY: number,
  template: ModuleSpec,
): [number, number] {
  const tx = Math.round(targetX)
  const ty = Math.round(targetY)
  if (inside(rectFor({ ...origin, x: tx, y: ty }, template))) return [tx, ty]
  let lo = 0
  let hi = 1
  let bestX = origin.x
  let bestY = origin.y
  for (let step = 0; step < 10; step++) {
    const mid = (lo + hi) / 2
    const mx = Math.round(origin.x + (tx - origin.x) * mid)
    const my = Math.round(origin.y + (ty - origin.y) * mid)
    if (inside(rectFor({ ...origin, x: mx, y: my }, template))) {
      bestX = mx
      bestY = my
      lo = mid
    } else {
      hi = mid
    }
  }
  return [bestX, bestY]
}

export function resolvedStyle(data: DataStyle, item: ModulePosition): ResolvedModuleStyle {
  const override = item.style
  return {
    font: override?.font ?? data.font,
    fontSize: override?.fontSize ?? 18,
    label: override?.label,
    digitSet: override?.imageDigits ? item.id : undefined,
    weekdaySet: override?.imageWeekdays ? item.id : undefined,
    monthSet: override?.imageMonths ? item.id : undefined,
    valueRow: override?.valueRow,
    unit: override?.unit,
    valueColor: override?.valueColor ?? data.valueColor,
    valueOpacity: override?.valueOpacity ?? 100,
    labelColor: override?.labelColor ?? data.labelColor,
    showPanels: override?.showPanels ?? data.showPanels,
    panelFill: override?.panelFill ?? data.panelFill,
    panelBorder: override?.panelBorder ?? data.panelBorder,
    bevel: override?.bevel ?? data.bevel ?? false,
    aboveHands: override?.aboveHands ?? data.aboveHands,
    strokePx: override?.strokePx ?? data.strokePx ?? 0,
    halo: override?.halo ?? data.halo ?? 0,
    effectColor: override?.effectColor ?? data.effectColor ?? '#000000',
    iconPosition: override?.iconPosition ?? 'top-left',
    iconSize: override?.iconSize ?? 18,
    iconDx: override?.iconDx ?? 0,
    iconDy: override?.iconDy ?? 0,
    panelScale: override?.panelScale ?? 1,
    panelDx: override?.panelDx ?? 0,
    panelDy: override?.panelDy ?? 0,
  }
}

export function glyphMetrics(style: ResolvedModuleStyle, spec: ComplicationsSpec): { digitSize: Pair; weekdaySize: Pair } {
  const pad = style.strokePx || style.halo ? Math.ceil(style.strokePx + style.halo * 2) : 0
  if (style.fontSize === 18 && pad === 0) {
    return { digitSize: spec.digitSize, weekdaySize: spec.weekdaySize }
  }
  const scale = style.fontSize / 18
  const digitW = Math.min(36, Math.max(8, Math.round(spec.digitSize[0] * scale) + pad * 2))
  const digitH = Math.min(48, Math.max(12, Math.round(spec.digitSize[1] * scale) + pad * 2))
  const weekW = Math.min(140, Math.max(36, Math.round(spec.weekdaySize[0] * scale) + pad * 2))
  const weekH = Math.min(48, Math.max(12, Math.round(spec.weekdaySize[1] * scale) + pad * 2))
  return { digitSize: [digitW, digitH], weekdaySize: [weekW, weekH] }
}

function validNumberFormat(value: NumberFormat | undefined): boolean {
  if (value === undefined) return true
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  return Object.keys(value).every(key => ['count', 'alignment', 'spacing', 'blanking', 'angle'].includes(key)) &&
    (value.count === undefined || (Number.isInteger(value.count) && value.count >= 1 && value.count <= 6)) &&
    (value.alignment === undefined || [0, 1, 2].includes(value.alignment)) &&
    (value.spacing === undefined || (Number.isInteger(value.spacing) && value.spacing >= 0 && value.spacing <= 12)) &&
    (value.angle === undefined || (Number.isInteger(value.angle) && value.angle >= -180 && value.angle <= 180)) &&
    (value.blanking === undefined || typeof value.blanking === 'boolean')
}

function validStyle(style: ModuleStyleOverride | undefined): boolean {
  if (style === undefined) return true
  if (typeof style !== 'object' || style === null || Array.isArray(style)) return false
  const allowed = new Set([
    'font', 'fontSize', 'label', 'valueColor', 'labelColor', 'showPanels', 'panelFill',
    'panelBorder', 'bevel', 'aboveHands', 'strokePx', 'halo', 'effectColor',
    'iconPosition', 'iconSize', 'iconDx', 'iconDy', 'panelScale', 'panelDx', 'panelDy',
    'dateFormat', 'dateWeekday',
    'imageDigits', 'imageWeekdays', 'imageMonths', 'glyphSize', 'valueRow', 'unit', 'number', 'valueOpacity',
  ])
  if (Object.keys(style).some(key => !allowed.has(key))) return false
  return (style.dateFormat === undefined || Object.hasOwn(DATE_FIELDS, style.dateFormat)) &&
    validNumberFormat(style.number) &&
    (style.dateWeekday === undefined || typeof style.dateWeekday === 'boolean') &&
    (style.imageDigits === undefined || typeof style.imageDigits === 'boolean') &&
    (style.imageWeekdays === undefined || typeof style.imageWeekdays === 'boolean') &&
    (style.imageMonths === undefined || typeof style.imageMonths === 'boolean') &&
    (style.valueOpacity === undefined || (Number.isInteger(style.valueOpacity) && style.valueOpacity >= 10 && style.valueOpacity <= 100)) &&
    (style.valueRow === undefined || typeof style.valueRow === 'boolean') &&
    (style.unit === undefined || (typeof style.unit === 'string' && style.unit.length <= 8)) &&
    (style.font === undefined || (typeof style.font === 'string' && style.font.length > 0)) &&
    (style.fontSize === undefined || (Number.isInteger(style.fontSize) && style.fontSize >= 12 && style.fontSize <= 32)) &&
    (style.label === undefined || (typeof style.label === 'string' && style.label.length <= 16)) &&
    (style.valueColor === undefined || (typeof style.valueColor === 'string' && HEX_COLOR.test(style.valueColor))) &&
    (style.labelColor === undefined || (typeof style.labelColor === 'string' && HEX_COLOR.test(style.labelColor))) &&
    (style.panelFill === undefined || (typeof style.panelFill === 'string' && HEX_COLOR.test(style.panelFill))) &&
    (style.panelBorder === undefined || (typeof style.panelBorder === 'string' && HEX_COLOR.test(style.panelBorder))) &&
    (style.effectColor === undefined || (typeof style.effectColor === 'string' && HEX_COLOR.test(style.effectColor))) &&
    (style.showPanels === undefined || typeof style.showPanels === 'boolean') &&
    (style.bevel === undefined || typeof style.bevel === 'boolean') &&
    (style.aboveHands === undefined || typeof style.aboveHands === 'boolean') &&
    (style.strokePx === undefined || (typeof style.strokePx === 'number' && style.strokePx >= 0 && style.strokePx <= 4)) &&
    (style.halo === undefined || (typeof style.halo === 'number' && style.halo >= 0 && style.halo <= 6)) &&
    (style.iconPosition === undefined || ICON_POSITIONS.includes(style.iconPosition)) &&
    (style.iconSize === undefined || (Number.isInteger(style.iconSize) && style.iconSize >= 10 && style.iconSize <= 44)) &&
    (style.iconDx === undefined || (Number.isInteger(style.iconDx) && style.iconDx >= -40 && style.iconDx <= 40)) &&
    (style.iconDy === undefined || (Number.isInteger(style.iconDy) && style.iconDy >= -40 && style.iconDy <= 40)) &&
    (style.panelScale === undefined || (typeof style.panelScale === 'number' && Number.isFinite(style.panelScale) && style.panelScale >= 0.5 && style.panelScale <= 2.0)) &&
    (style.panelDx === undefined || (Number.isInteger(style.panelDx) && style.panelDx >= -40 && style.panelDx <= 40)) &&
    (style.panelDy === undefined || (Number.isInteger(style.panelDy) && style.panelDy >= -40 && style.panelDy <= 40))
}

export function checkModules(items: ModulePosition[], spec: ComplicationsSpec) {
  const seen = new Set<string>()
  if (!Array.isArray(items)) throw new Error('Lista de indicadores inválida.')
  for (const m of items) {
    const template = spec.modules.find(s => s.id === m?.id)
    if (!template || seen.has(m.id) || typeof m.visible !== 'boolean' ||
        !Number.isInteger(m.x) || !Number.isInteger(m.y) || !inside(rectFor(m, template)) ||
        !validStyle(m.style) || (m.id !== 'date' && (m.style?.dateFormat !== undefined || m.style?.dateWeekday !== undefined)) ||
        (m.style?.number !== undefined && template.numbers.length !== 1)) {
      throw new Error('Indicador inválido, repetido o fuera del reloj.')
    }
    const size = m.style?.glyphSize
    if (size !== undefined) {
      const bounds = m.id === 'weekday' ? [36, 140] : m.id === 'monthName' ? [24, 90] : [8, 36]
      if (m.id === 'date' || !Array.isArray(size) || size.length !== 2 || !size.every(Number.isInteger) ||
          size[0] < bounds[0] || size[0] > bounds[1] || size[1] < 12 || size[1] > 48) {
        throw new Error('Dimensiones del juego de imágenes inválidas.')
      }
    }
    seen.add(m.id)
  }
  const visible = new Set(items.filter(m => m.visible).map(m => m.id))
  if (visible.has('date') && SPLIT_DATE_IDS.some(id => visible.has(id))) {
    throw new Error('No combines Fecha y día con día, mes o día semanal separados.')
  }
  if (visible.has('year') && items.some(item => item.id === 'date' && item.visible && item.style?.dateFormat === 'day-month-year')) {
    throw new Error('El año ya está incluido en el formato de fecha.')
  }
}

function formattedDate(item: ModulePosition, spec: ComplicationsSpec, panel: Rect, digits: Pair, week: Pair) {
  const format = item.style?.dateFormat
  if (item.id !== 'date' || !format) return
  const fields = DATE_FIELDS[format].map(id => ({ id, number: spec.modules.find(module => module.id === id)!.numbers[0] }))
  const count = fields.reduce((sum, field) => sum + (field.number?.count ?? 0), 0)
  const namedMonth = fields.some(field => field.id === 'monthName')
  const monthWidth = namedMonth ? spec.monthSize[0] : 0
  const [l, t, r, b] = panel
  const gap = namedMonth ? 4 : 10
  const gaps = (fields.length - 1) * gap
  const digitWidth = Math.min(digits[0], Math.floor((r - l - 8 - gaps - monthWidth) / count))
  const showWeekday = item.style?.dateWeekday === true
  const digitHeight = showWeekday ? Math.min(digits[1], 30) : digits[1]
  const weekdayHeight = Math.min(week[1], 24)
  const weekdayWidth = Math.min(week[0], r - l - 8)
  const height = digitHeight + (showWeekday ? weekdayHeight + 4 : 0)
  const y = t + Math.floor((b - t - height) / 2)
  let x = l + Math.floor((r - l - gaps - count * digitWidth - monthWidth) / 2)
  const parts: DateParts = {}
  const separators: Pair[] = []
  const numbers = fields.flatMap(({ id, number }, index) => {
    const position: Pair = [x, y]
    parts[id] = position
    x += number ? number.count * digitWidth : monthWidth
    if (!namedMonth && index < fields.length - 1) separators.push([x + gap / 2, y + Math.round(digitHeight / 2)])
    x += gap
    return number ? [{ ...number, position }] : []
  })
  if (showWeekday) parts.weekday = [l + Math.floor((r - l - weekdayWidth) / 2), y + digitHeight + 4]
  return { numbers, digitSize: [digitWidth, digitHeight] as Pair, weekdaySize: [weekdayWidth, weekdayHeight] as Pair,
    monthSize: [spec.monthSize[0], digitHeight] as Pair,
    parts, separators }
}

function styleSignature(kind: GlyphPlanItem['kind'], size: Pair, style: ResolvedModuleStyle): string {
  return JSON.stringify([kind, size, style.font, style.fontSize, style.valueColor, style.strokePx, style.halo,
    style.effectColor, style.valueOpacity, kind === 'digit' ? style.digitSet : kind === 'weekday' ? style.weekdaySet : style.monthSet])
}

export function layout(data: DataStyle, spec: ComplicationsSpec) {
  const panels: Rect[] = []
  const labels: ComplicationsSpec['labels'] = []
  const numbers: PlacedNumber[] = []
  const entries: ModuleLayoutEntry[] = []
  let weekday: PlacedLabel | undefined
  let month: PlacedLabel | undefined
  let weekdayPosition: Pair | undefined
  const visible = positions(data, spec).filter(item => item.visible)

  const plans: Record<GlyphPlanItem['kind'], Map<string, GlyphPlanItem>> = {
    digit: new Map(), weekday: new Map(), month: new Map(),
  }
  const registerPlan = (kind: GlyphPlanItem['kind'], size: Pair, style: ResolvedModuleStyle): string => {
    const plan = plans[kind]
    const sig = styleSignature(kind, size, style)
    const existing = plan.get(sig)
    if (existing) return existing.key
    const key = plan.size === 0 ? '' : 's' + plan.size
    plan.set(sig, { key, kind, size, style })
    return key
  }

  for (const item of visible) {
    const template = spec.modules.find(m => m.id === item.id)!
    const dx = item.x - template.panel[0]
    const dy = item.y - template.panel[1]
    const [text, x, y] = template.label
    const style = resolvedStyle(data, item)
    const panel = rectFor(item, template)
    const metrics = glyphMetrics(style, spec)
    const importedSize = item.style?.glyphSize
    if (importedSize && item.id === 'weekday' && style.weekdaySet) metrics.weekdaySize = importedSize
    if (importedSize && template.numbers.length === 1 && style.digitSet) metrics.digitSize = importedSize
    const date = formattedDate(item, spec, panel, metrics.digitSize, metrics.weekdaySize)
    const { weekdaySize } = date ?? metrics
    const monthSize = date?.monthSize ?? (style.monthSet && importedSize ? importedSize : spec.monthSize)
    const format = template.numbers.length === 1 ? item.style?.number : undefined
    const rowNumber = item.id !== 'date' && style.valueRow ? template.numbers[0] : undefined
    const rowCount = format?.count ?? rowNumber?.count ?? 1
    const spacing = format?.spacing ?? 0
    const rowGapWidth = (rowCount - 1) * spacing
    const digitSize: Pair = rowNumber
      ? [Math.min(metrics.digitSize[0], Math.max(8, Math.floor((48 - rowGapWidth) / rowCount))), metrics.digitSize[1]]
      : (date ?? metrics).digitSize
    const label = { text, x: x + dx, y: y + dy }
    const digitKey = template.numbers.length ? registerPlan('digit', digitSize, style) : ''
    const hasWeekday = date ? !!date.parts.weekday : template.weekdayOffset != null || item.id === 'date'
    const weekKey = hasWeekday ? registerPlan('weekday', weekdaySize, style) : ''
    const hasMonth = !!date?.parts.monthName || template.monthOffset != null
    const monthKey = hasMonth ? registerPlan('month', monthSize, style) : ''
    const listKey = digitKey || weekKey || monthKey

    panels.push(panel)
    labels.push(label)
    const valueRowAnchor: Pair | undefined = rowNumber && [
      rowNumber.position[0] + dx + Math.floor(rowNumber.count * spec.digitSize[0] / 2),
      rowNumber.position[1] + dy + Math.floor(spec.digitSize[1] / 2),
    ]
    entries.push({
      item, spec: template, panel, label, style, digitSize, weekdaySize, monthSize, listKey,
      aboveHands: style.aboveHands, dateParts: date?.parts, dateSeparators: date?.separators, valueRowAnchor,
      valueRowWidth: rowNumber ? rowCount * digitSize[0] + rowGapWidth : undefined,
    })

    for (const n of date?.numbers ?? template.numbers) {
      const count = format?.count ?? n.count
      const alignment = format?.alignment ?? 1
      const width = count * digitSize[0]
      const span = width + (count - 1) * spacing
      let px = n.position[0] + (date ? 0 : dx)
      let py = n.position[1] + (date ? 0 : dy)
      if (!date && (digitSize[0] !== spec.digitSize[0] || digitSize[1] !== spec.digitSize[1] ||
          count !== n.count || spacing !== 0)) {
        const cx = px + Math.floor((n.count * spec.digitSize[0]) / 2)
        const cy = py + Math.floor(spec.digitSize[1] / 2)
        px = cx - Math.floor(span / 2) + Math.floor(span * alignment / 2) - Math.floor(width * alignment / 2)
        py = cy - Math.floor(digitSize[1] / 2)
      }
      numbers.push({
        ...n,
        count,
        alignment,
        spacing,
        angle: format?.angle ?? 0,
        preview: (format?.blanking ?? n.blanking ?? true)
          ? n.preview.slice(-count) : n.preview.slice(-count).padStart(count, '0'),
        position: [px, py],
        digitSize,
        listKey: digitKey,
        aboveHands: style.aboveHands,
        style,
      })
    }

    if (hasWeekday) {
      const offset: Pair = template.weekdayOffset ?? [
        spec.weekdayPosition[0] - template.panel[0],
        spec.weekdayPosition[1] - template.panel[1],
      ]
      let wx = item.x + offset[0]
      let wy = item.y + offset[1]
      if (weekdaySize[0] !== spec.weekdaySize[0] || weekdaySize[1] !== spec.weekdaySize[1]) {
        const cx = wx + Math.floor(spec.weekdaySize[0] / 2)
        const cy = wy + Math.floor(spec.weekdaySize[1] / 2)
        wx = cx - Math.floor(weekdaySize[0] / 2)
        wy = cy - Math.floor(weekdaySize[1] / 2)
      }
      weekdayPosition = [wx, wy]
      if (date?.parts.weekday) weekdayPosition = date.parts.weekday
      weekday = {
        position: weekdayPosition,
        size: weekdaySize,
        listKey: weekKey,
        aboveHands: style.aboveHands,
        style,
      }
    }
    if (hasMonth) {
      const offset = template.monthOffset ?? [0, 0]
      month = {
        position: date?.parts.monthName ?? [
          item.x + offset[0] + Math.floor(spec.monthSize[0] / 2) - Math.floor(monthSize[0] / 2),
          item.y + offset[1] + Math.floor(spec.monthSize[1] / 2) - Math.floor(monthSize[1] / 2),
        ],
        size: monthSize, listKey: monthKey, aboveHands: style.aboveHands, style,
      }
    }
  }

  return {
    panels,
    labels,
    numbers,
    weekday,
    month,
    weekdayPosition,
    visible,
    entries,
    glyphPlan: Object.values(plans).flatMap(plan => [...plan.values()]),
  }
}

export function moduleExportPayload(data: DataStyle, spec: ComplicationsSpec) {
  const { entries } = layout(data, spec)
  return entries.map(({ item, digitSize, weekdaySize, monthSize, listKey, aboveHands, dateParts, spec: template }) => {
    const payload: Record<string, unknown> = { id: item.id, x: item.x, y: item.y }
    if (dateParts) payload.dateParts = dateParts
    if (template.numbers.length === 1 && item.style?.number) payload.number = item.style.number
    if (template.numbers.length && (digitSize[0] !== spec.digitSize[0] || digitSize[1] !== spec.digitSize[1])) {
      payload.digitSize = digitSize
    }
    if ((template.weekdayOffset != null || item.id === 'date') &&
        (weekdaySize[0] !== spec.weekdaySize[0] || weekdaySize[1] !== spec.weekdaySize[1])) {
      payload.weekdaySize = weekdaySize
    }
    if ((dateParts?.monthName || template.monthOffset) &&
        (monthSize[0] !== spec.monthSize[0] || monthSize[1] !== spec.monthSize[1])) payload.monthSize = monthSize
    if (listKey) payload.listKey = listKey
    if (aboveHands !== data.aboveHands) payload.aboveHands = aboveHands
    return payload
  })
}
