import type { ComplicationsSpec, DataStyle, IconPosition, ModulePosition, ModuleSpec, ModuleStyleOverride, Pair, Rect } from './model'

export const SPLIT_DATE_IDS = ['day', 'month', 'weekday'] as const
const HEX_COLOR = /^#[0-9a-f]{6}$/i
const ICON_POSITIONS: readonly IconPosition[] = ['top', 'top-left', 'left', 'right']

export interface ResolvedModuleStyle {
  font: string
  fontSize: number
  label?: string
  valueColor: string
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
  kind: 'digit' | 'weekday'
  size: Pair
  style: ResolvedModuleStyle
}

export interface PlacedNumber {
  name: string
  position: Pair
  count: number
  preview: string
  digitSize: Pair
  listKey: string
  aboveHands: boolean
  style: ResolvedModuleStyle
}

export interface PlacedWeekday {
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
  listKey: string
  aboveHands: boolean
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
    const conflicts = (next.id === 'date' && isSplitDate(item.id)) || (isSplitDate(next.id) && item.id === 'date')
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
    valueColor: override?.valueColor ?? data.valueColor,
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

function validStyle(style: ModuleStyleOverride | undefined): boolean {
  if (style === undefined) return true
  if (typeof style !== 'object' || style === null || Array.isArray(style)) return false
  const allowed = new Set([
    'font', 'fontSize', 'label', 'valueColor', 'labelColor', 'showPanels', 'panelFill',
    'panelBorder', 'bevel', 'aboveHands', 'strokePx', 'halo', 'effectColor',
    'iconPosition', 'iconSize', 'iconDx', 'iconDy', 'panelScale', 'panelDx', 'panelDy',
  ])
  if (Object.keys(style).some(key => !allowed.has(key))) return false
  return (style.font === undefined || (typeof style.font === 'string' && style.font.length > 0)) &&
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
        !validStyle(m.style)) {
      throw new Error('Indicador inválido, repetido o fuera del reloj.')
    }
    seen.add(m.id)
  }
  const visible = new Set(items.filter(m => m.visible).map(m => m.id))
  if (visible.has('date') && SPLIT_DATE_IDS.some(id => visible.has(id))) {
    throw new Error('No combines Fecha y día con día, mes o día semanal separados.')
  }
}

function styleSignature(kind: 'digit' | 'weekday', size: Pair, style: ResolvedModuleStyle): string {
  return JSON.stringify([kind, size, style.font, style.fontSize, style.valueColor, style.strokePx, style.halo, style.effectColor])
}

export function layout(data: DataStyle, spec: ComplicationsSpec) {
  const panels: Rect[] = []
  const labels: ComplicationsSpec['labels'] = []
  const numbers: PlacedNumber[] = []
  const entries: ModuleLayoutEntry[] = []
  let weekday: PlacedWeekday | undefined
  let weekdayPosition: Pair | undefined
  const visible = positions(data, spec).filter(item => item.visible)

  const digitPlan = new Map<string, GlyphPlanItem>()
  const weekdayPlan = new Map<string, GlyphPlanItem>()
  const registerPlan = (kind: 'digit' | 'weekday', size: Pair, style: ResolvedModuleStyle): string => {
    const plan = kind === 'digit' ? digitPlan : weekdayPlan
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
    const { digitSize, weekdaySize } = glyphMetrics(style, spec)
    const panel = rectFor(item, template)
    const label = { text, x: x + dx, y: y + dy }
    const digitKey = template.numbers.length ? registerPlan('digit', digitSize, style) : ''
    const hasWeekday = template.weekdayOffset != null || item.id === 'date'
    const weekKey = hasWeekday ? registerPlan('weekday', weekdaySize, style) : ''
    const listKey = digitKey || weekKey

    panels.push(panel)
    labels.push(label)
    entries.push({
      item, spec: template, panel, label, style, digitSize, weekdaySize, listKey,
      aboveHands: style.aboveHands,
    })

    for (const n of template.numbers) {
      let px = n.position[0] + dx
      let py = n.position[1] + dy
      if (digitSize[0] !== spec.digitSize[0] || digitSize[1] !== spec.digitSize[1]) {
        const cx = px + Math.floor((n.count * spec.digitSize[0]) / 2)
        const cy = py + Math.floor(spec.digitSize[1] / 2)
        px = cx - Math.floor((n.count * digitSize[0]) / 2)
        py = cy - Math.floor(digitSize[1] / 2)
      }
      numbers.push({
        ...n,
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
      weekday = {
        position: [wx, wy],
        size: weekdaySize,
        listKey: weekKey,
        aboveHands: style.aboveHands,
        style,
      }
    }
  }

  return {
    panels,
    labels,
    numbers,
    weekday,
    weekdayPosition,
    visible,
    entries,
    glyphPlan: [...digitPlan.values(), ...weekdayPlan.values()],
  }
}

export function moduleExportPayload(data: DataStyle, spec: ComplicationsSpec) {
  const { entries } = layout(data, spec)
  return entries.map(({ item, digitSize, weekdaySize, listKey, aboveHands, spec: template }) => {
    const payload: Record<string, unknown> = { id: item.id, x: item.x, y: item.y }
    if (template.numbers.length && (digitSize[0] !== spec.digitSize[0] || digitSize[1] !== spec.digitSize[1])) {
      payload.digitSize = digitSize
    }
    if ((template.weekdayOffset != null || item.id === 'date') &&
        (weekdaySize[0] !== spec.weekdaySize[0] || weekdaySize[1] !== spec.weekdaySize[1])) {
      payload.weekdaySize = weekdaySize
    }
    if (listKey) payload.listKey = listKey
    if (aboveHands !== data.aboveHands) payload.aboveHands = aboveHands
    return payload
  })
}
