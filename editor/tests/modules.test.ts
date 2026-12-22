import assert from 'node:assert/strict'
import { it } from 'node:test'
import { point } from '../src/dial.ts'
import { hourImageSlot } from '../src/numbering.ts'
import { checkModules, layout } from '../src/modules.ts'
import { createDataLayer, type ComplicationsSpec } from '../src/model.ts'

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
    weekdayPosition: [170,147], weekdays: [], weekdayPreview: 'VIE',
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
