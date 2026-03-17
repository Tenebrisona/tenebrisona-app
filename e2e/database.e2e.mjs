import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { createDataDir, launchApp, removeDir, startVite } from './driver.mjs'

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

  rmSync(file)
  await app.click('Tentar de novo', '.database-alert')
  await app.evaluate(() => window.api.getAllAssets())
  const isGone = await app.evaluate(async () => {
    await new Promise((resolve) => setTimeout(resolve, 300))
    return document.querySelector('.database-alert') === null
  })
  assert.ok(isGone)
  await app.close()
})
