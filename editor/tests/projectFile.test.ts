import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createDataLayer, defaultTransform, markEffects, type Layer, type Pair } from '../src/model.ts'
import { bytesToBase64, formatProjectSize, projectBlob, readProject } from '../src/projectFile.ts'
import { applyHourAppearance, numberAppearance } from '../src/numbering.ts'

const CANVAS: Pair = [410, 502]

function makeBaseLayers(): Layer[] {
  const sampleImg = { width: 100, height: 100 } as HTMLImageElement
  const make = (id: Layer['id'], label: string, size: Pair = CANVAS, withDial = false): Layer => ({
    id,
    label,
    size,
    origin: [0, 0],
    visible: true,
    transform: defaultTransform({ id, size }),
    dial: withDial ? {
      shape: 'square',
      radiusX: 140,
      radiusY: 166,
      angle: 0,
      angles: {},
      color: '#eaf6f2',
      majorColor: '#81e2d0',
      markWidth: 1,
      markLength: 7,
      majorWidth: 3,
      majorLength: 13,
      marks: 'every',
      font: 'Geist Variable',
      fontSize: 25,
      text: 'ÓRBITA',
      letters: 'line',
    } : undefined,
    libraries: { main: { entries: [{ id: 'sample', name: 'Sample', image: sampleImg }], active: 'sample' } },
  })
  return [
    make('background', 'Fondo'),
    make('ticks', 'Marcas', CANVAS, true),
    make('numbers', 'Números', CANVAS, true),
    make('letters', 'Letras', CANVAS, true),
    createDataLayer(CANVAS),
    make('hour', 'Horario', [20, 502]),
    make('minute', 'Minutero', [20, 502]),
    make('second', 'Segundero', [44, 502]),
    make('center', 'Tapa del eje', [20, 20]),
  ]
}

describe('projectFile validation & serialization', () => {
  const base = makeBaseLayers()

  it('accepts valid analog v1 project with omitted optional fields', () => {
    const raw = JSON.stringify({
      version: 1,
      layers: [
        { id: 'background', visible: true, size: CANVAS, transform: defaultTransform({ id: 'background', size: CANVAS }) },
        { id: 'numbers', dial: { numbering: { mode: 'clock-roman', hours: { 3: { text: '3' } } } } },
      ],
    })
    const parsed = readProject(raw, base, CANVAS)
    assert.equal(parsed.version, 1)
    assert.equal(parsed.layers.length, 2)
  })

  it('accepts valid digital v1 project and rejects mixed analog+digital layers', () => {
    const validDigital = JSON.stringify({
      version: 1,
      layers: [
        { id: 'background' },
        { id: 'digital', digital: { x: 65, y: 190, width: 64, height: 110, hours: '#e5faff', minutes: '#ffcb56', separator: '#ffe391' } },
        { id: 'data' },
      ],
    })
    assert.equal(readProject(validDigital, base, CANVAS).layers.length, 3)

    const mixed = JSON.stringify({
      version: 1,
      layers: [
        { id: 'digital', digital: { x: 65, y: 190, width: 64, height: 110, hours: '#e5faff', minutes: '#ffcb56', separator: '#ffe391' } },
        { id: 'hour' },
      ],
    })
    assert.throws(() => readProject(mixed, base, CANVAS), /perfil experimental/)
  })

  it('keeps the decorative layer limit independent of the number of texts', () => {
    const makeExtras = (kind: string, count: number) => Array.from({ length: count }, (_, i) => ({
      id: `extra-${kind}-${i.toString(16).padStart(12, '0')}`,
    }))
    const texts = makeExtras('letters', 40)
    const layers = [...texts, ...makeExtras('background', 32)]
    assert.equal(readProject(JSON.stringify({ version: 1, layers }), base, CANVAS).layers.length, 72)
    assert.throws(() => readProject(JSON.stringify({ version: 1, layers: [...texts, ...makeExtras('background', 33)] }), base, CANVAS), /32 capas/)
  })

  it('copies the appearance to all numbers while preserving individual placement and content', () => {
    const dial = { ...base.find(layer => layer.id === 'numbers')!.dial!, angles: { 4: 125 }, numbering: {
      mode: 'roman' as const, hours: {
        1: { outline: 3, shadow: 7, x: 11, text: 'UNO' },
        4: { outline: 1, y: 5, mode: 'image' as const },
      },
    } }
    const numbering = applyHourAppearance(dial, 1)
    assert.equal(numbering.mode, 'roman')
    assert.deepEqual(numbering.hours, { 1: { x: 11, text: 'UNO' }, 4: { y: 5, mode: 'image' } })
    assert.equal(numberAppearance({ ...dial, numbering }, numbering.hours?.[4]).outline, 3)
    assert.equal(numberAppearance({ ...dial, numbering }).shadow, 7)
    assert.deepEqual(dial.angles, { 4: 125 })
  })

  it('preserves artwork effects and keeps a mark override independent of its group', async () => {
    const layers = base.map(layer => {
      if (layer.id === 'letters') return { ...layer, libraries: {
        ...layer.libraries, 'letter-0': { entries: [], active: null, effects: { halo: 5, effectColor: '#ffdd33' } },
      } }
      if (layer.id === 'ticks' && layer.dial) return { ...layer, dial: { ...layer.dial, indexes: {
        groups: { major: { strokePx: 2, halo: 4, effectColor: '#ffdd33' } }, items: { 5: { halo: 0 } },
      } } }
      return layer
    })
    const saved = readProject(await projectBlob(layers, []).text(), base, CANVAS)
    assert.deepEqual(saved.layers.find(layer => layer.id === 'letters')?.libraries['letter-0'].effects,
      { halo: 5, effectColor: '#ffdd33' })
    const indexes = saved.layers.find(layer => layer.id === 'ticks')?.dial?.indexes
    assert.deepEqual(markEffects(indexes, 'major', 5), { strokePx: 2, halo: 0, effectColor: '#ffdd33' })
    assert.deepEqual(markEffects(indexes, 'major', 10), { strokePx: 2, halo: 4, effectColor: '#ffdd33' })
  })

  it('rejects unsupported version, duplicate/unknown layers, invalid transform, tint, dial, and fonts', () => {
    assert.throws(() => readProject('{bad json', base, CANVAS), /JSON válido/)
    assert.throws(() => readProject(JSON.stringify({ version: 2, layers: [] }), base, CANVAS), /version: 1/)
    assert.throws(() => readProject(JSON.stringify({ version: 1, layers: [{ id: 'nope' }] }), base, CANVAS), /desconocida/)
    assert.throws(() => readProject(JSON.stringify({ version: 1, layers: [{ id: 'background' }, { id: 'background' }] }), base, CANVAS), /duplicada/)
    assert.throws(() => readProject(JSON.stringify({
      version: 1,
      layers: [{ id: 'background', transform: { ...defaultTransform({ id: 'background', size: CANVAS }), crop: [60, 0, 50, 0] } }],
    }), base, CANVAS), /inválidas/)
    assert.throws(() => readProject(JSON.stringify({
      version: 1,
      layers: [{ id: 'background', transform: { ...defaultTransform({ id: 'background', size: CANVAS }), tint: 'red' } }],
    }), base, CANVAS), /inválidas/)
    assert.throws(() => readProject(JSON.stringify({
      version: 1,
      layers: [{ id: 'numbers', dial: { fontSize: 'big' } }],
    }), base, CANVAS), /dial inválidos/)
    assert.throws(() => readProject(JSON.stringify({
      version: 1,
      layers: [],
      fonts: [{ family: '', label: 'X', data: 'abc' }],
    }), base, CANVAS), /fuente inválida/)
    assert.throws(() => readProject(JSON.stringify({
      version: 1,
      layers: [{ id: 'background', libraries: { main: { entries: [{ id: 'missing-png', name: 'x' }], active: 'missing-png' } } }],
    }), base, CANVAS), /faltante/)
  })

  it('enforces maxBytes in projectBlob and encodes bytes/sizes cleanly', () => {
    const blob = projectBlob(base, [], 'Test', 100_000)
    assert.ok(blob.size > 0)
    assert.throws(() => projectBlob(base, [], 'Test', 10), /límite/)
    assert.equal(bytesToBase64(new Uint8Array([104, 105]).buffer), 'aGk=')
    assert.match(formatProjectSize(2048), /KiB/)
    assert.match(formatProjectSize(2 * 1024 * 1024), /MiB/)
  })

  it('validates optional native progress and aod screens in v1 projects', () => {
    const valid = JSON.stringify({
      version: 1,
      layers: [
        {
          id: 'progress',
          visible: true,
          progress: {
            items: [{
              id: 'bat1', kind: 'arc', source: '0841', x: 115, y: 161, width: 180, height: 180,
              rangeMin: 0, rangeMax: 100, radius: 86, lineWidth: 10, startAngle: -135, endAngle: 135,
              roundCaps: true, aboveHands: false, color: '#e5a64b', showTrack: true, trackColor: '#252932',
            }],
          },
        },
      ],
      aod: [{ id: 'background', visible: true }],
    })
    assert.equal(readProject(valid, base, CANVAS).aod?.length, 1)

    const bad = JSON.stringify({
      version: 1,
      layers: [{
        id: 'progress',
        progress: { items: [{ id: 'bad id!', kind: 'arc' }] },
      }],
    })
    assert.throws(() => readProject(bad, base, CANVAS), /barras o arcos/)

    const withIcons = JSON.stringify({
      version: 1,
      layers: [{
        id: 'data',
        visible: true,
        libraries: {
          'icon-heart': { active: 'i1', entries: [{ id: 'i1', name: 'icono_pulso.png', png: 'iVBORw0KGgo=' }] },
          'panel-default': { active: 'p1', entries: [{ id: 'p1', name: 'marco_modulo.png', png: 'iVBORw0KGgo=' }] },
        },
      }],
    })
    const parsedIcons = readProject(withIcons, base, CANVAS)
    assert.equal(parsedIcons.layers[0].libraries['icon-heart']?.active, 'i1')
    assert.equal(parsedIcons.layers[0].libraries['panel-default']?.active, 'p1')
  })
})
