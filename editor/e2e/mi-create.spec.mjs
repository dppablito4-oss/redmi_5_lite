import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { test, expect } from '@playwright/test'

test.use({ launchOptions: { executablePath: process.env.CHROMIUM_PATH } })

test('the embedded Mi Create backend reviews the current screen inside Esfera', async ({ page }, info) => {
  test.skip(process.env.ESFERA_TEST_MI_CREATE !== '1', 'Requires the staged backend on PYTHONPATH.')
  const server = spawn('python', [
    '-m', 'watchfaces.editor', '--port', '0', '--dist', 'dist', '--projects-dir', info.outputPath('projects'),
  ], { stdio: ['ignore', 'pipe', 'inherit'] })
  try {
    const { value } = await createInterface({ input: server.stdout })[Symbol.asyncIterator]().next()
    expect(value).toMatch(/^Esfera Studio: http:\/\/127\.0\.0\.1:\d+\/$/)
    const url = value.split(' ').at(-1)
    await page.goto(url)
    const catalog = await (await page.request.get(url + 'api/mi-create')).json()
    expect(catalog.embedded).toBe(true)
    expect(Object.keys(catalog.devices)).toHaveLength(22)
    await page.getByRole('button', { name: 'Exportar' }).click()
    await expect(page.getByRole('button', { name: /Abrir en Mi Create/ })).toHaveCount(0)
    await page.getByRole('button', { name: 'Editar widgets y AOD' }).click()
    const dialog = page.getByRole('dialog', { name: 'Intercambio con Mi Create' })
    await dialog.getByRole('button', { name: '+ Arco' }).click()
    await dialog.getByRole('button', { name: 'Revisar con Mi Create' }).click()
    await expect(dialog.getByRole('status')).toHaveText('Mi Create leyó 4 de 4 widgets.')
    await dialog.getByRole('button', { name: '+ Barra' }).click()
    await expect(dialog.getByRole('status')).toHaveCount(0)
    await dialog.getByRole('button', { name: 'Revisar con Mi Create' }).click()
    await expect(dialog.getByRole('status')).toHaveText('Mi Create leyó 5 de 5 widgets.')
  } finally {
    server.kill()
  }
})
