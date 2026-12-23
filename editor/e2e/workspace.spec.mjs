import { readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { test as base, expect } from '@playwright/test'
import { zipSync, strFromU8, strToU8, unzipSync } from 'fflate'
import { deflateSync } from 'node:zlib'

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0)
  }
  return (c ^ 0xffffffff) >>> 0
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const tag = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([tag, data])), 0)
  return Buffer.concat([len, tag, data, crc])
}

function makePng(width, height, r, g, b, a, transparentCorner = false, yRange = null) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) {
    const row = y * (width * 4 + 1)
    raw[row] = 0
    for (let x = 0; x < width; x++) {
      const p = row + 1 + x * 4
      const inY = !yRange || (y >= yRange[0] && y <= yRange[1])
      const alpha = !inY || (transparentCorner && x === 0 && y === 0) ? 0 : a
      raw[p] = r; raw[p + 1] = g; raw[p + 2] = b; raw[p + 3] = alpha
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

const test = base.extend({
  editor: async ({ page }, use, info) => {
    const server = spawn('python', [
      '-m', 'watchfaces.editor', '--port', '0', '--dist', 'dist',
      '--projects-dir', info.outputPath('projects'), '--builds-dir', info.outputPath('builds'),
    ], { stdio: ['ignore', 'pipe', 'inherit'] })
    try {
      const lines = createInterface({ input: server.stdout })
      const { value } = await lines[Symbol.asyncIterator]().next()
      expect(value).toMatch(/^Esfera Studio: http:\/\/127\.0\.0\.1:\d+\/$/)
      await page.goto(value.split(' ').at(-1))
      await expect(page.getByRole('tab', { name: 'Reactor' })).toBeVisible()
      await expect(page.getByText('Guardado local')).toBeVisible()
      await use(page)
    } finally {
      server.kill()
    }
  },
})

test.use({ launchOptions: { executablePath: process.env.CHROMIUM_PATH } })

function workspaceSaved(page) {
  return page.waitForResponse(r => r.url().endsWith('/api/projects/workspace') && r.ok(), { timeout: 5000 })
}

test('a reopened project stays active after reload', async ({ editor }) => {
  const closed = workspaceSaved(editor)
  await editor.getByRole('button', { name: 'Cerrar pestaña Reactor' }).click()
  await closed
  const picker = editor.getByRole('combobox', { name: 'Reabrir proyecto' })
  for (const width of [320, 390, 861, 1024, 1170, 1440]) {
    await editor.setViewportSize({ width, height: 844 })
    await expect(editor.getByRole('button', { name: 'Cerrar pestaña Esfera 1' })).toBeInViewport({ ratio: 1 })
    await expect(picker).toBeInViewport({ ratio: 1 })
    expect(await editor.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }
  const reopened = workspaceSaved(editor)
  await picker.selectOption({ label: 'Reactor' })
  await reopened
  await editor.reload()
  await expect(editor.getByRole('tab', { selected: true })).toHaveText('Reactor')
})

test('a conflict keeps both versions after saving a copy', async ({ editor, context }) => {
  await editor.setViewportSize({ width: 390, height: 844 })
  const other = await context.newPage()
  await other.goto(editor.url())
  await other.getByRole('button', { name: 'Renombrar Reactor' }).click()
  const name = other.getByRole('textbox', { name: 'Nombre de la esfera' })
  await name.fill('Remoto')
  const renamed = workspaceSaved(other)
  await name.press('Enter')
  await renamed
  await editor.getByRole('button', { name: 'Añadir texto (T)' }).click()
  await editor.getByRole('button', { name: 'Deshacer' }).click()
  await expect(editor.getByText('10 capas')).toBeVisible()
  await editor.getByRole('button', { name: 'Rehacer' }).click()
  await expect(editor.getByText('11 capas')).toBeVisible()
  const conflict = editor.getByRole('region', { name: 'Conflicto de guardado' })
  await expect(conflict).toBeInViewport({ ratio: 1 })
  await conflict.getByRole('button', { name: 'Guardar como copia' }).click()
  await expect(conflict).toHaveCount(0)
  await expect(editor.getByText('Guardado local')).toBeVisible()
  await editor.reload()
  await expect(editor.getByRole('tab', { selected: true })).toHaveText('Reactor · copia 1')
  await expect(editor.getByText('11 capas')).toBeVisible()
  await editor.getByRole('tab', { name: 'Remoto' }).click()
  await expect(editor.getByText('10 capas')).toBeVisible()
})

test('the editor can export an FPRJ without the native compiler', async ({ editor }) => {
  await editor.getByRole('button', { name: 'Exportar' }).click()
  await expect(editor.getByRole('radio', { name: /BIN para reloj/ })).toBeDisabled()
  await expect(editor.getByRole('radio', { name: /Proyecto FPRJ/ })).toBeChecked()
  const download = editor.waitForEvent('download')
  await editor.getByRole('button', { name: 'Descargar ZIP' }).click()
  expect((await download).suggestedFilename()).toMatch(/\.zip$/)
  await expect(editor.getByText('PROJECT_OK · FPRJ preparado')).toBeVisible()
})

test('native progress arcs, bars, and AOD persist across reload and FPRJ round-trip', async ({ editor }) => {
  await editor.locator('.layer-select', { hasText: 'Progreso' }).click()
  await editor.getByRole('button', { name: 'Arco', exact: true }).click()
  await editor.locator('.layer-select', { hasText: 'Progreso' }).click()
  await editor.getByRole('button', { name: 'Barra', exact: true }).click()
  await editor.getByRole('button', { name: '+ AOD' }).click()
  await expect(editor.getByText('Pantalla AOD', { exact: true })).toBeVisible()
  await editor.getByRole('button', { name: 'Activa', exact: true }).click()
  await editor.getByRole('button', { name: 'AOD', exact: true }).click()
  await expect(editor.getByText('Guardado local')).toBeVisible()

  await editor.reload()
  await expect(editor.getByRole('button', { name: 'AOD', exact: true })).toBeVisible()
  await editor.locator('.layer-select', { hasText: 'Progreso' }).click()
  await expect(editor.getByRole('button', { name: /Arco ·/ })).toBeVisible()
  await expect(editor.getByRole('button', { name: /Barra ·/ })).toBeVisible()
  await editor.getByRole('button', { name: /Barra ·/ }).click()
  await editor.getByRole('button', { name: 'Duplicar widget' }).click()
  await expect(editor.getByText('Widget copiado a Activa.')).toBeVisible()

  const closed = workspaceSaved(editor)
  await editor.getByRole('button', { name: 'Cerrar pestaña Reactor' }).click()
  await closed
  const reopened = workspaceSaved(editor)
  await editor.getByRole('combobox', { name: 'Reabrir proyecto' }).selectOption({ label: 'Reactor' })
  await reopened
  await expect(editor.getByRole('button', { name: 'AOD', exact: true })).toBeVisible()

  await editor.getByRole('button', { name: 'Exportar' }).click()
  await expect(editor.getByRole('radio', { name: /Proyecto FPRJ/ })).toBeChecked()
  const download = editor.waitForEvent('download')
  await editor.getByRole('button', { name: 'Descargar ZIP' }).click()
  const archive = {
    name: 'reactor-native.zip',
    mimeType: 'application/zip',
    buffer: await readFile(await (await download).path()),
  }
  const widgets = strFromU8(unzipSync(archive.buffer)['analog-smoke.fprj'])
  expect([...widgets.matchAll(/Name="LineProgress_/g)]).toHaveLength(2)
  await expect(editor.getByText('PROJECT_OK · FPRJ preparado')).toBeVisible()

  await editor.getByLabel('Abrir proyecto o ZIP').setInputFiles(archive)
  await expect(editor.getByText(/Proyecto FPRJ 3652 importado.*\(con pantalla AOD\)/)).toBeVisible()
  await editor.getByLabel('Nuevo proyecto').click()
  await editor.getByRole('button', { name: 'Duplicar esfera' }).click()
  await expect(editor.getByRole('tab', { selected: true })).toContainText('copia')
  await expect(editor.getByRole('button', { name: 'AOD', exact: true })).toBeVisible()
  await expect(editor.getByRole('dialog', { name: 'Intercambio con Mi Create' })).toHaveCount(0)
})

test('digital project supports native progress and AOD export', async ({ editor }) => {
  await editor.getByLabel('Nuevo proyecto').click()
  await editor.getByRole('button', { name: 'Digital', exact: true }).click()
  await expect(editor.getByRole('tab', { name: 'Núcleo' })).toBeVisible()
  await editor.locator('.layer-select', { hasText: 'Progreso' }).click()
  await editor.getByRole('button', { name: 'Barra', exact: true }).click()
  await editor.getByRole('button', { name: '+ AOD' }).click()
  await expect(editor.getByText('Pantalla AOD', { exact: true })).toBeVisible()
  await editor.getByRole('button', { name: 'Activa', exact: true }).click()
  await editor.getByRole('button', { name: 'Datos', exact: true }).first().click()
  await editor.locator('select[name="module-add"]').selectOption('monthName')
  await editor.getByLabel('PNG de meses abreviados').setInputFiles(Array.from({ length: 12 }, (_, index) => ({
    name: (index + 1) + '.png', mimeType: 'image/png', buffer: makePng(48, 24, 20 + index, 100, 140, 255, true),
  })))
  await expect(editor.getByLabel('Origen de meses abreviados')).toHaveValue('images')
  await editor.getByRole('button', { name: 'Copiar a AOD' }).click()
  await expect(editor.getByText('Widget copiado a AOD.')).toBeVisible()

  await editor.getByRole('button', { name: 'Exportar' }).click()
  await expect(editor.getByRole('radio', { name: /Proyecto FPRJ/ })).toBeChecked()
  const download = editor.waitForEvent('download')
  await editor.getByRole('button', { name: 'Descargar ZIP' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/\.zip$/)
  const archive = unzipSync(await readFile(await file.path()))
  const aod = strFromU8(archive['AOD/AOD.fprj'])
  expect(aod).toContain('Name="DataMonthName"')
  expect(aod).toContain('(12):month-12.png')
  expect(aod).not.toContain('Shape="42"')
  expect(archive['AOD/images/month-12.png']).toBeDefined()
  await expect(editor.getByText('PROJECT_OK · FPRJ preparado')).toBeVisible()
})

test('malformed XML, non-3652 profiles, and removed /api/mi-create are rejected', async ({ editor }) => {
  const open = (name, content) => editor.getByLabel('Abrir proyecto o ZIP').setInputFiles({
    name, mimeType: 'application/octet-stream', buffer: Buffer.from(content),
  })
  await open('example.fprj', '<!DOCTYPE foo><FaceProject/>')
  await expect(editor.getByRole('status').filter({ hasText: /no admite DTD/ })).toBeVisible()
  await open('watch.fprj', '<FaceProject DeviceType="465"><Screen Title="Other"/></FaceProject>')
  await expect(editor.getByRole('status').filter({ hasText: /3652/ })).toBeVisible()

  const removed = await editor.request.get(new URL('/api/mi-create', editor.url()).href)
  expect(removed.status()).toBe(404)

  for (const width of [390, 1440]) {
    await editor.setViewportSize({ width, height: 844 })
    expect(await editor.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy()
  }
})

test('v3.0 watchface_assets.zip imports icons, capsules, progress texture, and AOD persistently', async ({ editor }) => {
  const bg = makePng(410, 502, 0, 0, 0, 255)
  const aodBg = makePng(410, 502, 8, 8, 12, 255)
  const hand = makePng(20, 502, 240, 240, 240, 255, true, [140, 260])
  const sec = makePng(44, 502, 255, 60, 80, 255, true, [110, 270])
  const cap = makePng(20, 20, 220, 180, 100, 255, true)
  const icon = makePng(24, 24, 255, 50, 90, 255, true)
  const capsule = makePng(96, 52, 20, 30, 48, 220, true)
  const tex = makePng(92, 92, 0, 212, 255, 255)
  const manifest = JSON.stringify({
    version: 1,
    name: 'Dragon E2E',
    aod: true,
    dataStyle: { valueColor: '#eaf6f2', labelColor: '#ff5566', halo: 1 },
    modules: [
      { id: 'date', x: 149, y: 111, style: { label: '/', panelScale: 1.05 } },
      { id: 'heart', x: 260, y: 120, style: { label: 'BPM', iconPosition: 'top-left', iconSize: 18 } },
    ],
    progress: [
      { id: 'bateria', kind: 'arc', source: 'battery', x: 50, y: 106, width: 92, height: 92, color: '#00d4ff' },
    ],
  })
  const zipBytes = zipSync({
    'background.png': bg,
    'hour_hand.png': hand,
    'minute_hand.png': hand,
    'second_hand.png': sec,
    'pivot_cap.png': cap,
    'fondo_aod.png': aodBg,
    'icon_heart.png': icon,
    'marco_fecha.png': capsule,
    'marco_modulo.png': capsule,
    'progreso_bateria.png': tex,
    'esfera.json': strToU8(manifest),
  })
  await editor.getByLabel('Abrir proyecto o ZIP').setInputFiles({
    name: 'dragon_assets.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(zipBytes),
  })
  await expect(editor.getByText(/organizados en Dragon E2E \(con pantalla AOD\)/)).toBeVisible()
  await expect(editor.getByRole('button', { name: 'AOD', exact: true })).toBeVisible()
  await expect(editor.getByText('Guardado local')).toBeVisible()

  await editor.reload()
  await expect(editor.getByRole('tab', { selected: true })).toHaveText('Dragon E2E')
  await expect(editor.getByRole('button', { name: 'AOD', exact: true })).toBeVisible()
  await editor.locator('.layer-select', { hasText: 'Progreso' }).click()
  await expect(editor.getByRole('button', { name: /Arco ·/ })).toBeVisible()

  await editor.getByRole('button', { name: 'Exportar' }).click()
  await expect(editor.getByRole('radio', { name: /Proyecto FPRJ/ })).toBeChecked()
  const download = editor.waitForEvent('download')
  await editor.getByRole('button', { name: 'Descargar ZIP' }).click()
  expect((await download).suggestedFilename()).toMatch(/\.zip$/)
  await expect(editor.getByText('PROJECT_OK · FPRJ preparado')).toBeVisible()
})

test('creates and exports an arc from an unassigned texture', async ({ editor }) => {
  const hand = makePng(20, 502, 240, 240, 240, 255, true, [140, 260])
  const zipBytes = zipSync({
    'background.png': makePng(410, 502, 0, 0, 0, 255),
    'hour_hand.png': hand,
    'minute_hand.png': hand,
    'second_hand.png': makePng(44, 502, 255, 60, 80, 255, true, [110, 270]),
    'pivot_cap.png': makePng(20, 20, 220, 180, 100, 255, true),
    'progreso_heart.png': makePng(24, 24, 255, 0, 23, 255),
  })
  await editor.getByLabel('Abrir proyecto o ZIP').setInputFiles({
    name: 'pending_progress.zip', mimeType: 'application/zip', buffer: Buffer.from(zipBytes),
  })
  await expect(editor.getByRole('tab', { selected: true })).toHaveText('pending progress')
  await editor.getByRole('button', { name: 'Progreso', exact: true }).click()
  await editor.getByRole('button', { name: 'Crear arco con progreso_heart.png' }).click()
  await expect(editor.getByLabel('Fuente de datos (3652)')).toHaveValue('0822')
  await expect(editor.getByRole('button', { name: 'Quitar textura' })).toBeVisible()
  await expect(editor.getByText('Guardado local')).toBeVisible()
  await editor.reload()
  await editor.getByRole('button', { name: 'Progreso', exact: true }).click()
  await expect(editor.getByText('Texturas sin asignar')).toHaveCount(0)
  await expect(editor.getByRole('button', { name: 'Arco · Pulso (lpm)' })).toBeVisible()

  await editor.getByRole('button', { name: 'Exportar' }).click()
  const download = editor.waitForEvent('download')
  await editor.getByRole('button', { name: 'Descargar ZIP' }).click()
  const files = unzipSync(await readFile(await (await download).path()))
  const descriptor = strFromU8(files['analog-smoke.fprj'])
  expect(descriptor).toMatch(/Shape="42"[^>]+Range_Val_Src="0?822"/)
  expect(files['images/progress-heart.png']).toBeDefined()
})

test('dial shortcuts retain independent positions for imported cardinals', async ({ editor }) => {
  const numeral = makePng(32, 43, 255, 208, 90, 255, true)
  await editor.getByLabel('Abrir proyecto o ZIP').setInputFiles({
    name: 'cardinals.zip', mimeType: 'application/zip', buffer: Buffer.from(zipSync({
      '3_metal.png': numeral, '9_metal.png': numeral,
    })),
  })
  await expect(editor.getByRole('tab', { selected: true })).toHaveText('cardinals')
  await editor.getByRole('button', { name: 'Números', exact: true }).click()
  await editor.getByRole('button', { name: 'Ajustar número 3', exact: true }).click()
  const x = editor.getByRole('spinbutton', { name: 'Desplazamiento X' })
  await x.fill('23')
  await x.press('Enter')
  await editor.getByRole('button', { name: 'Ajustar número 9', exact: true }).click()
  await x.fill('-23')
  await x.press('Enter')
  await expect(editor.getByText('Guardado local')).toBeVisible()
  await editor.reload()
  await editor.getByRole('button', { name: 'Números', exact: true }).click()
  await editor.getByRole('button', { name: 'Ajustar número 3', exact: true }).click()
  await expect(x).toHaveValue('23')
  await editor.getByRole('button', { name: 'Ajustar número 9', exact: true }).click()
  await expect(x).toHaveValue('-23')
})

test('numeric date formats save and export independent native fields', async ({ editor }) => {
  await editor.getByRole('button', { name: 'Mostrar datos', exact: true }).click()
  await editor.getByRole('button', { name: 'Datos · subelementos' }).click()
  await editor.getByRole('button', { name: 'Fecha y día', exact: true }).click()
  await editor.getByLabel('Formato de fecha').selectOption('month-day')
  await expect(editor.getByText('Guardado local')).toBeVisible()
  await editor.reload()
  await editor.getByRole('button', { name: 'Datos · subelementos' }).click()
  await editor.getByRole('button', { name: 'Fecha y día', exact: true }).click()
  await expect(editor.getByLabel('Formato de fecha')).toHaveValue('month-day')
  for (const [format, fields, weekday] of [
    ['month-day', ['Month', 'Day'], false],
    ['day-month', ['Day', 'Month'], true],
    ['day-month-year', ['Day', 'Month', 'Year'], false],
  ]) {
    await editor.getByLabel('Formato de fecha').selectOption(format)
    await editor.getByRole('checkbox', { name: 'Mostrar día de la semana' }).setChecked(weekday)
    await editor.getByRole('button', { name: 'Exportar' }).click()
    const download = editor.waitForEvent('download')
    const exported = editor.waitForResponse(response => response.url().endsWith('/api/export'))
    await editor.getByRole('button', { name: 'Descargar ZIP' }).click()
    const response = await exported
    expect(response.ok(), response.ok() ? '' : await response.text()).toBe(true)
    const files = unzipSync(await readFile(await (await download).path()))
    const descriptor = strFromU8(files['analog-smoke.fprj'])
    const order = [...descriptor.matchAll(/Name="Data(Day|Month|Year)" X="(\d+)" Y="(\d+)"/g)]
      .sort((a, b) => Number(a[2]) - Number(b[2]))
    expect(order.map(widget => widget[1])).toEqual(fields)
    expect(new Set(order.map(widget => widget[3])).size).toBe(1)
    expect(descriptor.includes('Name="DataWeekday"')).toBe(weekday)
  }
})

test('digit PNGs and the value row survive reload and native export', async ({ editor }) => {
  await editor.getByRole('button', { name: 'Mostrar datos', exact: true }).click()
  await editor.getByRole('button', { name: 'Datos · subelementos' }).click()
  await editor.getByRole('button', { name: 'Pasos', exact: true }).click()
  const digit = makePng(11, 21, 235, 32, 113, 255, true)
  await editor.getByLabel('PNG de 0 a 9').setInputFiles(Array.from({ length: 10 }, (_, index) => ({
    name: index + '.png', mimeType: 'image/png', buffer: digit,
  })))
  await expect(editor.getByLabel('Origen de las cifras')).toHaveValue('images')
  await editor.getByRole('checkbox', { name: 'Icono, valor y unidad en una fila' }).check()
  await editor.getByLabel('Unidad fija').fill('pasos')
  await editor.getByLabel('Cantidad de cifras').fill('6')
  await editor.getByLabel('Separación de cifras').fill('3')
  await editor.getByLabel('Giro de cifras').fill('15')
  await editor.getByLabel('Opacidad del valor').fill('70')
  await editor.getByLabel('Alineación de cifras').selectOption('2')
  await editor.getByRole('checkbox', { name: 'Ocultar ceros iniciales' }).uncheck()
  const presetDownload = editor.waitForEvent('download')
  await editor.getByRole('button', { name: 'Guardar widget' }).click()
  const preset = await presetDownload
  expect(preset.suggestedFilename()).toBe('pasos.esfera-widget.json')
  await expect(editor.getByText('Guardado local')).toBeVisible()
  await editor.reload()
  await editor.getByRole('button', { name: 'Datos · subelementos' }).click()
  await editor.getByRole('button', { name: 'Pasos', exact: true }).click()
  await expect(editor.getByLabel('Origen de las cifras')).toHaveValue('images')
  await expect(editor.getByLabel('Unidad fija')).toHaveValue('pasos')
  await expect(editor.getByLabel('Cantidad de cifras')).toHaveValue('6')
  await editor.getByLabel('Alineación de cifras').selectOption('0')
  await editor.getByLabel('Archivo de widget').setInputFiles({
    name: preset.suggestedFilename(), mimeType: 'application/json', buffer: await readFile(await preset.path()),
  })
  await expect(editor.getByText('Widget cargado con sus recursos.')).toBeVisible()
  await expect(editor.getByLabel('Alineación de cifras')).toHaveValue('2')
  await expect(editor.getByLabel('Opacidad del valor')).toHaveValue('70')

  await editor.getByRole('button', { name: 'Exportar' }).click()
  const download = editor.waitForEvent('download')
  await editor.getByRole('button', { name: 'Descargar ZIP' }).click()
  const files = unzipSync(await readFile(await (await download).path()))
  const descriptor = strFromU8(files['analog-smoke.fprj'])
  expect(descriptor).toMatch(/Name="DataSteps_angle\[150\]"[^>]+Digits="6" Alignment="2" Spacing="3" Blanking="0"/)
  const image = descriptor.match(/Name="DataSteps_angle\[150\]"[^>]+BitmapList="([^|]+)/)[1]
  const pixel = await editor.evaluate(async bytes => {
    const image = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/png' }))
    const canvas = document.createElement('canvas')
    canvas.width = image.width; canvas.height = image.height
    const context = canvas.getContext('2d')
    context.drawImage(image, 0, 0)
    return Array.from(context.getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1).data)
  }, [...files['images/' + image]])
  expect(pixel.slice(0, 3)).toEqual([235, 32, 113])
  expect(pixel[3]).toBe(178)
})

test('abbreviated month uses all twelve native indexes in either date order', async ({ editor }) => {
  await editor.getByRole('button', { name: 'Mostrar datos', exact: true }).click()
  await editor.getByRole('button', { name: 'Datos · subelementos' }).click()
  await editor.getByRole('button', { name: 'Fecha y día', exact: true }).click()
  let archive
  for (const format of ['month-name-day', 'day-month-name']) {
    await editor.getByLabel('Formato de fecha').selectOption(format)
    await editor.getByRole('button', { name: 'Exportar' }).click()
    const download = editor.waitForEvent('download')
    const exported = editor.waitForResponse(response => response.url().endsWith('/api/export'))
    await editor.getByRole('button', { name: 'Descargar ZIP' }).click()
    const response = await exported
    expect(response.ok(), response.ok() ? '' : await response.text()).toBe(true)
    archive = await readFile(await (await download).path())
    const files = unzipSync(archive)
    const descriptor = strFromU8(files['analog-smoke.fprj'])
    const month = descriptor.match(/Name="DataMonthName" X="(\d+)" Y="(\d+)"[^>]+Index_Src="1012" DefaultIndex="1" BitmapList="([^"]+)"/)
    const day = descriptor.match(/Name="DataDay" X="(\d+)" Y="(\d+)"/)
    expect(month).not.toBeNull()
    expect(day).not.toBeNull()
    expect(Number(month[1]) < Number(day[1])).toBe(format === 'month-name-day')
    expect(month[2]).toBe(day[2])
    const names = Array.from({ length: 12 }, (_, index) => `month-${index + 1}.png`)
    expect(month[3].split('|')).toEqual(names.map((name, index) => `(${index + 1}):${name}`))
    expect(names.every(name => files['images/' + name])).toBe(true)
  }
  await editor.getByLabel('Abrir proyecto o ZIP').setInputFiles({ name: 'mes-abreviado.zip', mimeType: 'application/zip', buffer: archive })
  await expect(editor.getByText(/Proyecto FPRJ 3652 importado/)).toBeVisible()
})
