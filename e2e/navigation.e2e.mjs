import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { createDataDir, launchApp, removeDir, startVite, writeTone } from './driver.mjs'

let dir, vite, app
const shot = (name) => process.env.E2E_SHOTS && app.screenshot(join(process.env.E2E_SHOTS, `${name}.png`))

before(async () => {
  dir = createDataDir()
  vite = await startVite()
  for (const name of ['Chuva', 'Tiro']) writeTone(join(dir, `${name}.wav`), { seconds: 2 })
  app = await launchApp(join(dir, 'data'))
  await app.evaluate(async (dir) => {
    await window.api.importAsset({ title: 'Chuva', type: 'ambience', file_path: `${dir}/Chuva.wav` })
    await window.api.importAsset({ title: 'Tiro', type: 'sfx', file_path: `${dir}/Tiro.wav` })
    await window.api.createInvestigation({ title: 'A Assombração', type: 'oneshot', notes: '' })
    sessionStorage.setItem('intro-seen', '1')
    location.reload()
  }, dir.replaceAll('\\', '/'))
  await new Promise((resolve) => setTimeout(resolve, 2500))
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

test('a click outside or Esc does not leave an open investigation', async () => {
  await app.click('Investigações')
  await app.waitForText('A Assombração')
  await app.click('Abrir')
  await app.waitForText('Volume geral')
  await app.clickAt({ x: 5, y: 300 })
  await app.press('Escape', 'Escape', 27)
  await new Promise((resolve) => setTimeout(resolve, 600))
  await app.waitForText('Volume geral')
  await shot('soundboard')
})

test('the background stops drawing under a module', async () => {
  const framesIn = () => app.evaluate(async () => {
    const canvas = document.querySelector('.abyss canvas')
    const context = canvas.getContext('webgl2') ?? canvas.getContext('webgl')
    if (!context) return null
    let frames = 0
    const { drawArrays } = context
    context.drawArrays = (...args) => { frames++; drawArrays.apply(context, args) }
    await new Promise((resolve) => setTimeout(resolve, 500))
    context.drawArrays = drawArrays
    return frames
  })
  await new Promise((resolve) => setTimeout(resolve, 1500))
  const covered = await framesIn()
  await app.click('Menu principal')
  await new Promise((resolve) => setTimeout(resolve, 800))
  const visible = await framesIn()
  console.log(`  frames in 500 ms: ${covered} covered, ${visible} visible`)
  if (covered !== null) {
    assert.equal(covered, 0)
    const isReduced = await app.evaluate(() => document.documentElement.dataset.motion === 'reduced')
    if (!isReduced) assert.ok(visible > 5)
  }
})

test('removing a sound asks first', async () => {
  await app.click('Liber Azathoth')
  await app.click('Remover Tiro')
  await app.waitForText('Remover da biblioteca?')
  await shot('remove')
  await app.click('Cancelar')
  assert.equal((await app.evaluate(() => window.api.getAllAssets())).length, 2)
  await app.click('Remover Tiro')
  await app.waitForText('Remover da biblioteca?')
  await app.click('Remover som')
  await new Promise((resolve) => setTimeout(resolve, 300))
  assert.deepEqual((await app.evaluate(() => window.api.getAllAssets())).map(({ title }) => title), ['Chuva'])
  assert.deepEqual(app.problems, [])
})
