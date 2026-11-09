import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'

let dir, vite, app
const shot = (name) => process.env.E2E_SHOTS && app.screenshot(join(process.env.E2E_SHOTS, `${name}.png`))

/** Until then, a click only hurries the opening. A busy computer takes its time. */
const openingIsOver = () => waitFor(() => app.evaluate(() => {
  const menu = document.querySelector('.app-console')
  return !window.isOldPage && menu !== null && !menu.inert
}), 'the opening to end', 30_000)

before(async () => {
  dir = createDataDir()
  vite = await startVite()
  for (const name of ['Chuva', 'Tiro']) writeTone(join(dir, `${name}.wav`), { seconds: 2 })
  app = await launchApp(join(dir, 'data'))
  await app.evaluate(async (dir) => {
    await window.api.importAsset({ title: 'Chuva', type: 'ambience', file_path: `${dir}/Chuva.wav` })
    await window.api.importAsset({ title: 'Tiro', type: 'sfx', file_path: `${dir}/Tiro.wav` })
    // The choice of the system must not change what is drawn
    await window.api.updateSettings({ motion: 'full' })
    await window.api.createInvestigation({ title: 'A Assombração', type: 'oneshot', notes: '' })
  }, dir.replaceAll('\\', '/'))
  await app.reload()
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
  await app.waitForText('Linha do tempo')
  await app.clickAt({ x: 5, y: 300 })
  await app.press('Escape', 'Escape', 27)
  await new Promise((resolve) => setTimeout(resolve, 600))
  await app.waitForText('Linha do tempo')
  await shot('soundboard')
})

/** How long to watch the background, and how many drawings prove that it moves. Without a GPU, one takes from 0.3 to 0.8 s. */
let watch = { ms: 500, least: 6 }
/** Everything the background draws meanwhile: the fluid or its 2D stand-in, and the dust. */
const drawings = () => app.evaluate(async (ms) => {
  const count = { webgl: 0, canvas2d: 0 }
  const { drawArrays } = WebGL2RenderingContext.prototype
  const { clearRect, fillRect } = CanvasRenderingContext2D.prototype
  WebGL2RenderingContext.prototype.drawArrays = function (...args) { count.webgl++; return drawArrays.apply(this, args) }
  CanvasRenderingContext2D.prototype.clearRect = function (...args) { count.canvas2d++; return clearRect.apply(this, args) }
  CanvasRenderingContext2D.prototype.fillRect = function (...args) { count.canvas2d++; return fillRect.apply(this, args) }
  await new Promise((resolve) => setTimeout(resolve, ms))
  WebGL2RenderingContext.prototype.drawArrays = drawArrays
  Object.assign(CanvasRenderingContext2D.prototype, { clearRect, fillRect })
  return count
}, watch.ms)
const hasWebgl = () => app.evaluate(() => document.querySelector('.abyss canvas').getContext('webgl2') !== null)
const focused = () => app.evaluate(() => document.activeElement.id || document.activeElement.tagName)
const isFocused = (expected) => waitFor(async () => (await focused()) === expected, `the focus on ${expected}`)
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

test('the background stops drawing under every module, and goes on in the menu', async (t) => {
  await app.click('Menu principal')
  if (!(await hasWebgl())) return t.skip('no WebGL on this computer')
  const gpu = await app.evaluate(() => {
    const context = document.querySelector('.abyss canvas').getContext('webgl2')
    return context.getParameter(context.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
  })
  // Long enough for a background that did not stop to be caught under a module too
  if (/swiftshader|llvmpipe|basic render/i.test(gpu)) watch = { ms: 4000, least: 2 }
  for (const name of ['Investigações', 'Liber Azathoth', 'Configurações']) {
    await pause(1000) // the scene waits for the panel to leave
    const visible = await drawings()
    await app.click(name)
    await pause(1500)
    const covered = await drawings()
    console.log(`  ${name}: ${visible.webgl} WebGL drawings in ${watch.ms} ms in the menu, ${covered.webgl} under the module`)
    assert.ok(visible.webgl >= watch.least)
    assert.deepEqual(covered, { webgl: 0, canvas2d: 0 })
    if (name !== 'Investigações') await app.press('Escape', 'Escape', 27)
    else await app.click('Menu principal')
  }
})

test('settings show the last measure of the background and that it is paused', async (t) => {
  if (!(await hasWebgl())) return t.skip('no WebGL on this computer')
  await pause(2200)
  await app.click('Configurações')
  await app.waitForText('WebGL ativo')
  await app.waitForText('Em pausa enquanto um módulo está aberto. Última medida no menu:')
  await shot('settings')
})

test('a lost WebGL context gives way to the 2D background, under a module and in the menu, and comes back', async (t) => {
  if (!(await hasWebgl())) return t.skip('no WebGL on this computer')
  /** Each loss is told once, a moment later. It is taken out here, so that no other test finds it. */
  const lose = async () => {
    const before = app.problems.length
    await app.evaluate(() => {
      // As when the driver restarts: the tentacle of the console loses its own too
      window.lostContexts = [...document.querySelectorAll('.abyss canvas, .console-tentacle canvas')].flatMap((canvas) => canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context') ?? [])
      for (const context of window.lostContexts) context.loseContext()
    })
    await waitFor(() => app.problems.length > before, 'the warning about the lost context')
    assert.deepEqual(app.problems.splice(before), ['WebGL context lost, using the 2D background'])
  }
  const restore = () => app.evaluate(() => { for (const context of window.lostContexts) context.restoreContext() })

  await pause(1500) // the panel comes in
  await lose()
  await app.waitForText('Modo simples (2D)')
  await pause(300)
  assert.deepEqual(await drawings(), { webgl: 0, canvas2d: 0 }, 'the 2D background is paused too')
  await restore()
  await app.waitForText('WebGL ativo')
  await pause(300)
  assert.deepEqual(await drawings(), { webgl: 0, canvas2d: 0 }, 'it comes back paused')

  await app.press('Escape', 'Escape', 27)
  await pause(1000)
  assert.ok((await drawings()).webgl >= watch.least)
  await lose()
  await waitFor(async () => !(await hasWebgl()), 'the 2D background')
  const fallback = await drawings()
  assert.equal(fallback.webgl, 0)
  assert.ok(fallback.canvas2d >= watch.least)
  await shot('fallback')
  await restore()
  await waitFor(hasWebgl, 'the fluid to come back')
  assert.ok((await drawings()).webgl >= watch.least)
  assert.deepEqual(app.problems, [])
})

test('the focus follows the screen, and the tip of the console never covers the module', async () => {
  await app.evaluate(() => document.getElementById('console-library').focus())
  await app.press('Enter', 'Enter', 13)
  await isFocused('MAIN')
  await app.press('Escape', 'Escape', 27)
  await isFocused('console-library')

  await app.click('Configurações')
  await isFocused('MAIN')
  await pause(800) // the console shrinks to a bar
  const tipOf = (id) => app.evaluate((id) => getComputedStyle(document.querySelector(`#console-${id} .console-tooltip`)).opacity, id)
  await app.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 640, y: 300 })
  await pause(300)
  assert.equal(await tipOf('settings'), '0', 'the tip goes away with the pointer')
  // The pointer stays over the bar after the click
  const { x, y } = await app.evaluate(() => {
    const box = document.getElementById('console-library').getBoundingClientRect()
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  })
  await app.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  await app.clickAt({ x, y })
  await pause(600)
  const tip = await app.evaluate(() => {
    const node = document.querySelector('#console-library .console-tooltip')
    const tip = node.getBoundingClientRect()
    const overlaps = (selector) => {
      const box = document.querySelector(selector).getBoundingClientRect()
      return tip.left < box.right && tip.right > box.left && tip.top < box.bottom && tip.bottom > box.top
    }
    return { module: overlaps('.module-frame'), back: overlaps('.back-to-menu') }
  })
  assert.equal(await tipOf('library'), '1')
  assert.deepEqual(tip, { module: false, back: false })
  await app.click('Menu principal')
  await isFocused('console-library')
})

test('the main volume in the settings is the one of the session, and is saved', async () => {
  await app.click('Configurações')
  await app.evaluate(() => {
    const input = document.querySelector('input[aria-label="Volume geral"]')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '0.4')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await waitFor(async () => (await app.evaluate(() => window.api.getSettings())).masterVolume === 0.4, 'the volume to be saved')
  await app.click('Investigações')
  await app.waitForText('Preparo') // still open since the first test
  assert.equal(await app.evaluate(() => document.querySelector('input[aria-label="Volume geral"]').value), '0.4')
  await app.click('Menu principal')
  await isFocused('console-investigations')
  await pause(800) // the bar grows into the menu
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

test('a refused shader also gives way to the 2D background', async () => {
  // Without its link, a program never gets the LINK_STATUS it needs
  await app.send('Page.addScriptToEvaluateOnNewDocument', {
    source: 'WebGL2RenderingContext.prototype.linkProgram = () => {}; WebGLRenderingContext.prototype.linkProgram = () => {}'
  })
  await app.evaluate(() => { window.isOldPage = true })
  await app.send('Page.reload')
  await openingIsOver()
  await app.click('Configurações')
  await app.waitForText('Modo simples (2D)')
})
