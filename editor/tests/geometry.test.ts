import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { validDigital } from '../src/digital.ts'
import {
  asciiTitle,
  faceIdForTitle,
  fitSize,
  handAngle,
  indexCount,
  isHourIndex,
  nextSecond,
  resizeLayer,
  slugForTitle,
  type Layer,
} from '../src/model.ts'
import { hourImageSlot, numberAppearance, numberLabel } from '../src/numbering.ts'

describe('geometry, time, numbering, and naming helpers', () => {
  it('validDigital enforces bounds, colors, and typeface', () => {
    const ok = { x: 65, y: 190, width: 64, height: 110, hours: '#e5faff', minutes: '#ffcb56', separator: '#ffe391' }
    assert.equal(validDigital(ok, [410, 502]), true)
    assert.equal(validDigital({ ...ok, typeface: 'segments' }, [410, 502]), true)
    assert.equal(validDigital({ ...ok, x: 131 }, [410, 502]), false)
    assert.equal(validDigital({ ...ok, width: 23 }, [410, 502]), false)
    assert.equal(validDigital({ ...ok, height: 133 }, [410, 502]), false)
    assert.equal(validDigital({ ...ok, hours: 'white' }, [410, 502]), false)
    assert.equal(validDigital({ ...ok, typeface: 'comic' }, [410, 502]), false)
  })

  it('handAngle and nextSecond match watch clock math', () => {
    assert.equal(handAngle('hour', '00:00:00'), 0)
    assert.equal(handAngle('hour', '03:15:30'), 97.75)
    assert.equal(handAngle('minute', '03:15:30'), 93)
    assert.equal(handAngle('second', '03:15:30'), 180)
    assert.equal(nextSecond('23:59:59'), '00:00:00')
    assert.equal(nextSecond('10:08:35'), '10:08:36')
  })

  it('formats face IDs, slugs, and ASCII titles deterministically', () => {
    const id1 = faceIdForTitle('Órbita')
    assert.match(id1, /^746\d{6}$/)
    assert.equal(id1, faceIdForTitle('  órbita  '))
    assert.equal(slugForTitle('Abismo Carmesí!'), 'abismo-carmes')
    assert.equal(asciiTitle('Órbita / 5 Lite'), 'Orbita / 5 Lite')
    assert.equal(asciiTitle(''), 'Orbita')
  })

  it('computes fitSize, resizeLayer, and dial index helpers', () => {
    assert.deepEqual(fitSize([100, 100], { width: 200, height: 100 }, 'contain'), [100, 50])
    assert.deepEqual(fitSize([100, 100], { width: 200, height: 100 }, 'cover'), [200, 100])
    assert.deepEqual(fitSize([100, 100], { width: 200, height: 100 }, 'stretch'), [100, 100])

    const resized = resizeLayer({ size: [20, 20], origin: [0, 0] } as Layer, [64, 502], [205, 251])
    assert.deepEqual(resized.origin, [173, 0])

    assert.equal(indexCount(undefined), 60)
    assert.equal(indexCount({ count: 200 }), 120)
    assert.equal(isHourIndex(0, 60), true)
    assert.equal(isHourIndex(5, 60), true)
    assert.equal(isHourIndex(3, 60), false)
  })

  it('resolves numbering labels, appearance inheritance, and hour image slots', () => {
    assert.equal(numberLabel(0, 'arabic'), '12')
    assert.equal(numberLabel(4, 'roman'), 'IV')
    assert.equal(numberLabel(4, 'clock-roman'), 'IIII')
    assert.equal(numberLabel(4, 'none'), '')
    assert.equal(hourImageSlot('hora_04.png'), 'hour-4')
    assert.equal(hourImageSlot('12.webp'), 'hour-0')
    assert.equal(hourImageSlot('random.png'), undefined)

    const appearance = numberAppearance(
      {
        shape: 'square', radiusX: 140, radiusY: 166, angle: 0, angles: {},
        color: '#aaa', majorColor: '#bbb', markWidth: 1, markLength: 7, majorWidth: 3, majorLength: 13,
        marks: 'every', font: 'Inter Variable', fontSize: 22, text: '', letters: 'line',
        numbering: { color: '#fff', weight: 700 },
      },
      { fontSize: 30, rotation: 15 },
    )
    assert.equal(appearance.color, '#fff')
    assert.equal(appearance.weight, 700)
    assert.equal(appearance.fontSize, 30)
    assert.equal(appearance.rotation, 15)
  })
})
