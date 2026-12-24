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
  const scroll = async () => {
    await run((part) => {
      const list = document.querySelector('.library-list')
      list.scrollTop = (list.scrollHeight - list.clientHeight) * part
    }, part)
    await settle()
  }
  await scroll()
  // The rows that came into view may be taller than expected, and move the end
  if (part === 1) await scroll()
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
/** What the keyboard moves with, by the names that the DevTools protocol wants. */
const KEY_CODES = { PageUp: 33, PageDown: 34, End: 35, Home: 36, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 }
const CTRL = 2
const key = async (name, { modifiers = 0, times = 1 } = {}) => {
  const event = { key: name, code: name, windowsVirtualKeyCode: KEY_CODES[name], modifiers }
  // Held down, the system repeats the press and lets go once
  for (let i = 0; i < times; i++) await app.send('Input.dispatchKeyEvent', { ...event, type: 'rawKeyDown', autoRepeat: i > 0 })
  await app.send('Input.dispatchKeyEvent', { ...event, type: 'keyUp' })
}
/** Where the list stopped, and whether the row with the focus is whole in view. */
const atRest = async () => {
  let last = null
  await waitFor(async () => {
    const before = last
    last = await run(() => document.querySelector('.library-list').scrollTop)
    if (before === last) return true
    await new Promise((resolve) => setTimeout(resolve, 150))
    return false
  }, 'the list to stop')
  return run(() => {
    const list = document.querySelector('.library-list')
    const box = list.getBoundingClientRect()
    const row = document.activeElement.closest('[data-sound]')?.getBoundingClientRect()
    return { top: list.scrollTop, isInView: !!row && row.top >= box.top - 1 && row.bottom <= box.bottom + 1, mounted: list.children.length }
  })
}
/** Focuses a control of a sound, going first to where its row should be. */
const focusOn = (label) => waitFor(() => run((label, count) => {
  const list = document.querySelector('.library-list')
  const node = list.querySelector(`[aria-label="${label}"]`)
  if (!node) list.scrollTop = list.scrollHeight * Number(/Som (\d{4})/.exec(label)[1]) / count
  node?.focus()
  node?.closest('li').scrollIntoView({ block: 'nearest' })
  return node !== null
}, label, COUNT), `the control "${label}"`)
/** Counts each time that the focus goes to nothing, and the most rows ever in the page. */
const watchList = () => run(() => {
  window.listWatch?.stop()
  const list = document.querySelector('.library-list')
  const seen = { lost: 0, most: list.children.length }
  const onFocusOut = (event) => { if (!event.relatedTarget) seen.lost++ }
  const observer = new MutationObserver(() => {
    seen.most = Math.max(seen.most, list.children.length)
    if (document.activeElement === document.body) seen.lost++
  })
  document.addEventListener('focusout', onFocusOut)
  observer.observe(list, { childList: true })
  window.listWatch = { seen, stop: () => { observer.disconnect(); document.removeEventListener('focusout', onFocusOut) } }
})
const assertWatched = async () => {
  const { lost, most } = await run(() => {
    window.listWatch.stop()
    return window.listWatch.seen
  })
  assert.equal(lost, 0, 'the focus went to nothing')
  assert.ok(most < 80, `${most} rows in the page`)
}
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
  // Six or seven controls in each row
  assert.ok(last > 20, `only got to the row ${last}`)

  const here = await focused()
  await scrollList(1)
  assert.deepEqual(await focused(), here, 'the focused row left the page')
  await tab()
  assert.ok([here.position, here.position + 1].includes((await focused()).position))
  for (let i = 0; i < 20; i++) await shiftTab()
  assert.ok((await focused()).position < here.position)
  assert.notEqual((await focused()).position, null)
})

test('the row with the focus stays in the page while the wheel goes to the far end and back', async () => {
  await scrollList(0)
  await focusOn(`Remover ${title(5)}`)
  await watchList()
  const here = await focused()
  const { x, y } = await run(() => {
    const { left, top, width, height } = document.querySelector('.library-list').getBoundingClientRect()
    return { x: left + width / 2, y: top + height / 2 }
  })
  for (const [deltaY, part] of [[400_000, 1], [-400_000, 0], [30_000, null], [-30_000, 0]]) {
    await app.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY })
    await waitFor(() => run((part) => {
      const { scrollTop, scrollHeight, clientHeight } = document.querySelector('.library-list')
      return part === null ? scrollTop > 10_000 : Math.abs(scrollTop - (scrollHeight - clientHeight) * part) < 100
    }, part), 'the wheel to scroll')
    await settle()
    assert.deepEqual(await focused(), here)
  }
  await assertWatched()
})

test('the arrows, Page Down, Page Up, Home and End move the focus between rows that were not in the page', async () => {
  await focusOn(`Editar ${title(0)}`)
  await watchList()
  const at = async (sound, label = `Editar ${title(sound)}`) => {
    const { isInView, mounted } = await atRest()
    assert.deepEqual(await focused(), { label, sound, position: sound + 1 })
    assert.ok(isInView, `the sound ${sound} is out of view`)
    assert.ok(mounted < 80, `${mounted} rows in the page`)
  }
  await key('ArrowUp')
  await at(0)
  await key('ArrowDown')
  await at(1)
  await key('End')
  await at(COUNT - 1)
  await key('ArrowDown')
  await at(COUNT - 1)
  await key('ArrowUp')
  await at(COUNT - 2)
  await key('Home')
  await at(0)

  const perView = (await inView()).sounds.length
  let last = 0
  for (let i = 0; i < 5; i++) {
    await key('PageDown')
    const { sound } = await focused()
    assert.ok(sound - last >= perView / 2 && sound - last <= perView + 1, `${sound - last} rows, and ${perView} in view`)
    await at(sound)
    last = sound
  }
  await key('PageUp')
  const { sound } = await focused()
  assert.ok(last - sound >= perView / 2 && last - sound <= perView + 1, `${last - sound} rows back`)
  await at(sound)

  // From a row left far behind, the list comes back to its neighbour
  await scrollList(1)
  await key('ArrowDown')
  await at(sound + 1)
  // And Tab goes on from there
  await key('End')
  await at(COUNT - 1)
  await shiftTab()
  assert.equal((await focused()).position, COUNT)
  await assertWatched()
})

test('a key keeps to the same button, and to Edit in a row without it', async () => {
  await focusOn(`Remover ${title(8)}`)
  await key('ArrowDown')
  assert.equal((await focused()).label, `Remover ${title(9)}`)
  // Only a music has the button of its matches
  const matches = await run(() => {
    const button = document.activeElement.closest('li').querySelector('[data-control=matches]')
    button.focus()
    return button.getAttribute('aria-label')
  })
  assert.match(matches, /Som 0009/)
  await key('ArrowDown')
  assert.equal((await focused()).label, `Editar ${title(10)}`)
})

test('a key held down goes row by row without losing the focus or the view', async (t) => {
  await focusOn(`Editar ${title(0)}`)
  await atRest()
  await watchList()
  const started = Date.now()
  await key('ArrowDown', { times: 120 })
  t.diagnostic(`120 repeated presses: ${Date.now() - started} ms`)
  assert.equal((await focused()).sound, 120)
  assert.equal((await atRest()).isInView, true)
  await key('PageDown', { times: 40 })
  assert.ok((await focused()).sound > 250)
  assert.equal((await atRest()).isInView, true)
  await key('ArrowUp', { times: 30 })
  assert.equal((await atRest()).isInView, true)
  await assertWatched()
})

test('the list glides after the focus, and jumps with reduced motion', async () => {
  const setMotion = (motion) => run(async (motion) => {
    const { useMotionStore } = await import('/src/state/motion.store.ts')
    const before = useMotionStore.getState().preference
    useMotionStore.getState().setPreference(motion)
    return before
  }, motion)
  /** How many places the list is drawn at after a page down. */
  const steps = async () => {
    await focusOn(`Editar ${title(200)}`)
    await key('PageDown')
    await atRest()
    await run(() => {
      const list = document.querySelector('.library-list')
      const places = new Set([list.scrollTop])
      window.listPlaces = places
      list.addEventListener('scroll', () => places.add(list.scrollTop))
    })
    await key('PageDown')
    assert.equal((await atRest()).isInView, true)
    return run(() => window.listPlaces.size - 1)
  }
  const before = await setMotion('full')
  try {
    const glide = await steps()
    assert.ok(glide > 3, `${glide} steps`)
    // To the ends, only the last rows glide by
    for (const name of ['End', 'Home']) {
      await run(() => window.listPlaces.clear())
      await key(name)
      assert.equal((await atRest()).isInView, true)
      const middle = await run(() => {
        const { scrollHeight } = document.querySelector('.library-list')
        return [...window.listPlaces].filter((top) => top > scrollHeight * 0.05 && top < scrollHeight * 0.95).length
      })
      // Where it left from
      assert.ok(middle <= 1, `${name} drew the list at ${middle} places on the way`)
    }
    await setMotion('reduced')
    const jump = await steps()
    // One more when a row on the way was not as tall as expected
    assert.ok(jump >= 1 && jump <= 2, `${jump} steps`)
  } finally {
    await setMotion(before)
  }
})

test('the slider, the search, a dialog and the keys with Ctrl keep their own meaning', async () => {
  const slider = `Volume de ${title(12)}`
  await focusOn(slider)
  const volume = () => run(() => Number(document.activeElement.value))
  await key('Home')
  assert.equal(await volume(), 0)
  await key('ArrowUp')
  assert.equal(await volume(), 0.01)
  await key('PageUp')
  assert.ok(await volume() > 0.05)
  await key('End')
  assert.equal(await volume(), 1)
  assert.equal((await focused()).label, slider)

  await focusOn(`Editar ${title(12)}`)
  for (const name of ['ArrowDown', 'PageDown', 'End']) await key(name, { modifiers: CTRL })
  await key('ArrowRight')
  assert.equal((await focused()).label, `Editar ${title(12)}`)

  await app.click(`Remover ${title(12)}`)
  await app.waitForText('Remover da biblioteca?')
  for (const name of ['ArrowDown', 'End']) await key(name)
  assert.equal(await run(() => document.activeElement.closest('dialog[open]') !== null), true)
  await app.click('Cancelar')
  await waitForFocus(`Remover ${title(12)}`)

  await run(() => document.querySelector('input[type=search]').focus())
  await key('ArrowDown')
  assert.equal(await run(() => document.activeElement.type), 'search')
})

test('a screen reader gets one list with the place of each row, and the tags in lists of their own', async () => {
  await focusOn(`Editar ${title(0)}`)
  await key('End')
  await atRest()
  await app.send('Accessibility.enable')
  const { nodes } = await app.send('Accessibility.getFullAXTree')
  await app.send('Accessibility.disable')
  const byId = new Map(nodes.map((node) => [node.nodeId, node]))
  const role = (node) => (node.ignored ? null : node.role.value)
  /** Through what only groups. */
  const childrenOf = (node) => node.childIds.map((id) => byId.get(id)).filter(Boolean).flatMap((child) => (child.ignored ? childrenOf(child) : [child]))
  const lists = nodes.filter((node) => role(node) === 'list')
  const named = (name) => lists.filter((node) => node.name?.value === name)

  assert.equal(named('Sons').length, 1)
  const rows = childrenOf(named('Sons')[0])
  assert.deepEqual([...new Set(rows.map(role))], ['listitem'])
  // The protocol leaves the position out of the tree, so it comes from the element behind each item
  const places = []
  for (const { backendDOMNodeId } of rows) {
    const { object } = await app.send('DOM.resolveNode', { backendNodeId: backendDOMNodeId })
    const { result } = await app.send('Runtime.callFunctionOn', {
      objectId: object.objectId, returnByValue: true,
      functionDeclaration: 'function () { return [this.ariaPosInSet, this.ariaSetSize, /Som (\\d{4})/.exec(this.textContent)[1]].map(Number) }'
    })
    places.push(result.value)
  }
  assert.equal(places.length, await run(() => document.querySelector('.library-list').children.length))
  for (const [position, size, sound] of places) assert.deepEqual([position, size], [sound + 1, COUNT])
  assert.deepEqual([places[0][0], places.at(-1)[0]], [1, COUNT])

  // The first sound has a tag, and is always in the page
  assert.ok(named('Tags').length >= 1)
  for (const tags of named('Tags')) assert.deepEqual(childrenOf(tags).map(role), ['listitem'])
  assert.deepEqual(app.problems, [])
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
  const sound = 1550
  renameSync(file(sound), path('outro.wav'))
  await app.click('Menu principal')
  await app.click('Liber Azathoth')
  await app.waitForText('1 som com arquivo não encontrado')
  await app.fill('input[type=search]', 'som 15')
  await app.waitForText(`de ${COUNT} sons`)
  await settle()
  writeFileSync(choices, JSON.stringify([path('outro.wav')]))
  // Far down: the titles with a word that starts with 15 come first, in order
  await waitFor(async () => {
    if ((await inView()).sounds.includes(sound)) return true
    await run(() => (document.querySelector('.library-list').scrollTop += 150))
    await settle()
    return false
  }, `the row of the sound ${sound}`)
  await app.click(`Localizar arquivo de ${title(sound)}`)
  await waitForFocus(`Editar ${title(sound)}`)
  assert.deepEqual(app.problems, [])
})

test('with a large zoom the panel scrolls instead of the list, and the rows still follow', async () => {
  await app.fill('input[type=search]', 'som')
  // The list follows the search a moment later, and more so on a busy computer
  await app.waitForText(`${COUNT - 1} de ${COUNT} sons`)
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
  // A page is what the panel shows: both rows would fit in it
  await run((label) => document.querySelector(`.library-list [aria-label="${label}"]`)?.focus(), await run(() =>
    document.elementFromPoint(320, 200).closest('[data-sound]').querySelector('[data-control=edit]').getAttribute('aria-label')))
  const top = () => run(() => document.activeElement.closest('[data-sound]').getBoundingClientRect().top + document.querySelector('.module-panel').scrollTop)
  const label = () => run(() => document.activeElement.getAttribute('aria-label'))
  const left = await label()
  const from = await top()
  await key('PageDown')
  await settle()
  await new Promise((resolve) => setTimeout(resolve, 1000))
  const page = (await top()) - from
  const { height, isInView } = await run(() => {
    const panel = document.querySelector('.module-panel').getBoundingClientRect()
    const row = document.activeElement.closest('[data-sound]').getBoundingClientRect()
    return { height: panel.height, isInView: row.top >= panel.top - 1 && row.bottom <= panel.bottom + 1 }
  })
  assert.ok(page > 0 && page < height, `${page} px of ${height} px, from ${left} to ${await label()}`)
  assert.equal(isInView, true)
  assert.deepEqual(app.problems, [])
})
