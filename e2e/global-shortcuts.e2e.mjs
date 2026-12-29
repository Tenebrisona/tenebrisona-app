/** The shortcuts that answer with another program in focus: off by default, held only in an investigation, and given back. */
import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'

let dir, vite, app

/**
 * Takes the place of the keys of the system, which other suites and whoever uses
 * the computer would share. V is of "another program".
 */
const fakeKeys = () => {
  const path = join(dir, 'fake-keys.cjs')
  writeFileSync(path, `const { existsSync, readFileSync, rmSync, writeFileSync } = require('node:fs')
const { globalShortcut } = require('electron')
const keys = new Map()
const save = () => writeFileSync(${JSON.stringify(heldFile())}, JSON.stringify([...keys.keys()]))
globalShortcut.register = (key, callback) => { if (key === 'Alt+Shift+V') return false; keys.set(key, callback); save(); return true }
globalShortcut.unregister = (key) => { keys.delete(key); save() }
setInterval(() => {
  if (!existsSync(${JSON.stringify(pressFile())})) return
  const key = readFileSync(${JSON.stringify(pressFile())}, 'utf8')
  if (!key) return
  rmSync(${JSON.stringify(pressFile())})
  keys.get(key)?.()
}, 20)`)
  return path
}
const heldFile = () => join(dir, 'held.json')
const pressFile = () => join(dir, 'press')
const held = () => (existsSync(heldFile()) ? JSON.parse(readFileSync(heldFile(), 'utf8') || '[]') : [])
const press = async (key) => {
  writeFileSync(pressFile(), key)
  await waitFor(async () => !existsSync(pressFile()), 'the press')
}
const waitHeld = (count) => waitFor(async () => held().length === count, `${count} keys held`)
const tension = () => app.evaluate(async () => {
  const { level, isVacuum, isPushing, lastPush } = (await import('/src/state/mythos.store.ts')).useMythosStore.getState()
  return { level, isVacuum, isPushing, lastPush }
})
const waitTension = (part) => waitFor(async () => {
  const now = await tension()
  return Object.entries(part).every(([name, value]) => now[name] === value)
}, JSON.stringify(part))
const shot = (name) => process.env.E2E_SHOTS && app.screenshot(join(process.env.E2E_SHOTS, `global-${name}.png`))
const choose = (mode) => app.evaluate((mode) => document.querySelector(`input[name=global-shortcuts][value=${mode}]`).click(), mode)
const setSize = async (width, height) => {
  await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  await sleep(400)
}
const openSettings = async () => {
  await app.click('Configurações')
  await app.click('Biblioteca & Atalhos', '.settings-tabs')
  await app.waitForText('Atalhos fora do app')
}

before(async () => {
  dir = createDataDir()
  vite = await startVite()
  writeTone(join(dir, 'tone.wav'), { seconds: 2, amplitude: 0.2, sampleRate: 8000 })
  app = await launchApp(join(dir, 'data'), { preload: fakeKeys() })
  await app.evaluate(async (path) => {
    await window.api.importAsset({ title: 'Porta rangendo', type: 'sfx', file_path: path })
    await window.api.createInvestigation({ title: 'A Cor que Caiu do Céu', type: 'oneshot', notes: '' })
  }, join(dir, 'tone.wav').replaceAll('\\', '/'))
  await app.reload()
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

test('off by default, and an investigation takes no key of the system', async () => {
  await app.click('Investigações')
  await app.click('Abrir A Cor que Caiu do Céu')
  await app.click('Ao Vivo', '.session-modes')
  await waitFor(() => app.evaluate(() => document.querySelector('.sfx-button') !== null), 'the session')
  assert.deepEqual(held(), [])
  await app.click('Preparo', '.session-modes')
  await app.click('Menu principal')
})

test('Settings tells which key is taken, and does not keep the others', async () => {
  await openSettings()
  await choose('alt-shift')
  await app.waitForText('sem efeito fora do app: Alt+Shift+V')
  await waitFor(() => app.evaluate(async () => (await window.api.getSettings()).globalShortcuts === 'alt-shift'), 'the choice saved')
  await waitHeld(0)
  await app.evaluate(() => document.querySelector('#settings-global-shortcuts').scrollIntoView())
  await shot('settings-1280')
  await setSize(800, 600)
  await app.evaluate(() => document.querySelector('.is-global').scrollIntoView())
  await shot('settings-800')
  assert.equal(await app.evaluate(() => [...document.querySelectorAll('.is-global kbd')].some((node) => node.getBoundingClientRect().right > node.closest('div').querySelector('dd').getBoundingClientRect().left)), false)
  await setSize(1280, 720)
})

test('in an investigation, the keys run the session', async () => {
  await app.click('Investigações')
  await waitHeld(16)
  await app.click('Ao Vivo', '.session-modes')
  await waitFor(() => app.evaluate(() => document.querySelector('.sfx-button') !== null), 'the session')
  await app.waitForText('sem efeito fora do app: Alt+Shift+V')
  const isNoticeSeen = () => app.evaluate(() => {
    const { left, top, width, height } = document.querySelector('.session-notices .message')?.getBoundingClientRect() ?? {}
    return width > 0 && document.elementFromPoint(left + width / 2, top + height / 2)?.closest('.session-notices') !== null
  })
  await waitFor(isNoticeSeen, 'the notice in sight')
  await shot('live-1280')
  await setSize(800, 600)
  await waitFor(isNoticeSeen, 'the notice in sight at 800x600')
  await shot('live-800')
  await setSize(1280, 720)

  await press('Alt+Shift+W')
  await waitTension({ level: 2 })
  await press('Alt+Shift+R')
  await waitTension({ isPushing: true })
  await press('Alt+Shift+F')
  await waitTension({ isPushing: false, lastPush: 'fail' })
  await press('Alt+Shift+L')
  await waitFor(() => app.evaluate(async () => (await import('/src/state/volume.store.ts')).useVolumeStore.getState().dialogueMode === true), 'the dialogue mode')
  await press('Alt+Shift+1')
  await waitFor(() => app.evaluate(() => document.querySelector('.sfx-button').classList.contains('is-playing')), 'the effect')
})

test('a reload and the main menu give the keys back', async () => {
  await app.click('Preparo', '.session-modes')
  await app.click('Menu principal')
  await waitHeld(0)
  await app.click('Investigações')
  await waitHeld(16)
  await app.reload()
  await waitHeld(0)
  assert.deepEqual(app.problems, [])
})
