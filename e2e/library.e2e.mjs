/**
 * The library with thousands of sounds: it opens at once, only the rows near the view
 * are in the page, and the keyboard still goes through all of them.
 * Each test goes on from the one before.
 */
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'

const COUNT = 2000
/** It was 6 to 9 s with every row in the page, and is under 1 s without. Loose, for a busy computer. */
const OPEN_LIMIT_MS = 3000
let dir, vite, app, choices

const path = (...parts) => join(dir, ...parts)
/** Sorted as their numbers. Some names wrap, so that the rows are not all of one height. */
const title = (i) => `Som ${String(i).padStart(4, '0')}${i % 7 ? '' : ', o sino da capela submersa que toca sozinho antes da maré'}`
const file = (i) => path('sons', `${i}.wav`)

const run = (fn, ...args) => app.evaluate(fn, ...args)
const settle = () => run(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 100)))))
const tab = () => app.press('Tab', 'Tab', 9)
const shiftTab = async () => {
  const key = { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, modifiers: 8 }
  await app.send('Input.dispatchKeyEvent', { ...key, type: 'keyDown' })
  await app.send('Input.dispatchKeyEvent', { ...key, type: 'keyUp' })
}
/** The focused control, the number of its sound and its place as a screen reader hears it. */
const focused = () => run(() => {
  const node = document.activeElement
  const row = node.closest('[data-sound]')
  return {
    label: node.getAttribute('aria-label'),
    sound: row ? Number(/Som (\d{4})/.exec(row.textContent)?.[1]) : null,
    position: row ? Number(row.getAttribute('aria-posinset')) : null
  }
})
const waitForFocus = async (label) => {
  let last
  try {
    await waitFor(async () => (last = (await focused()).label) === label, `the focus on "${label}"`)
  } catch (cause) {
    throw new Error(`The focus is on "${last}", and not on "${label}"`, { cause })
  }
}
const scrollList = async (part) => {
  await run((part) => {
    const list = document.querySelector('.library-list')
    list.scrollTop = (list.scrollHeight - list.clientHeight) * part
  }, part)
  await settle()
}
/** The sounds in view, from the top, and the tallest stretch of the list without a row. */
const inView = () => run(() => {
  const list = document.querySelector('.library-list')
  const box = list.getBoundingClientRect()
  const rows = [...list.children].map((row) => ({ row, box: row.getBoundingClientRect() }))
    .filter(({ box: row }) => row.bottom > box.top && row.top < box.bottom)
  let hole = 0
  let end = box.top
  for (const { box: row } of rows) {
    hole = Math.max(hole, row.top - end)
    end = row.bottom
  }
  return {
    sounds: rows.map(({ row }) => Number(/Som (\d{4})/.exec(row.textContent)?.[1])),
    hole: Math.max(hole, list.scrollTop + list.clientHeight < list.scrollHeight - 1 ? box.bottom - end : 0),
    mounted: list.children.length
  }
})
const shot = async (name) => {
  if (!process.env.E2E_SHOTS) return
  for (const [width, height] of [[800, 600], [1280, 720]]) {
    await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await new Promise((resolve) => setTimeout(resolve, 400))
    await app.screenshot(join(process.env.E2E_SHOTS, `library-long-${name}-${width}.png`))
  }
}

before(async () => {
  dir = createDataDir()
  choices = path('choices.json')
  vite = await startVite()
  app = await launchApp(path('data'), { openFrom: choices })
  mkdirSync(path('sons'))
  writeTone(file(0), { seconds: 0.01, sampleRate: 8000 })
  const tone = readFileSync(file(0))
  for (let i = 1; i < COUNT; i++) writeFileSync(file(i), tone)
  const sounds = Array.from({ length: COUNT }, (_, i) => ({ title: title(i), file_path: file(i), type: ['sfx', 'music', 'ambience', 'voice'][i % 4] }))
  await run(async (sounds) => {
    for (const [i, sound] of sounds.entries()) {
      const { asset } = await window.api.importAsset(sound)
      if (sound.type === 'music') await window.api.updateAsset(asset.id, { bpm: 90, key: 'Am' })
      if (i % 40 === 0) await window.api.updateAsset(asset.id, { tags: ['Maré'] })
    }
  }, sounds)
  await app.reload()
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

test('the library with 2000 sounds opens at once, with only the rows near the view', async (t) => {
  const took = await run(async () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    const start = performance.now()
    document.getElementById('console-library').click()
    // Until the rows are there, the panel has stopped and the page draws again
    while (!document.querySelector('.library-list > li')) await frame()
    while (getComputedStyle(document.querySelector('.module-frame')).opacity !== '1') await frame()
    await frame()
    await frame()
    return Math.round(performance.now() - start)
  })
  t.diagnostic(`library with ${COUNT} sounds, from the click until it can be used: ${took} ms`)
  assert.ok(took < OPEN_LIMIT_MS, `it took ${took} ms`)
  await app.waitForText(`${COUNT} sons`)
  const { mounted } = await inView()
  assert.ok(mounted < 80, `${mounted} rows in the page`)
  assert.equal(await run(() => document.querySelector('.library-list > li').getAttribute('aria-setsize')), String(COUNT))
  await shot('top')
})

test('every stretch of the list has its rows, and scrolling back finds the same place', async () => {
  for (const part of [0.1, 0.5, 0.501, 0.9, 1, 0.3, 0]) {
    await scrollList(part)
    const { hole, sounds, mounted } = await inView()
    assert.ok(hole < 2 && sounds.length > 3 && mounted < 80, JSON.stringify({ part, hole, sounds, mounted }))
  }
  await scrollList(1)
  assert.equal((await inView()).sounds.at(-1), COUNT - 1)
  await scrollList(0.5)
  await shot('middle')
  // A step up moves the sounds by that step, and not somewhere else
  const before = (await inView()).sounds[0]
  await run(() => (document.querySelector('.library-list').scrollTop -= 300))
  await settle()
  const moved = before - (await inView()).sounds[0]
  assert.ok(moved > 0 && moved <= 8, `${moved} sounds up`)
})

test('Tab goes through the rows in order, also far down and after scrolling away', async () => {
  await scrollList(0)
  await run((label) => document.querySelector(`[aria-label="${label}"]`).focus(), `Editar ${title(0)}`)
  let last = 1
  for (let i = 0; i < 150; i++) {
    await tab()
    const { position } = await focused()
    assert.ok(position === last || position === last + 1, `from the row ${last} to ${position}`)
    last = position
  }
  assert.ok(last > 25, `only got to the row ${last}`)

  const here = await focused()
  await scrollList(1)
  assert.deepEqual(await focused(), here, 'the focused row left the page')
  await tab()
  assert.ok([here.position, here.position + 1].includes((await focused()).position))
  for (let i = 0; i < 20; i++) await shiftTab()
  assert.ok((await focused()).position < here.position)
  assert.notEqual((await focused()).position, null)
})

test('Tab comes into the list at its first sound, wherever it was scrolled', async () => {
  await scrollList(0.6)
  await run(() => document.querySelector('.library-tag-filter').focus())
  await tab()
  assert.equal((await focused()).position, 1)
})

test('search, type and tag filter the whole list, and count it', async (t) => {
  const type = async (value) => {
    await app.fill('input[type=search]', value)
    if (value === '') await app.press('Backspace', 'Backspace', 8)
    await settle()
  }
  const started = Date.now()
  await type('som 1999')
  await app.waitForText(`1 de ${COUNT} sons`)
  t.diagnostic(`filter down to one sound: ${Date.now() - started} ms`)
  assert.deepEqual((await inView()).sounds, [1999])
  await type('maré')
  await app.waitForText(`de ${COUNT} sons`)
  await app.click('Limpar busca')
  await app.click('Voz', '.segments')
  await app.waitForText(`500 de ${COUNT} sons`)
  await scrollList(1)
  assert.equal((await inView()).sounds.at(-1), 1999)
  await app.click('Todos', '.segments')
  await app.waitForText(`${COUNT} sons`)
})

test('editing and removing a sound in the middle keep the focus near it', async () => {
  await scrollList(0.5)
  const sound = (await inView()).sounds[2]
  await app.click(`Editar ${title(sound)}`)
  await app.waitForText('Usar o áudio inteiro')
  await scrollList(0) // the list moves under the dialog
  await app.click('Cancelar')
  await waitForFocus(`Editar ${title(sound)}`)

  await app.click(`Remover ${title(sound)}`)
  await app.waitForText('Remover da biblioteca?')
  await scrollList(1)
  await app.click('Remover som')
  await waitForFocus(`Editar ${title(sound + 1)}`)
  await app.waitForText(`${COUNT - 1} sons`)
})

test('a sound just imported is brought into view and takes the focus', async () => {
  await scrollList(0)
  writeTone(path('Zumbido.wav'), { seconds: 1 })
  await app.chooseFiles('.library-file input', [path('Zumbido.wav')])
  await app.waitForText('Importado como Música: Zumbido')
  await app.click('Mostrar Zumbido na lista')
  await waitForFocus('Editar Zumbido')
  await settle()
  assert.equal(await run(() => {
    const list = document.querySelector('.library-list').getBoundingClientRect()
    const row = document.querySelector('.library-list > li.is-found').getBoundingClientRect()
    return row.top >= list.top - 1 && row.bottom <= list.bottom + 1
  }), true)
})

test('a file found again from its row, far down, keeps the focus there', async () => {
  const sound = 1500
  renameSync(file(sound), path('outro.wav'))
  await app.click('Menu principal')
  await app.click('Liber Azathoth')
  await app.waitForText('1 som com arquivo não encontrado')
  await app.fill('input[type=search]', 'som 15')
  await app.waitForText(`de ${COUNT} sons`)
  writeFileSync(choices, JSON.stringify([path('outro.wav')]))
  // Far down among the 100 and tantos that match
  await waitFor(async () => {
    if ((await inView()).sounds.includes(sound)) return true
    await run(() => (document.querySelector('.library-list').scrollTop += 300))
    return false
  }, `the row of the sound ${sound}`)
  await app.click(`Localizar arquivo de ${title(sound)}`)
  await waitForFocus(`Editar ${title(sound)}`)
  assert.deepEqual(app.problems, [])
})

test('with a large zoom the panel scrolls instead of the list, and the rows still follow', async () => {
  await app.fill('input[type=search]', 'som')
  await app.send('Emulation.setDeviceMetricsOverride', { width: 640, height: 480, deviceScaleFactor: 1, mobile: false })
  await settle()
  for (const part of [0.5, 1, 0.2]) {
    await run((part) => {
      const panel = document.querySelector('.module-panel')
      panel.scrollTop = (panel.scrollHeight - panel.clientHeight) * part
    }, part)
    await settle()
    // A row under the middle of the screen
    assert.equal(await run(() => document.elementFromPoint(320, 200)?.closest('[data-sound], .library-list')?.matches('li')), true, `at ${part}`)
    assert.ok((await run(() => document.querySelectorAll('.library-list > li').length)) < 80)
  }
  assert.deepEqual(app.problems, [])
})
