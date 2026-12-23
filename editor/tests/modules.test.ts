import assert from 'node:assert/strict'
import { it } from 'node:test'
import { packDialFontSize, point } from '../src/dial.ts'
import { hourImageSlot } from '../src/numbering.ts'
import { checkModules, clampModulePosition, inside, layout, rectFor } from '../src/modules.ts'
import { createDataLayer, type ComplicationsSpec } from '../src/model.ts'

const monthFields = { monthSize: [48, 24] as [number, number], months: [], monthPreview: 'DIC' }

it('accepts suffixes only after a valid hour', () => {
  assert.equal(hourImageSlot('12_oro.png'), 'hour-0')
  assert.equal(hourImageSlot('01_auto_rojo.png'), 'hour-1')
  assert.equal(hourImageSlot('13_auto.png'), undefined)
})

it('preserves the hand ray and edge inset for all 60 ticks', () => {
  for (let i = 0; i < 60; i++) {
    const [x, y] = point(6*i, 'roundedRect', 178, 210)
    const t = i*Math.PI/30
    assert.ok(Math.abs(x*Math.cos(t)+y*Math.sin(t)) < 1e-9)
    assert.ok(Math.abs(Math.hypot(Math.max(Math.abs(x)-95,0),Math.max(Math.abs(y)-141,0))-92) < 1e-9)
  }
})

it('moves the panel, caption and live number together and preserves legacy visibility', () => {
  const spec: ComplicationsSpec = {
    modules: [{ id: 'steps', title: 'Pasos', previewOnly: '', panel: [108,359,196,406], label: ['PASOS',152,374],
      numbers: [{ name: 'DataSteps', preview: '6421', count: 5, position: [117,382] }] }],
    panels: [], labels: [], numbers: [], digitSize: [14,24], weekdaySize: [70,24],
    weekdayPosition: [170,147], weekdays: [], weekdayPreview: 'VIE', ...monthFields,
  }
  const data = createDataLayer([410,502]).data!
  assert.equal(layout(data, spec).visible.length, 1)
  assert.equal(layout({ ...data, modules: [] }, spec).visible.length, 0)
  const steps = { id:'steps', x:128, y:319, visible:true }
  const result = layout({ ...data, modules: [steps] }, spec)
  assert.deepEqual(result.numbers[0].position, [137,342])
  assert.deepEqual(result.labels[0], { text:'PASOS', x:172, y:334 })
  assert.equal(result.weekdayPosition, undefined)
  assert.throws(() => checkModules([steps,steps], spec))
  assert.throws(() => checkModules([{ ...steps, x:0, y:0 }], spec))
})

it('clamps dragged module positions smoothly to the rounded border', () => {
  const template = {
    id: 'steps', title: 'Pasos', previewOnly: '', panel: [108, 359, 196, 406] as [number, number, number, number],
    label: ['PASOS', 152, 374] as [string, number, number],
    numbers: [{ name: 'DataSteps', preview: '6421', count: 5, position: [117, 382] as [number, number] }],
  }
  const origin = { id: 'steps', x: 128, y: 319, visible: true }
  assert.deepEqual(clampModulePosition(origin, 140, 300, template), [140, 300])
  const [cx, cy] = clampModulePosition(origin, 0, 0, template)
  assert.ok(inside(rectFor({ ...origin, x: cx, y: cy }, template)))
  assert.ok(Math.hypot(cx, cy) < Math.hypot(origin.x, origin.y))
})

it('rejects point (26,26) outside the 110 px rounded screen radius', () => {
  assert.equal(inside([26, 26, 114, 73]), false)
})

it('supports split date, mutual exclusion, and independent module glyph plans', () => {
  const spec: ComplicationsSpec = {
    modules: [
      { id: 'date', title: 'Fecha y día', previewOnly: '', panel: [149, 111, 261, 176], label: ['/', 205, 131],
        weekdayOffset: [21, 36], numbers: [{ name: 'DataDay', preview: '18', count: 2, position: [168, 119] }] },
      { id: 'weekday', title: 'Día semanal', previewOnly: '', panel: [161, 164, 249, 211], label: ['SEMANA', 205, 176],
        weekdayOffset: [9, 21], numbers: [] },
      { id: 'battery', title: 'Batería (%)', previewOnly: '', panel: [161, 55, 249, 102], label: ['BAT %', 205, 70],
        numbers: [{ name: 'DataBattery', preview: '87', count: 3, position: [184, 78] }] },
      { id: 'steps', title: 'Pasos', previewOnly: '', panel: [108, 359, 196, 406], label: ['PASOS', 152, 374],
        numbers: [{ name: 'DataSteps', preview: '6421', count: 5, position: [117, 382] }] },
    ],
    panels: [], labels: [], numbers: [], digitSize: [14, 24], weekdaySize: [70, 24],
    weekdayPosition: [170, 147], weekdays: [], weekdayPreview: 'VIE', ...monthFields,
  }
  const base = createDataLayer([410, 502]).data!

  // Mutual exclusion between grouped date and split weekday
  assert.throws(() => checkModules([
    { id: 'date', x: 149, y: 111, visible: true },
    { id: 'weekday', x: 161, y: 164, visible: true },
  ], spec))

  // Weekday-only emits only weekday glyph list
  const wdOnly = layout({ ...base, modules: [{ id: 'weekday', x: 161, y: 164, visible: true }] }, spec)
  assert.equal(wdOnly.numbers.length, 0)
  assert.ok(wdOnly.weekday)
  assert.equal(wdOnly.glyphPlan.length, 1)
  assert.equal(wdOnly.glyphPlan[0].kind, 'weekday')

  // Independent styles create deduplicated glyph lists
  const styled = layout({
    ...base,
    modules: [
      { id: 'battery', x: 161, y: 55, visible: true, style: { valueColor: '#22c55e', fontSize: 22 } },
      { id: 'steps', x: 108, y: 359, visible: true, style: { valueColor: '#ffffff', fontSize: 15, aboveHands: true } },
    ],
  }, spec)
  assert.equal(styled.glyphPlan.length, 2)
  assert.equal(styled.numbers[0].listKey, '')
  assert.equal(styled.numbers[1].listKey, 's1')
  assert.equal(styled.numbers[0].style.valueColor, '#22c55e')
  assert.equal(styled.numbers[1].style.valueColor, '#ffffff')
  assert.equal(styled.numbers[1].aboveHands, true)
})

it('preserves OPTIMUS numeral PNG scale when computing dial fontSize', () => {
  assert.equal(packDialFontSize([[68, 48], [41, 38], [48, 45], [42, 38]]), 42)
  assert.equal(packDialFontSize([]), 25)
})

it('validates and resolves v3.0 icon, label, and capsule style overrides', () => {
  const spec: ComplicationsSpec = {
    modules: [
      { id: 'battery', title: 'Batería (%)', previewOnly: '', panel: [161, 55, 249, 102], label: ['BAT %', 205, 70],
        numbers: [{ name: 'DataBattery', preview: '87', count: 3, position: [184, 78] }] },
    ],
    panels: [], labels: [], numbers: [], digitSize: [14, 24], weekdaySize: [70, 24],
    weekdayPosition: [170, 147], weekdays: [], weekdayPreview: 'VIE', ...monthFields,
  }
  const base = createDataLayer([410, 502]).data!
  const item = {
    id: 'battery', x: 161, y: 55, visible: true,
    style: {
      label: '',
      iconPosition: 'left' as const,
      iconSize: 22,
      iconDx: -3,
      iconDy: 2,
      panelScale: 1.25,
      panelDx: 4,
      panelDy: -2,
    },
  }
  checkModules([item], spec)
  const resolved = layout({ ...base, modules: [item] }, spec).entries[0].style
  assert.equal(resolved.label, '')
  assert.equal(resolved.iconPosition, 'left')
  assert.equal(resolved.iconSize, 22)
  assert.equal(resolved.iconDx, -3)
  assert.equal(resolved.iconDy, 2)
  assert.equal(resolved.panelScale, 1.25)
  assert.equal(resolved.panelDx, 4)
  assert.equal(resolved.panelDy, -2)

  assert.throws(() => checkModules([{ ...item, style: { iconSize: 8 } }], spec))
  assert.throws(() => checkModules([{ ...item, style: { iconPosition: 'bottom' as 'left' } }], spec))
  assert.throws(() => checkModules([{ ...item, style: { panelScale: 2.5 } }], spec))
  assert.throws(() => checkModules([{ ...item, style: { label: 'x'.repeat(17) } }], spec))
})

