import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { test, expect } from '@playwright/test'

test.use({ launchOptions: { executablePath: process.env.CHROMIUM_PATH } })

test('the pinned Qt editor opens a generated project on Linux', async ({ page }, info) => {
  test.skip(process.platform !== 'linux' || process.env.ESFERA_TEST_MI_CREATE !== '1',
    'Requires the separate Mi Create checkout and explicit opt-in.')
  const config = info.outputPath('config')
  await mkdir(resolve(config, 'Mi Create'), { recursive: true })
  await writeFile(resolve(config, 'Mi Create/Settings.conf'), '[General]\nCheckUpdate=false\nLanguage=English\n')
  const server = spawn('python', [
    '-m', 'watchfaces.editor', '--port', '0', '--dist', 'dist', '--projects-dir', info.outputPath('projects'),
    '--mi-create', resolve('../external/mi-create'),
  ], {
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', XDG_CONFIG_HOME: config },
  })
  try {
    let log = ''
    server.stderr.on('data', chunk => { log += chunk.toString() })
    const { value } = await createInterface({ input: server.stdout })[Symbol.asyncIterator]().next()
    expect(value).toMatch(/^Esfera Studio: http:\/\/127\.0\.0\.1:\d+\/$/)
    const url = value.split(' ').at(-1)
    await page.goto(url)
    const catalog = await (await page.request.get(url + 'api/mi-create')).json()
    expect(Object.keys(catalog.devices)).toHaveLength(22)
    expect(Object.keys(catalog.devices['3652'].sources)).toHaveLength(44)
    await page.getByRole('button', { name: 'Exportar' }).click()
    await page.getByRole('button', { name: 'Abrir en Mi Create' }).click()
    await expect(page.getByText(/Copia enviada a Mi Create/)).toBeVisible()
    await expect.poll(() => log, { timeout: 15000 }).toContain('Creating file entry for thumbnail.png')
    expect(log).toContain('Creating file entry for hour.png')
  } finally {
    // The detached process group contains only this test server and its Qt child.
    if (server.pid && server.exitCode === null) process.kill(-server.pid, 'SIGTERM')
  }
})
