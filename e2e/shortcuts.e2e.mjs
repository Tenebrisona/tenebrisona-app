/** WCAG 2.1.4: the single-key shortcuts can ask for Alt or be turned off, at once and after a restart. */
import assert from 'node:assert/strict'
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'

const ALT = 1
const CTRL = 2

let dir, vite, app
const shot = (name) => process.env.E2E_SHOTS && app.screenshot(join(process.env.E2E_SHOTS, `shortcuts-${name}.png`))

/**
 * A preload for the main process. It tells each time the menu of the window shows
 * up, and presses Alt the native way when asked: keys sent over the DevTools
 * protocol never reach the menu.
 */
const watchMenu = () => {
  const path = join(dir, 'watch-menu.cjs')
  writeFileSync(path, `const { existsSync, rmSync } = require('node:fs')
require('electron').app.on('browser-window-created', (_event, window) => setInterval(() => {
  if (window.isDestroyed()) return
  if (window.isMenuBarVisible()) { console.log('MENU_BAR_SHOWN'); window.setMenuBarVisibility(false) }
  if (!existsSync(${JSON.stringify(altRequest())})) return
  rmSync(${JSON.stringify(altRequest())})
  window.focus()
  window.webContents.focus()
  window.webContents.sendInputEvent({ type: 'rawKeyDown', keyCode: 'Alt', modifiers: ['alt'] })
  setTimeout(() => window.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Alt' }), 50)
}, 20))`)
  return path
}
const altRequest = () => join(dir, 'press-alt')
const menuShown = () => app.output.join('').split('MENU_BAR_SHOWN').length - 1
const pressAltNatively = async () => {
  writeFileSync(altRequest(), '')
  await waitFor(() => !existsSync(altRequest()), 'the main process to press Alt')
  await sleep(500)
}

const key = (type, key, code, windowsVirtualKeyCode, modifiers = 0) =>
  app.send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode, modifiers })
const tap = async (...args) => {
  await key('rawKeyDown', ...args)
  await key('keyUp', ...args)
}
const Q = ['q', 'KeyQ', 81]
const W = ['w', 'KeyW', 87]
const E = ['e', 'KeyE', 69]
const V = ['v', 'KeyV', 86]
const R = ['r', 'KeyR', 82]
const S = ['s', 'KeyS', 83]
const ONE = ['1', 'Digit1', 49]
const F1 = ['F1', 'F1', 112]
const ESCAPE = ['Escape', 'Escape', 27]
const altDown = () => key('rawKeyDown', 'Alt', 'AltLeft', 18, ALT)
const altUp = () => key('keyUp', 'Alt', 'AltLeft', 18)
const withAlt = async (what) => {
  await altDown()
  await tap(...what, ALT)
  await altUp()
}

const tension = () => app.evaluate(async () => {
  const { level, isVacuum, isPushing, lastPush } = (await import('/src/state/mythos.store.ts')).useMythosStore.getState()
  return { level, isVacuum, isPushing, lastPush }
})
const calm = () => app.evaluate(async () => (await import('/src/state/mythos.store.ts')).useMythosStore.getState().dispatch({ type: 'reset' }))
const scene = () => app.evaluate(async () => (await import('/src/features/soundboard/scene-player.ts')).useScenePlayer.getState().running?.scene.name ?? null)
const effectPlayed = () => app.evaluate(() => document.querySelector('.sfx-button').classList.contains('is-playing'))
const stopAll = () => app.evaluate(async () => (await import('/src/audio/AssetPlayer.ts')).AssetPlayer.stopAll())

/** What the session says about the keys: the hints in sight and `aria-keyshortcuts`. */
const hints = () => app.evaluate(() => ({
  kbd: [...document.querySelectorAll('.feature-session kbd')].map((node) => node.textContent),
  aria: [...document.querySelectorAll('.feature-session [aria-keyshortcuts]')].map((node) => node.getAttribute('aria-keyshortcuts')),
  titles: [...document.querySelectorAll('.push-answer')].map((node) => node.title),
  cut: [...document.querySelectorAll('.feature-session button')].filter((node) => node.querySelector('kbd') && node.checkVisibility() &&
    (node.scrollWidth > node.clientWidth || node.scrollHeight > node.clientHeight)).map((node) => node.textContent)
}))
const listed = () => app.evaluate(() => [...document.querySelectorAll('.settings-shortcuts dt')].map((node) => [...node.children].map((kbd) => kbd.textContent).join(' ')))

const setSize = async (width, height) => {
  await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  await sleep(400)
}
const openSession = async () => {
  await app.click('Investigações')
  await app.click('Abrir A Cor que Caiu do Céu')
  await app.click('Ao Vivo', '.session-modes')
  await waitFor(() => app.evaluate(() => document.querySelector('.sfx-button') !== null && document.querySelector('.scene-button') !== null), 'the data')
  await sleep(500)
}
/** Leaves the session, changes the choice in Configurações and comes back. */
const choose = async (label) => {
  await app.click('Preparo', '.session-modes')
  await app.click('Menu principal')
  await app.click('Configurações')
  await app.click('Biblioteca & Atalhos', '.settings-tabs')
  await app.click(label === 'Uma tecla' ? 'shortcuts-on' : label)
}
const chooseMode = async (mode) => {
  await waitFor(() => app.evaluate((mode) => {
    const radio = document.querySelector(`input[name=shortcuts][value=${mode}]`)
    radio?.click()
    return radio?.checked
  }, mode), `the choice ${mode}`)
  await waitFor(() => app.evaluate(async (mode) => (await window.api.getSettings()).singleKeyShortcuts === mode, mode), 'the choice saved')
}
const toSettings = async () => {
  await app.click('Preparo', '.session-modes')
  await app.click('Menu principal')
  await app.click('Configurações')
  await app.click('Biblioteca & Atalhos', '.settings-tabs')
  await app.waitForText('Atalhos do teclado')
}
const toSession = async () => {
  await app.click('Investigações')
  await app.click('Ao Vivo', '.session-modes')
  await waitFor(() => app.evaluate(() => document.querySelector('.sfx-button') !== null), 'the session')
  await sleep(400)
}

before(async () => {
  dir = createDataDir()
  vite = await startVite()
  writeTone(join(dir, 'tone.wav'), { seconds: 2, amplitude: 0.2, sampleRate: 8000 })
  app = await launchApp(join(dir, 'data'), { preload: watchMenu() })
  await app.evaluate(async (path) => {
    const { asset } = await window.api.importAsset({ title: 'Porta rangendo', type: 'sfx', file_path: path })
    const { id: investigation_id } = await window.api.createInvestigation({ title: 'A Cor que Caiu do Céu', type: 'oneshot', notes: '' })
    await window.api.createScene({ investigation_id, name: 'O poço', steps: [{ delay_ms: 90_000, kind: 'effect', asset_id: asset.id }] })
    const { id } = await window.api.createPlaylist({ investigation_id, name: 'Noite em Arkham', mode: 'loop' })
    await window.api.addPlaylistItem({ playlist_id: id, asset_id: asset.id, position: 0 })
  }, join(dir, 'tone.wav').replaceAll('\\', '/'))
  await app.reload()
  await openSession()
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

test('by default each key works alone, and Alt opens no menu, whose reload would skip saving', async () => {
  assert.deepEqual((await hints()).kbd.filter((text) => text.includes('Alt')), [])
  await tap(...W)
  assert.equal((await tension()).level, 2)
  await tap(...Q, ALT)
  assert.equal((await tension()).level, 2, 'Alt+Q is not Q')
  await calm()
  await pressAltNatively()
  assert.equal(menuShown(), 0, 'the menu bar showed up')
})

test('with Alt, the keys ask for it, in every hint, and the choice holds at once', async () => {
  await toSettings()
  await chooseMode('alt')
  const list = await listed()
  for (const label of ['Alt+Q', 'Alt+V', 'Alt+L', 'Alt+R', 'S', 'F', 'Alt+1 a 9', 'Alt+N', 'F1 a F9', 'Esc']) assert.ok(list.includes(label), `${label} in ${list}`)
  await shot('settings-1280')
  await setSize(800, 600)
  await shot('settings-800')
  await setSize(1280, 720)
  await toSession()

  const { kbd, aria, titles } = await hints()
  assert.deepEqual([...aria].sort(), ['Alt+1', 'Alt+A', 'Alt+D', 'Alt+E', 'Alt+G', 'Alt+J', 'Alt+L', 'Alt+N', 'Alt+P', 'Alt+Q', 'Alt+R', 'Alt+T', 'Alt+V', 'Alt+W', 'Escape', 'F1'])
  for (const label of ['Alt+1', 'Alt+Q', 'Alt+R', 'Alt+V', 'Alt+N', 'S', 'F', 'F1']) assert.ok(kbd.includes(label), `${label} in ${kbd}`)
  assert.deepEqual(titles, ['Ou S, com R segurado', 'Ou F, com R segurado'])

  for (const single of [W, E, V, R, ONE]) await tap(...single)
  await sleep(200)
  assert.deepEqual(await tension(), { level: 1, isVacuum: false, isPushing: false, lastPush: null })
  assert.equal(await effectPlayed(), false)

  // AltGr arrives as Ctrl+Alt on Windows
  await tap(...W, ALT | CTRL)
  assert.equal((await tension()).level, 1, 'AltGr is not Alt')

  await withAlt(W)
  assert.equal((await tension()).level, 2)
  await withAlt(E)
  assert.equal((await tension()).level, 3)
  await withAlt(V)
  assert.equal((await tension()).isVacuum, true)
  await withAlt(Q)
  assert.equal((await tension()).level, 1)
  await withAlt(ONE)
  await waitFor(effectPlayed, 'the first effect')
  await stopAll()
  await tap(...F1)
  assert.equal(await scene(), 'O poço')
  await tap(...ESCAPE)
  assert.equal(await scene(), null)
  await calm()
})

test('Alt alone opens no menu, and a pushed roll holds after Alt is let go', async () => {
  const before = menuShown()
  await pressAltNatively()
  assert.equal(menuShown(), before, 'the menu bar showed up')
  await withAlt(W)
  assert.equal((await tension()).level, 2)
  await calm()

  await altDown()
  await key('rawKeyDown', ...R, ALT)
  assert.equal((await tension()).isPushing, true)
  await altUp()
  await tap(...S)
  assert.deepEqual([(await tension()).isPushing, (await tension()).lastPush], [false, 'success'])
  await key('keyUp', ...R)
  // R was let go without Alt: it is not stuck, and S answers nothing
  await withAlt(R)
  assert.equal((await tension()).isPushing, true)
  await tap(...S)
  assert.equal((await tension()).isPushing, true, 'S without R held')
  await app.click('Desistir da rolagem')
  await sleep(200)
  assert.equal(menuShown(), before)
  await calm()
})

test('typing never fires, with or without Alt', async () => {
  const typed = async () => {
    for (const modifiers of [0, ALT]) {
      await tap(...W, modifiers)
      await tap(...ONE, modifiers)
    }
  }
  await app.evaluate(() => {
    const input = document.createElement('input')
    input.id = 'typing'
    document.querySelector('.feature-session').append(input)
    input.focus()
  })
  await typed()
  await sleep(200)
  assert.equal((await tension()).level, 1)
  assert.equal(await effectPlayed(), false)
  await app.evaluate(() => document.querySelector('#typing').remove())
})

for (const [width, height] of [[800, 600], [1280, 720]]) {
  test(`${width}x${height}: the longer hints of Alt fit in their buttons`, async () => {
    await setSize(width, height)
    const decks = await app.evaluate(() => [...document.querySelectorAll('.deck-tabs button')].filter((node) => node.checkVisibility()).map(({ textContent }) => textContent))
    for (const deck of decks.length > 0 ? decks : [null]) {
      if (deck) await app.click(deck, '.deck-tabs')
      await shot(`alt-${width}-${deck ?? 'all'}`)
      assert.deepEqual((await hints()).cut, [])
    }
    await app.evaluate(() => document.querySelector('[data-station="chase"]').click())
    await shot(`alt-${width}-chase`)
    assert.deepEqual((await hints()).cut, [])
    await app.evaluate(() => document.querySelector('[data-station="tension"]').click())
    await setSize(1280, 720)
  })
}

test('the choice survives a restart', async () => {
  await app.close()
  app = await launchApp(join(dir, 'data'), { preload: watchMenu() })
  await openSession()
  await waitFor(async () => (await hints()).aria.includes('Alt+W'), 'the saved choice')
  await tap(...W)
  assert.equal((await tension()).level, 1)
  await withAlt(W)
  assert.equal((await tension()).level, 2)
  await calm()
})

test('off leaves no letter or number, and keeps F keys and Esc', async () => {
  await toSettings()
  await chooseMode('off')
  const list = await listed()
  assert.deepEqual(list, ['Esc', 'Setas', 'Page Up Page Down', 'Home End', 'Ctrl+Z', 'Setas', 'F1 a F9', 'Esc'])
  await shot('settings-off')
  await toSession()

  const { kbd, aria, titles } = await hints()
  assert.deepEqual(aria, ['Escape', 'F1'])
  assert.deepEqual(kbd, ['F1'])
  assert.deepEqual(titles, ['', ''])
  await shot('off-1280')
  for (const single of [W, V, R, ONE]) {
    await tap(...single)
    await withAlt(single)
  }
  await sleep(300)
  assert.deepEqual(await tension(), { level: 1, isVacuum: false, isPushing: false, lastPush: null })
  assert.equal(await effectPlayed(), false)
  await tap(...F1)
  assert.equal(await scene(), 'O poço')
  await tap(...ESCAPE)
  assert.equal(await scene(), null)

  await toSettings()
  await chooseMode('on')
  await toSession()
  await tap(...W)
  assert.equal((await tension()).level, 2)
  assert.deepEqual(app.problems, [])
})
