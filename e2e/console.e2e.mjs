/** The console between the menu and the modules: every part starts where it was, and nothing stays lit behind. */
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createDataDir, launchApp, removeDir, startVite, waitFor } from './driver.mjs'

const ESCAPE = ['Escape', 'Escape', 27]
const ENTER = ['Enter', 'Enter', 13]
const MODULES = ['investigations', 'library', 'settings']
const SIZES = [[1280, 720], [800, 600]]
const CENTER = { x: 400, y: 300 }

let dir, vite, app
const centerOf = (selector) => app.evaluate((selector) => {
  const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect()
  return { x: x + width / 2, y: y + height / 2 }
}, selector)
const moveTo = ({ x, y }) => app.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
/** As a hand does: the pointer arrives, and then it presses. */
const clickOn = async (selector) => {
  const point = await centerOf(selector)
  await moveTo(point)
  await app.clickAt(point)
}
const isInMenu = (expected) => waitFor(() => app.evaluate((expected) =>
  document.querySelector('.app-stage').classList.contains('is-home') === expected && document.querySelectorAll('.module-frame').length === (expected ? 0 : 1) &&
  document.querySelector('.console-panel').getAnimations({ subtree: true }).every(({ id }) => id !== 'console-morph'), expected), expected ? 'the menu' : 'the module')

/** What is lit, dimmed or raised in the console and in the corners, and where the eye looks. */
const highlights = async () => {
  await sleep(300)
  return app.evaluate(async () => {
    // A busy computer starts the transitions late: only their end tells
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const nodes = [...document.querySelectorAll('.seal, .console-tooltip')]
    await Promise.allSettled(nodes.flatMap((node) => node.getAnimations()).map(({ finished }) => finished))
    const seals = [...document.querySelectorAll('button.console-item')].map((node) => ({ id: node.id, style: getComputedStyle(node.querySelector('.seal')) }))
    return {
      raised: seals.filter(({ style }) => !['none', '1'].includes(style.scale) && Number(style.scale) > 1).map(({ id }) => id),
      dimmed: seals.filter(({ style }) => style.filter !== 'none').map(({ id }) => id),
      corners: [...document.querySelectorAll('.home-seal')].filter((node) => Number(getComputedStyle(node.querySelector('.seal')).scale) > 1).map(({ id }) => id),
      tips: [...document.querySelectorAll('.console-tooltip')].filter((node) => getComputedStyle(node).opacity !== '0').length,
      focused: document.activeElement.id || document.activeElement.tagName,
      focusVisible: document.activeElement.matches(':focus-visible')
    }
  })
}
const CALM = { raised: [], dimmed: [], corners: [], tips: 0 }

before(async () => {
  dir = createDataDir()
  vite = await startVite()
  app = await launchApp(join(dir, 'data'))
  await app.evaluate(async () => {
    await window.api.updateSettings({ motion: 'full' })
    await window.api.createInvestigation({ title: 'A Casa Corbitt', type: 'oneshot', notes: '' })
  })
  await app.reload()
  await waitFor(() => app.evaluate(() => document.getElementById('home-continue') !== null), 'the corners')
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

/** Changes the screen and reads the console in the same instant, before any frame: with the clock of the animations at zero. */
const change = (action) => app.evaluate(async (action) => {
  const read = () => Object.fromEntries([...document.querySelectorAll('.console-panel [data-morph]')].map((node) => {
    const { x, y, width, height } = node.getBoundingClientRect()
    return [node.dataset.morph, { box: [x, y, width, height], opacity: Number(getComputedStyle(node).opacity) }]
  }))
  const before = read()
  if (action === 'back') document.querySelector('.back-to-menu').click()
  else document.getElementById(`console-${action}`).click()
  await Promise.resolve()
  const animations = document.querySelector('.console-panel').getAnimations({ subtree: true }).filter(({ id }) => id === 'console-morph')
  const at = (time) => {
    for (const animation of animations) {
      animation.pause()
      animation.currentTime = time
    }
    return read()
  }
  const targets = () => [...document.querySelectorAll('button.console-item')].map((node) => Object.values(node.getBoundingClientRect().toJSON()))
  const targetsAtStart = targets()
  const start = at(0)
  const path = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].map((share) => at(440 * share))
  const buttons = [...document.querySelectorAll('button.console-item')].map((node) => getComputedStyle(node).transform)
  for (const animation of animations) animation.finish()
  return { before, start, path, end: read(), buttons, targetsAtStart, targetsAtEnd: targets() }
}, action)

for (const [width, height] of SIZES) {
  test(`${width}x${height}: from the menu to a module and back, every part leaves from where it was`, async () => {
    await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await moveTo(CENTER)
    await isInMenu(true)
    const near = (a, b, message) => a.forEach((value, i) => assert.ok(Math.abs(value - b[i]) < 0.75, `${message}: ${a} and ${b}`))
    let menu = null
    for (const module of MODULES) {
      for (const action of [module, 'back']) {
        const { before, start, path, end, buttons, targetsAtStart, targetsAtEnd } = await change(action)
        const name = `${module}, ${action === 'back' ? 'back' : 'in'}`
        assert.deepEqual(Object.keys(start).sort(), ['arc', 'floor', 'investigations', 'library', 'quit', 'settings'], name)
        for (const [part, { box, opacity }] of Object.entries(start)) {
          near(box, before[part].box, `${name}: ${part} jumps`)
          assert.ok(Math.abs(opacity - before[part].opacity) < 0.01, `${name}: ${part} blinks, ${before[part].opacity} to ${opacity}`)
          // Straight to the new place: the distance left only gets smaller
          const left = path.map((places) => Math.hypot(places[part].box[0] - end[part].box[0], places[part].box[1] - end[part].box[1]))
          left.slice(1).forEach((distance, i) => assert.ok(distance <= left[i] + 0.5, `${name}: ${part} goes back, ${left.map(Math.round)}`))
          near(path.at(-1)[part].box, end[part].box, `${name}: ${part} jumps at the end`)
        }
        // The arc and its shadow only fade: scaled, their thin lines would thicken
        for (const part of ['arc', 'floor']) for (const places of path) near(places[part].box.slice(2), before[part].box.slice(2), `${name}: ${part} is scaled`)
        // What is clicked, and what the eye of the eclipse measures, is in its place from the first frame
        assert.deepEqual(targetsAtStart, targetsAtEnd, name)
        // A transform on the button would hold its tip
        assert.ok(buttons.every((transform) => transform === 'none'), name)
        assert.equal(end.quit.opacity, action === 'back' ? 1 : 0)
        if (action === 'back') {
          menu ??= end
          for (const part of Object.keys(end)) near(end[part].box, menu[part].box, `${name}: the menu is another one, ${part}`)
        }
        await isInMenu(action === 'back')
      }
    }
  })
}

test('"Sair" and the title are kept through the change, and the panel leaves with its size', async () => {
  const seen = await app.evaluate(async () => {
    const quit = document.getElementById('console-quit')
    const title = document.querySelector('.title-logo')
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    document.getElementById('console-library').click()
    await wait(1200)
    const isKept = quit === document.getElementById('console-quit') && title === document.querySelector('.title-logo')
    const isTitleHidden = getComputedStyle(title).visibility === 'hidden'
    const isInert = quit.inert
    const frame = document.querySelector('.module-frame')
    const { width } = frame.getBoundingClientRect()
    document.querySelector('.back-to-menu').click()
    let smallest = width
    while (frame.isConnected) {
      smallest = Math.min(smallest, frame.getBoundingClientRect().width || width)
      await new Promise(requestAnimationFrame)
    }
    return { isKept, isTitleHidden, isInert, share: smallest / width, isInertAtHome: document.getElementById('console-quit').inert }
  })
  assert.ok(seen.share > 0.95, `the panel shrinks to ${seen.share}`)
  assert.deepEqual({ ...seen, share: 1 }, { isKept: true, isTitleHidden: true, isInert: true, share: 1, isInertAtHome: false })
  await isInMenu(true)
})

test('the tentacle holds the seals without covering an icon, lights up at the one that is pointed, and is the same after the way back', async () => {
  await app.evaluate(() => { window.tentacle = document.querySelector('.console-tentacle canvas') })
  /** What is drawn at some points of each seal, in radii from its center: [red, green, blue, alpha], from 0 to 255. */
  const look = (points) => app.evaluate(async (points) => {
    const canvas = document.querySelector('.console-tentacle canvas')
    const copy = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height }).getContext('2d')
    const isBlank = () => !copy.getImageData(0, 0, canvas.width, canvas.height).data.some(Boolean)
    // A WebGL drawing can only be read in the frame in which it was made
    for (let tries = 0; tries < 300 && isBlank(); tries++) {
      await new Promise(requestAnimationFrame)
      copy.drawImage(canvas, 0, 0)
    }
    const box = canvas.getBoundingClientRect()
    const scale = canvas.width / box.width
    return [...document.querySelectorAll('.console-body')].map((seal) => {
      const { width } = seal.getBoundingClientRect()
      // The seal moves with the arm inside of its place
      const moved = seal.querySelector('.seal').getBoundingClientRect()
      const [x, y] = [moved.x + (moved.width - width) / 2, moved.y + (moved.height - width) / 2]
      return points.map(([right, down]) => [...copy.getImageData((x + width / 2 * (1 + right) - box.x) * scale, (y + width / 2 * (1 + down) - box.y) * scale, 1, 1).data])
    })
  }, points)
  const settle = () => new Promise((resolve) => setTimeout(resolve, 900))
  const ICON = [[0, 0], [-0.4, 0], [0.4, 0], [0, -0.4], [0, 0.45]]
  const alphas = (seals) => seals.map((points) => points.map((color) => color[3]))

  await moveTo(CENTER)
  // It takes its time to come in, more so without a video card
  await waitFor(async () => (await look([[0, -1.1]]))[3][0][3] > 200, 'the arm to reach the last seal', 60_000)
  await settle()
  const [first, second, third, last] = alphas(await look([...ICON, [0, 1], [0, -0.9], [0, -1.12]]))
  for (const seal of [first, second, third, last]) assert.deepEqual(seal.slice(0, ICON.length), [0, 0, 0, 0, 0])
  // In front of two of them, and behind the others
  for (const seal of [first, third]) assert.ok(seal[5] > 200, JSON.stringify(seal))
  for (const seal of [second, last]) assert.ok(seal[6] === 0 && seal[7] > 120, JSON.stringify(seal))

  const light = async () => (await look([[-0.1, 0.92], [0, 0.95], [0.1, 0.98], [0, 1.02]]))[0].flatMap((color) => color.slice(0, 3)).reduce((sum, value) => sum + value) / 12
  const calm = await light()
  await moveTo(await app.evaluate(() => { const { x, y, width } = document.getElementById('console-investigations').getBoundingClientRect(); return { x: x + width / 2, y: y + 60 } }))
  await settle()
  const lit = await light()
  assert.ok(lit > calm * 1.3, `from ${calm} to ${lit}`)

  await clickOn('#console-library')
  await isInMenu(false)
  assert.equal(await app.evaluate(() => getComputedStyle(document.querySelector('.console-tentacle')).visibility), 'hidden')
  await clickOn('.back-to-menu')
  await isInMenu(true)
  await settle()
  assert.equal(await app.evaluate(() => document.querySelector('.console-tentacle canvas') === window.tentacle), true)
  assert.ok(alphas(await look([[0, 1]]))[0][0] > 200)
})

test('a change in the middle of the way goes on from where it is', async () => {
  const { middle, after } = await app.evaluate(async () => {
    const read = () => [...document.querySelectorAll('.console-body')].map((node) => node.getBoundingClientRect().toJSON())
    document.getElementById('console-library').click()
    await Promise.resolve()
    for (const animation of document.querySelector('.console-panel').getAnimations({ subtree: true })) {
      if (animation.id !== 'console-morph') continue
      animation.pause()
      animation.currentTime = 150
    }
    const middle = read()
    document.querySelector('.back-to-menu').click()
    await Promise.resolve()
    for (const animation of document.querySelector('.console-panel').getAnimations({ subtree: true })) {
      if (animation.id === 'console-morph') animation.currentTime = 0
    }
    return { middle, after: read() }
  })
  middle.forEach(({ x, y, width }, i) => {
    assert.ok(Math.abs(x - after[i].x) < 1 && Math.abs(y - after[i].y) < 1 && Math.abs(width - after[i].width) < 1, `${JSON.stringify(middle[i])} ${JSON.stringify(after[i])}`)
  })
  await isInMenu(true)
})

test('with the mouse, going back lights nothing, even with the pointer over a seal', async () => {
  await app.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false })
  for (let round = 0; round < 2; round++) {
    for (const module of MODULES) {
      await clickOn(`#console-${module}`)
      await isInMenu(false)
      await clickOn('.back-to-menu')
      await isInMenu(true)
      // "Continuar" comes in under the pointer, and is not lit either
      assert.deepEqual(await highlights(), { ...CALM, focused: `console-${module}`, focusVisible: false }, module)
    }
  }
})

test('with the keyboard, going back shows where the focus is, and only there', async () => {
  for (const module of MODULES) {
    await app.press('Tab', 'Tab', 9)
    await app.evaluate((id) => document.getElementById(id).focus(), `console-${module}`)
    await app.press(...ENTER)
    await isInMenu(false)
    // The pointer rests where a seal will be
    await moveTo({ x: 640, y: 500 })
    await app.press(...ESCAPE)
    await isInMenu(true)
    const { raised, dimmed, focused, focusVisible } = await highlights()
    assert.deepEqual({ raised, focused, focusVisible, dimmed: dimmed.length }, { raised: [`console-${module}`], focused: `console-${module}`, focusVisible: true, dimmed: 3 })
    await app.press('ArrowRight', 'ArrowRight', 39)
    assert.equal((await highlights()).raised.length, 1, 'the arrows go on from there')
  }
  await app.evaluate(() => document.activeElement.blur())
})

test('after the change, the pointer lights a seal as soon as it moves', async () => {
  const target = await centerOf('#console-library')
  await clickOn('#console-settings')
  await isInMenu(false)
  await moveTo(target)
  await app.press(...ESCAPE)
  await isInMenu(true)
  await app.evaluate(() => document.activeElement.blur())
  assert.deepEqual((await highlights()).raised, [])
  await moveTo({ x: target.x + 3, y: target.y })
  assert.deepEqual((await highlights()).raised, ['console-library'])
  await moveTo(CENTER)
  assert.deepEqual((await highlights()).raised, [])
})

test('from one module to another, the tip stays with the pointer and leaves with it', async () => {
  await clickOn('#console-investigations')
  await isInMenu(false)
  await clickOn('#console-library')
  await sleep(300)
  const tips = () => app.evaluate(() => [...document.querySelectorAll('.console-tooltip')].filter((node) => getComputedStyle(node).opacity === '1').map((node) => node.textContent))
  assert.deepEqual(await tips(), ['Liber Azathoth'])
  await moveTo(CENTER)
  await sleep(300)
  assert.deepEqual(await tips(), [])
  await clickOn('.back-to-menu')
  await isInMenu(true)
  assert.deepEqual(app.problems.filter((text) => !/webgl/i.test(text)), [])
})

test('the controls that navigate have a sound, and the sliders have none', async () => {
  await clickOn('#console-library')
  await isInMenu(false)
  const marks = (selector) => app.evaluate((selector) => [...document.querySelectorAll(selector)].map((node) => node.dataset.uiSound ?? 'none'), selector)
  assert.deepEqual(await marks('[role=tab]'), ['small', 'small', 'small', 'small'])
  assert.deepEqual(await marks('.back-to-menu'), ['small'])
  await clickOn('[role=tab]:nth-of-type(2)')
  await waitFor(() => app.evaluate(() => document.querySelectorAll('.module-frame input[type=range]').length > 0), 'the psychological effects')
  assert.deepEqual([...new Set(await marks('.module-frame input[type=range]'))], ['none'])
})

test('going back to the menu does not blur the title again', async () => {
  // Blurs as large as these stop the page for almost a second each time that they are drawn
  await isInMenu(false)
  await app.evaluate(() => {
    window.drawnTexts = 0
    const { fillText } = CanvasRenderingContext2D.prototype
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      window.drawnTexts++
      return fillText.apply(this, args)
    }
  })
  await clickOn('.back-to-menu')
  await isInMenu(true)
  const { drawn, shadows, glows } = await app.evaluate(() => ({
    drawn: window.drawnTexts,
    shadows: [...document.querySelectorAll('.title-logo > span')].map((node) => getComputedStyle(node).textShadow).filter((shadow) => shadow !== 'none'),
    // Two canvases, and something in each
    glows: [...document.querySelectorAll('.title-glow')].map((canvas) =>
      canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.some((value) => value > 0))
  }))
  assert.equal(drawn, 0)
  assert.deepEqual(glows, [true, true])
  for (const shadow of shadows) assert.match(shadow, / 0px$/, 'only sharp shadows are left to the page')
})

test('nothing can scroll the window itself, where no bar would bring the header back', async () => {
  for (const [width, height] of [...SIZES, [1600, 1000]]) {
    await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await app.click('Configurações')
    await sleep(1000)
    const scrolled = await app.evaluate(() => {
      // As the focus does with a control at the bottom
      const node = document.querySelector('.app')
      node.scrollTop = 500
      const top = node.scrollTop
      node.scrollTop = 0
      return top
    })
    await app.press(...ESCAPE)
    await app.waitForText('Sair')
    await sleep(1000)
    assert.equal(scrolled, 0, `at ${width}x${height}`)
  }
})
