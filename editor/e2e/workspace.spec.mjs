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
