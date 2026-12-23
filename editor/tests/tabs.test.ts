import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { defaultTransform, type Layer, type Pair, type Profile } from '../src/model.ts'
import {
  appendTabState,
  applyDialUpdate,
  closeTabState,
  MAX_HISTORY,
  nextTabName,
  normalizeRotation,
  packProjectName,
  pushLayerHistory,
  redoTab,
  reloadTabState,
  removeVariantFromLayer,
  reorderDecorativeLayers,
  undoTab,
  uniqueTabName,
  type TabDoc,
} from '../src/tabs.ts'

const CANVAS: Pair = [410, 502]
const PROFILE: Profile = {
  canvas: CANVAS,
  center: [205, 251],
  maxUpload: 32 * 1024 * 1024,
  maxProjectBytes: 32 * 1024 * 1024,
  compiler: { available: false },
  geometries: { standard: {}, wide: {} },
  complications: {
    modules: [],
    digitSize: [14, 24],
    weekdaySize: [70, 24],
    weekdayPosition: [170, 147],
    weekdayPreview: 'VIE',
    weekdays: ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB'],
    monthSize: [48, 24],
    monthPreview: 'DIC',
    months: [],
    panels: [],
    labels: [],
    numbers: [],
  },
  layers: [],
}

function makeLayer(id: Layer['id'], label = id): Layer {
  return {
    id,
    label,
    size: CANVAS,
    origin: [0, 0],
    visible: true,
    transform: defaultTransform({ id, size: CANVAS }),
    libraries: { main: { entries: [], active: null } },
  }
}

function makeTab(id: string, name: string, layers: Layer[] = [makeLayer('background')]): TabDoc {
  return { id, name, selected: 'background', past: [], present: layers, future: [] }
}

describe('tabs and pure state helpers', () => {
  it('reloads only the conflicted original and leaves the saved copy intact', () => {
    const local = [makeLayer('background'), makeLayer('letters')]
    const original = makeTab('a', 'Local', local)
    original.selected = 'letters'
    original.past = original.future = [local]
    const copy = makeTab('b', 'Local · copia 1', local)
    const remote = [makeLayer('background')]
    const result = reloadTabState([original, copy], 'a', 'Remoto', remote)
    assert.deepEqual(result[0], makeTab('a', 'Remoto', remote))
    assert.equal(result[1], copy)
    assert.equal(copy.present, local)
    assert.equal(original.present, local)
  })

  it('normalizeRotation always returns [-180, 180)', () => {
    assert.equal(normalizeRotation(0), 0)
    assert.equal(normalizeRotation(180), -180)
    assert.equal(normalizeRotation(-190), 170)
    assert.equal(normalizeRotation(-550), 170)
    assert.equal(normalizeRotation(540), -180)
  })

  it('appendTabState and closeTabState handle active tab, last tab replacement, and missing ids', () => {
    const t1 = makeTab('1', 'Uno')
    const t2 = makeTab('2', 'Dos')
    const added = appendTabState([t1], t2)
    assert.deepEqual(added.map(t => t.id), ['1', '2'])

    const closedActive = closeTabState(added, '2', '2')
    assert.ok(closedActive)
    assert.equal(closedActive.closedTab.id, '2')
    assert.deepEqual(closedActive.remaining.map(t => t.id), ['1'])
    assert.equal(closedActive.nextActiveId, '1')
    assert.equal(closedActive.addedReplacement, false)

    const replacement = makeTab('3', 'Lienzo 1')
    const closedLast = closeTabState([t1], '1', '1', replacement)
    assert.ok(closedLast)
    assert.deepEqual(closedLast.remaining.map(t => t.id), ['3'])
    assert.equal(closedLast.nextActiveId, '3')
    assert.equal(closedLast.addedReplacement, true)

    assert.equal(closeTabState([t1], 'missing', '1'), null)
  })

  it('nextTabName, uniqueTabName, and packProjectName avoid collisions cleanly', () => {
    assert.equal(nextTabName('Esfera', [makeTab('1', 'Esfera 1'), makeTab('2', 'Esfera 3')]), 'Esfera 2')
    assert.equal(uniqueTabName('Mecha Prime AMOLED', []), 'Mecha Prime AMOLED')
    assert.equal(uniqueTabName('Mecha Prime AMOLED', [makeTab('1', 'Mecha Prime AMOLED')]), 'Mecha Prime AMOLED 2')
    assert.equal(packProjectName('Mecha Prime AMOLED', 'watchface_assets OPTIMUS.zip', []), 'Mecha Prime AMOLED')
    assert.equal(packProjectName(undefined, 'watchface_assets_skydive.zip', []), 'skydive')
    assert.equal(packProjectName(undefined, 'watchface_assets.zip', [makeTab('1', 'Esfera 1')]), 'Esfera 2')
  })

  it('pushLayerHistory coalesces within window, enforces MAX_HISTORY, and supports undo/redo', () => {
    let tab = makeTab('1', 'Uno')
    const l1 = [makeLayer('background', 'v1')]
    const l2 = [makeLayer('background', 'v2')]
    const step1 = pushLayerHistory(tab, l1, { key: '', at: 0 }, 'move:bg', 1000)
    assert.equal(step1.tab.past.length, 1)
    const step2 = pushLayerHistory(step1.tab, l2, step1.coalesce, 'move:bg', 1200)
    assert.equal(step2.tab.past.length, 1)
    assert.equal(step2.tab.present[0].label, 'v2')

    const undone = undoTab(step2.tab)
    assert.equal(undone.present[0].label, 'background')
    const redone = redoTab(undone)
    assert.equal(redone.present[0].label, 'v2')

    let capped = makeTab('2', 'Dos')
    for (let i = 0; i < MAX_HISTORY + 10; i++) {
      capped = pushLayerHistory(capped, [makeLayer('background', `v${i}`)], { key: '', at: 0 }, undefined, i * 1000).tab
    }
    assert.equal(capped.past.length, MAX_HISTORY)
  })

  it('reorderDecorativeLayers moves only unlocked decorative layers', () => {
    const layers = [makeLayer('background'), makeLayer('ticks'), makeLayer('numbers'), makeLayer('hour')]
    const front = reorderDecorativeLayers(layers, 'background', true)
    assert.deepEqual(front?.map(l => l.id), ['ticks', 'numbers', 'background', 'hour'])
    assert.equal(reorderDecorativeLayers(layers, 'hour', true), null)
    const locked = [{ ...layers[0], locked: true }, ...layers.slice(1)]
    assert.equal(reorderDecorativeLayers(locked, 'background', true), null)
  })

  it('applyDialUpdate preserves letter art only at unchanged positions', () => {
    const img = { width: 10, height: 10 } as HTMLImageElement
    const letters: Layer = {
      ...makeLayer('letters'),
      dial: {
        shape: 'square', radiusX: 140, radiusY: 166, angle: 0, angles: {},
        color: '#fff', majorColor: '#fff', markWidth: 1, markLength: 7, majorWidth: 3, majorLength: 13,
        marks: 'every', font: 'Geist Variable', fontSize: 18, text: 'AB', letters: 'line',
      },
      libraries: {
        main: { entries: [], active: null },
        'letter-0': { entries: [{ id: 'a', name: 'A', image: img }], active: 'a' },
        'letter-1': { entries: [{ id: 'b', name: 'B', image: img }], active: 'b' },
      },
    }
    const updated = applyDialUpdate(letters, { text: 'AX' })
    assert.ok('letter-0' in updated.libraries)
    assert.ok(!('letter-1' in updated.libraries))
  })

  it('removeVariantFromLayer clears hour image override when last image is removed', () => {
    const img = { width: 10, height: 10 } as HTMLImageElement
    const numbers: Layer = {
      ...makeLayer('numbers'),
      dial: {
        shape: 'square', radiusX: 140, radiusY: 166, angle: 0, angles: {},
        color: '#fff', majorColor: '#fff', markWidth: 1, markLength: 7, majorWidth: 3, majorLength: 13,
        marks: 'every', font: 'Geist Variable', fontSize: 25, text: '', letters: 'line',
        numbering: { hours: { 3: { mode: 'image' } } },
      },
      libraries: {
        main: { entries: [], active: null },
        'hour-3': { entries: [{ id: 'custom-3', name: '3.png', image: img }], active: 'custom-3' },
      },
    }
    const cleaned = removeVariantFromLayer(numbers, 'hour-3', 'custom-3', PROFILE)
    assert.equal(cleaned.libraries['hour-3'].entries.length, 0)
    assert.equal(cleaned.libraries['hour-3'].active, null)
    assert.equal(cleaned.dial?.numbering?.hours?.[3]?.mode, undefined)
  })
})
