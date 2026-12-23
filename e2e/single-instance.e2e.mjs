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
