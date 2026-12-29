import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { createDataDir, launchApp, removeDir, startVite, waitFor } from './driver.mjs'

let dir, vite, app
before(async () => {
  dir = createDataDir()
  vite = await startVite()
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

test('an unreadable database is reported, kept as it was, and opens after it is fixed', async () => {
  const data = join(dir, 'data')
  const file = join(data, 'tenebrisona.db')
  mkdirSync(data)
  writeFileSync(file, 'broken '.repeat(1000))

  app = await launchApp(data)
  await app.waitForText('Não foi possível abrir o banco de dados')
  if (process.env.E2E_SHOTS) await app.screenshot(join(process.env.E2E_SHOTS, 'database-error.png'))
  await app.evaluate(() => window.api.getAllAssets().then(() => { throw new Error('should fail') }, () => {}))
  assert.equal(readFileSync(file, 'utf8'), 'broken '.repeat(1000))

  // In the smallest window, nothing is under the alert: the title, the console, or a control of a module
  await app.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 600, deviceScaleFactor: 1, mobile: false })
  const covered = () => app.evaluate(async () => {
    await new Promise((resolve) => setTimeout(resolve, 900))
    const bottom = document.querySelector('.database-alert').getBoundingClientRect().bottom
    return [...document.querySelectorAll('.title-ink, .app-stage :is(h2, button, input, select, a)')]
      .filter((node) => node.getBoundingClientRect().height > 0 && node.getBoundingClientRect().top < bottom)
      .map((node) => node.textContent)
  })
  assert.deepEqual(await covered(), [])
  // Until the opening ends, the console takes no click. A busy computer takes its time
  await waitFor(() => app.evaluate(() => document.querySelector('.app-console:not([inert])') !== null), 'the opening to end', 30_000)
  for (const name of ['Investigações', 'Liber Azathoth', 'Configurações']) {
    await app.click(name, '.app-console')
    assert.deepEqual(await covered(), [], name)
  }
  await app.click('Sistema & Sobre', '.settings-tabs')
  await app.waitForText('Não abriu: arquivo danificado ou em uso')
  await app.click('Áudio & Voz', '.settings-tabs')

  await app.evaluate(() => {
    const input = document.querySelector('input[aria-label="Volume geral"]')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '0.4')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await app.waitForText('O volume mudou, mas não foi salvo')
  await app.click('Tentar de novo', '.database-alert')
  await app.waitForText('O banco de dados ainda não abriu.')

  rmSync(file)
  await app.click('Tentar de novo', '.database-alert')
  await app.evaluate(() => window.api.getAllAssets())
  await waitFor(() => app.evaluate(() => document.querySelector('.database-alert') === null), 'the alert to go away')
  await waitFor(async () => (await app.evaluate(() => window.api.getSettings())).masterVolume === 0.4, 'the volume chosen meanwhile to be saved')
  await waitFor(() => app.evaluate(() => document.activeElement.tagName === 'MAIN'), 'the focus to stay on the screen')
  await app.close()
})
