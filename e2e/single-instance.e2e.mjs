import assert from 'node:assert/strict'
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

test('a second copy closes and the first keeps working', async () => {
  const data = join(dir, 'data')
  app = await launchApp(data)
  const second = await launchApp(data).then(
    (other) => other.kill().then(() => 'opened'),
    (error) => error.message
  )
  assert.match(second, /closed before it opened/)
  assert.deepEqual(await app.evaluate(() => window.api.getAllAssets()), [])
  await app.close()
})

test('the app opens again as soon as its window closes', async () => {
  const data = join(dir, 'again')
  // Chromium can take many seconds to end the old processes, and they must not stop the new ones
  for (let i = 0; i < 3; i++) {
    const old = await launchApp(data)
    await old.closeWindow()
    app = await launchApp(data)
    assert.deepEqual(await app.evaluate(() => window.api.getAllAssets()), [])
    await app.close()
  }
})
