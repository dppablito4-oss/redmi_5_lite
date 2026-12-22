import type { ComplicationsSpec, DataStyle, ModuleSpec, ModulePosition, Pair, Rect } from './model'

export function positions(data: DataStyle, spec: ComplicationsSpec): ModulePosition[] {
  return spec.modules.map(({ id, panel: [x, y] }) =>
    data.modules?.find(item => item.id === id) ?? {
      id, x, y, visible: !data.modules && ['date', 'steps', 'calories'].includes(id),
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

export function checkModules(items: ModulePosition[], spec: ComplicationsSpec) {
  const seen = new Set<string>()
  if (!Array.isArray(items)) throw new Error('Lista de indicadores inválida.')
  for (const m of items) {
    const template = spec.modules.find(s => s.id === m?.id)
    if (!template || seen.has(m.id) || typeof m.visible !== 'boolean' ||
        !Number.isInteger(m.x) || !Number.isInteger(m.y) || !inside(rectFor(m, template))) {
      throw new Error('Indicador inválido, repetido o fuera del reloj.')
    }
    seen.add(m.id)
  }
}

export function layout(data: DataStyle, spec: ComplicationsSpec) {
  const panels: Rect[] = [], labels: ComplicationsSpec['labels'] = [], numbers: ComplicationsSpec['numbers'] = []
  let weekdayPosition: Pair | undefined
  const visible = positions(data, spec).filter(item => item.visible)
  for (const item of visible) {
    const template = spec.modules.find(m => m.id === item.id)!
    const dx = item.x - template.panel[0], dy = item.y - template.panel[1]
    const [text, x, y] = template.label
    panels.push(rectFor(item, template))
    labels.push({ text, x: x + dx, y: y + dy })
    for (const n of template.numbers) {
      numbers.push({ ...n, position: [n.position[0] + dx, n.position[1] + dy] })
    }
    if (item.id === 'date') weekdayPosition = [spec.weekdayPosition[0] + dx, spec.weekdayPosition[1] + dy]
  }
  return { panels, labels, numbers, weekdayPosition, visible }
}
