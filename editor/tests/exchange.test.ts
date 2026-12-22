import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { addAod, descriptorNames, sheet } from '../src/exchange/project.ts'
import { clockValue, makeProgress, typeLabel } from '../src/exchange/widgets.ts'

describe('Mi Create project exchange', () => {
  const normal = { type: 'element', x: 42, image: 'dial', custom: [1, 2] }
  const files = {
    'watch/wfDef.json': JSON.stringify({ elementsNormal: [normal], elementsAod: [], extension: { keep: true } }),
    'watch/images/dial.png': 'abc',
  }
  const path = 'watch/wfDef.json'
  it('preserves GMF field types and unknown metadata', () => {
    const doc = sheet(files, path)
    const result = JSON.parse(doc.update(0, { x: '65', custom: '[2, 3]' }))
    assert.deepEqual(result.elementsNormal, [{ ...normal, x: 65, custom: [2, 3] }])
    assert.equal(result.extension.keep, true)
    assert.throws(() => doc.update(0, { x: '"55"' }))
    assert.throws(() => sheet({ [path]: '{"elementsNormal":[],"elementsAod":[{}]}' }, path))
  })
  it('copies a GMF screen with images and keeps the original independent', () => {
    const result = addAod(files, sheet(files, path))
    const display = sheet(result, path, true)
    assert.equal(result[display.folder + 'dial.png'], 'abc')
    assert.equal(display.widgets[0].image, 'dial')
    assert.equal(sheet(files, path, true).widgets.length, 0)
    assert.deepEqual(descriptorNames(result), [path])
  })
  it('distinguishes an arc from a bar and previews padded sources', () => {
    const device = { key: 'redmi_watch_5_lite', name: 'Test', width: 410, height: 502, radius: 110, sources: {} }
    assert.equal(typeLabel(makeProgress(false, 'Arc_1', 'a.png', device)), 'Arco')
    assert.equal(typeLabel(makeProgress(true, 'LineProgress_1', 'b.png', device)), 'Barra')
    assert.equal(typeLabel({ Shape: 'constructor' }), 'Sin vista')
    assert.equal(clockValue('0841', '20:45:59', 65), 65)
    assert.equal(clockValue('0811', '20:45:59', 65), 20)
  })
})
