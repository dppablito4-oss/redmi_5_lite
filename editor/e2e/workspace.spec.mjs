import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { test as base, expect } from '@playwright/test'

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
  await expect(editor.getByText('9 capas')).toBeVisible()
  await editor.getByRole('button', { name: 'Rehacer' }).click()
  await expect(editor.getByText('10 capas')).toBeVisible()
  const conflict = editor.getByRole('region', { name: 'Conflicto de guardado' })
  await expect(conflict).toBeInViewport({ ratio: 1 })
  await conflict.getByRole('button', { name: 'Guardar como copia' }).click()
  await expect(conflict).toHaveCount(0)
  await expect(editor.getByText('Guardado local')).toBeVisible()
  await editor.reload()
  await expect(editor.getByRole('tab', { selected: true })).toHaveText('Reactor · copia 1')
  await expect(editor.getByText('10 capas')).toBeVisible()
  await editor.getByRole('tab', { name: 'Remoto' }).click()
  await expect(editor.getByText('9 capas')).toBeVisible()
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

async function exchangeProject(editor) {
  await editor.getByRole('button', { name: 'Exportar' }).click()
  await editor.getByRole('button', { name: 'Editar widgets y AOD' }).click()
  const dialog = editor.getByRole('dialog', { name: 'Intercambio con Mi Create' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText('Recursos · 6 PNG')).toBeVisible()
  return dialog
}

async function saveExchange(editor, dialog) {
  const download = editor.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Guardar ZIP' }).click()
  return { name: 'proyecto.zip', mimeType: 'application/zip', buffer: await readFile(await (await download).path()) }
}

test('a static FPRJ image returns to an editable, persistent Esfera layer', async ({ editor }) => {
  const dialog = await exchangeProject(editor)
  await dialog.locator('summary').click()
  const title = dialog.getByLabel('Título', { exact: true })
  await title.fill('Mi esfera')
  await title.press('Enter')
  await dialog.getByLabel('Recurso PNG').selectOption('center.png')
  await dialog.getByRole('button', { name: '+ Imagen' }).click()
  const x = dialog.getByLabel('X', { exact: true })
  await x.fill('75')
  await x.press('Enter')
  await expect(dialog.getByRole('button', { name: 'Convertir a capas' })).toBeDisabled()
  const archive = await saveExchange(editor, dialog)
  await dialog.getByRole('button', { name: 'Cerrar intercambio' }).click()
  await editor.getByLabel('Abrir proyecto o ZIP').setInputFiles(archive)
  await expect(dialog.locator('summary')).toHaveText('Proyecto · Mi esfera')
  await dialog.locator('.exchange-rows button').last().click()
  await expect(x).toHaveValue('75')
  await dialog.getByRole('button', { name: 'Convertir a capas' }).click()
  await expect(dialog).toBeHidden()
  await expect(editor.getByText('10 capas')).toBeVisible()
  await expect(editor.getByText('Guardado local')).toBeVisible()
  await editor.reload()
  await expect(editor.getByText('10 capas')).toBeVisible()
})

test('themes, progress and AOD survive ZIP exchange and stay outside native compilation', async ({ editor }) => {
  const dialog = await exchangeProject(editor)
  const button = name => dialog.getByRole('button', { name })
  await button('+ Arco').click()
  await button('Copiar widget').click()
  await button('Crear AOD').click()
  await expect(dialog.getByLabel('Pantalla', { exact: true })).toHaveValue('AOD/AOD.fprj')
  await button('Pegar').click()
  await button('+ Barra').click()
  await expect(dialog.getByText('Widgets · 6')).toBeVisible()
  if (process.env.ESFERA_SCREENSHOT) await editor.screenshot({ path: process.env.ESFERA_SCREENSHOT })
  const archive = await saveExchange(editor, dialog)
  if (process.env.ESFERA_ARCHIVE) await writeFile(process.env.ESFERA_ARCHIVE, archive.buffer)
  await expect(button('Convertir a capas')).toBeDisabled()
  await button('Duplicar tema').click()
  await button('Eliminar widget').click()
  await expect(dialog.getByText('Widgets · 5')).toBeVisible()
  await button('Cerrar intercambio').click()
  await button('Descartar cambios').click()
  await editor.getByLabel('Abrir proyecto o ZIP').setInputFiles(archive)
  await expect(dialog.getByText('Widgets · 4')).toBeVisible()
  await button('Convertir a capas').click()
  await expect(dialog.getByRole('alert')).toContainText('perfil nativo no admite')
  await dialog.getByLabel('Pantalla', { exact: true }).selectOption('AOD/AOD.fprj')
  await expect(dialog.getByText('Widgets · 6')).toBeVisible()
  for (const width of [320, 390, 880, 920, 1440]) {
    await editor.setViewportSize({ width, height: 800 })
    expect(await dialog.evaluate(n => n.scrollWidth <= n.clientWidth)).toBeTruthy()
  }
})

test('an experimental GMF can be edited and malformed descriptors are rejected', async ({ editor }) => {
  const open = (name, content) => editor.getByLabel('Abrir proyecto o ZIP').setInputFiles({
    name, mimeType: 'application/octet-stream', buffer: Buffer.from(content),
  })
  await open('example.fprj', '<!DOCTYPE foo><FaceProject/>')
  await expect(editor.getByText(/no admite DTD/)).toBeVisible()
  await open('wfDef.json', JSON.stringify({ elementsNormal: [{ type: 'element', x: 55, image: 'abc' }] }))
  const dialog = editor.getByRole('dialog', { name: 'Intercambio con Mi Create' })
  await expect(dialog.getByText(/GMF experimental/)).toBeVisible()
  const x = dialog.getByLabel('x', { exact: true })
  await x.fill('64')
  await x.press('Enter')
  await dialog.getByRole('button', { name: 'Crear AOD' }).click()
  await expect(x).toHaveValue('64')
  await expect(dialog.getByRole('button', { name: 'Convertir a capas' })).toBeDisabled()
})

test('a number widget library carries its glyphs into a fresh project', async ({ editor }) => {
  const dialog = await exchangeProject(editor)
  const button = name => dialog.getByRole('button', { name })
  await button('+ Cifras').click()
  await expect(dialog.getByText('Recursos · 16 PNG')).toBeVisible()
  const downloaded = editor.waitForEvent('download')
  await button('Guardar widget').click()
  const data = await readFile(await (await downloaded).path())
  await button('Cerrar intercambio').click()
  await button('Descartar cambios').click()
  await exchangeProject(editor)
  await dialog.getByLabel('Cargar widget').setInputFiles({ name: 'widget.zip', mimeType: 'application/zip', buffer: data })
  await expect(dialog.getByText('Recursos · 16 PNG')).toBeVisible()
  await button('+ Lista').click()
  await expect(dialog.getByText('Recursos · 23 PNG')).toBeVisible()
  await saveExchange(editor, dialog)
  await button('Convertir a capas').click()
  await expect(dialog).toBeHidden()
  await expect(editor.getByText('Guardado local')).toBeVisible()
})

test('digital project exchange preserves an editable clock', async ({ editor }) => {
  await editor.getByLabel('Nuevo proyecto').click()
  await editor.getByRole('button', { name: 'Digital', exact: true }).click()
  await expect(editor.getByRole('tab', { name: 'Núcleo' })).toBeVisible()
  await editor.getByRole('button', { name: 'Exportar' }).click()
  await editor.getByRole('button', { name: 'Editar widgets y AOD' }).click()
  const dialog = editor.getByRole('dialog', { name: 'Intercambio con Mi Create' })
  await expect(dialog.getByText('Widgets · 9')).toBeVisible()
  await dialog.getByRole('button', { name: 'Convertir a capas' }).click()
  await expect(dialog).toBeHidden()
  await expect(editor.getByRole('tab', { selected: true })).toContainText(/Nucleo/)
})

test('folder selection opens a non-native profile with preview only', async ({ editor }, info) => {
  const path = info.outputPath('watch')
  await mkdir(path)
  await writeFile(path + '/watch.fprj', '<FaceProject DeviceType="465"><Screen Title="Other"/></FaceProject>')
  await editor.getByLabel('Carpeta Mi Create').setInputFiles(path)
  const dialog = editor.getByRole('dialog', { name: 'Intercambio con Mi Create' })
  const catalog = await (await editor.request.get(new URL('/api/mi-create', editor.url()).href)).json()
  await expect(dialog.getByText((catalog.devices['465']?.name ?? 'Perfil 465') + ' ·', { exact: false })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Convertir a capas' })).toBeDisabled()
  const credits = editor.waitForEvent('download')
  await dialog.getByRole('link', { name: 'Créditos y licencias' }).click()
  expect(await readFile(await (await credits).path(), 'utf-8')).toContain('github.com/ooflet/Mi-Create')
})
