import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { indicatorCenterX } from '../src/exchange/layers.ts'
import { descriptorNames, sheet } from '../src/exchange/project.ts'
import { defaultArc, defaultBar, validProgressItem } from '../src/progress.ts'

describe('FPRJ 3652 import and native progress helpers', () => {
  const normal = { type: 'element', x: 42, image: 'dial', custom: [1, 2] }
  const files = {
    'watch/wfDef.json': JSON.stringify({ elementsNormal: [normal], elementsAod: [], extension: { keep: true } }),
    'watch/images/dial.png': 'abc',
  }
  const path = 'watch/wfDef.json'

  it('preserves GMF field types and rejects null/object swaps', () => {
    const doc = sheet(files, path)
    const result = JSON.parse(doc.update(0, { x: '65', custom: '[2, 3]' }))
    assert.deepEqual(result.elementsNormal, [{ ...normal, x: 65, custom: [2, 3] }])
    assert.equal(result.extension.keep, true)
    assert.throws(() => doc.update(0, { x: '"55"' }))
    assert.throws(() => sheet({ [path]: '{"elementsNormal":[],"elementsAod":[{}]}' }, path))
    const withNull = sheet({ [path]: JSON.stringify({ elementsNormal: [{ type: 'element', extra: { a: 1 }, empty: null }], elementsAod: [] }) }, path)
    assert.throws(() => withNull.update(0, { extra: 'null' }))
    assert.throws(() => withNull.update(0, { empty: '{}' }))
    assert.deepEqual(descriptorNames(files), [path])
  })

  it('computes indicator center X for left, center, and right alignment', () => {
    const images = new Map([['d0.png', { width: 10 } as HTMLImageElement]])
    const base = { X: '100', Width: '80', Digits: '4', Spacing: '2', BitmapList: 'd0.png' }
    assert.equal(indicatorCenterX({ ...base, Alignment: '0' }, 14, 4, images), 123)
    assert.equal(indicatorCenterX({ ...base, Alignment: '1' }, 14, 4, images), 140)
    assert.equal(indicatorCenterX({ ...base, Alignment: '2' }, 14, 4, images), 157)
  })

  it('validates default native arc and bar widgets', () => {
    const arc = defaultArc('0841')
    const bar = defaultBar('0821')
    assert.equal(validProgressItem(arc, [410, 502]), true)
    assert.equal(validProgressItem(bar, [410, 502]), true)
    assert.equal(validProgressItem({ ...arc, x: 350 }, [410, 502]), false)
    assert.equal(validProgressItem({ ...arc, startAngle: 90, endAngle: 90 }, [410, 502]), false)
    assert.equal(validProgressItem({ ...bar, rangeMin: 10, rangeMax: 10 }, [410, 502]), false)
  })
})
