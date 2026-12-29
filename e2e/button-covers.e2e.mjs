/** The covers under the buttons of an investigation: which one, never in the way of the text, and never moving a button. */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'
import { giveCovers } from './sample-covers.mjs'

/** [title, type, look]. White is the worst image for a light text; without a look, the button stays plain. */
const SOUNDS = [
  ['Violoncelo', 'music', 'white'], ['Valsa', 'music', 'stripes'], ['Silêncio', 'music', null],
  ['Chuva', 'ambience', 'white'], ['Vento', 'ambience', null],
  ['Porta', 'sfx', 'white'], ['Tiro', 'sfx', null], ['Sussurro', 'voice', 'white']
]
const [CELLO, WALTZ, SILENCE, RAIN, WIND, DOOR, SHOT] = SOUNDS.keys()
const SIZES = [[800, 600], [1280, 720], [1920, 1080]]
const MIN_CONTRAST = 4.5

let dir, vite, app, ids
const run = (fn, ...args) => app.evaluate(fn, ...args)
const setSize = async ([width, height]) => {
  await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  await sleep(400)
}
const moveMouse = async (x, y) => {
  await app.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  await sleep(300)
}
const DECK_BUTTONS = { Cenas: '.scene-button', Playlists: '.playlist-strip .strip-button', Loops: '.loop-button' }
const hover = async (selector) => {
  const { x, y } = await run((selector) => {
    const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect()
    return { x: x + width / 2, y: y + height / 2 }
  }, selector)
  await moveMouse(x, y)
}
/** The id of the sound whose cover is under a button, or null. */
const coverIn = (selector, text) => run((selector, text) => {
  const button = [...document.querySelectorAll(selector)].find((node) => node.textContent.includes(text))
  if (!button) throw new Error(`no ${text} in ${selector}`)
  return Number(/cover\/(\d+)/.exec(button.querySelector('.cover-backdrop > img')?.src)?.[1]) || null
}, selector, text)
const waitForImages = () => waitFor(() => run(() => {
  const images = [...document.querySelectorAll('.cover-backdrop > img')].filter((image) => image.checkVisibility())
  return images.length > 0 && images.every(({ complete, naturalWidth }) => complete && naturalWidth > 0)
}), 'the images')
/** Which deck is in sight matters only in a small window. */
const openDeck = async (name) => {
  if (await run(() => document.querySelector('.deck-tabs')?.checkVisibility())) await app.click(name, '.deck-tabs')
}

/** The lowest contrast of each text over a cover. The text goes away for a moment, and what is under it is read pixel by pixel. */
async function contrasts() {
  await run(() => {
    window.texts = [...document.querySelectorAll(':has(> .cover-backdrop)')].filter((node) => node.checkVisibility()).flatMap((node) => {
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
      const found = []
      while (walker.nextNode()) {
        const range = document.createRange()
        range.selectNodeContents(walker.currentNode)
        const parent = walker.currentNode.parentElement
        const clip = node.getBoundingClientRect()
        const box = range.getBoundingClientRect()
        // The buttons that move a card have a face of their own
        if (parent.closest('button') !== node.closest('button')) continue
        const left = Math.max(box.left, clip.left + 2), right = Math.min(box.right, clip.right - 2)
        const top = Math.max(box.top, clip.top + 2), bottom = Math.min(box.bottom, clip.bottom - 2)
        if (right > left && bottom > top) found.push({ text: walker.currentNode.data, color: getComputedStyle(parent).color, left, top, width: right - left, height: bottom - top })
      }
      return found
    })
    const style = Object.assign(document.createElement('style'), { id: 'no-text', textContent: ':has(> .cover-backdrop) > :not(.cover-backdrop, .scene-progress) { opacity: 0 !important }' })
    document.head.append(style)
  })
  await sleep(250)
  const { data } = await app.send('Page.captureScreenshot', { format: 'png' })
  return run(async (data) => {
    document.getElementById('no-text').remove()
    const image = new Image()
    image.src = `data:image/png;base64,${data}`
    await image.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height })
    const draw = canvas.getContext('2d', { willReadFrequently: true })
    draw.drawImage(image, 0, 0)
    const channel = (value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
    const luminance = ([r, g, b]) => 0.2126 * channel(r / 255) + 0.7152 * channel(g / 255) + 0.0722 * channel(b / 255)
    return window.texts.map(({ text, color, left, top, width, height }) => {
      const ink = luminance(color.match(/[\d.]+/g).map(Number))
      // Only whole pixels: one that is partly outside may have the border of the button in it
      const [x, y] = [Math.ceil(left), Math.ceil(top)]
      const { data: pixels } = draw.getImageData(x, y, Math.max(1, Math.floor(left + width) - x), Math.max(1, Math.floor(top + height) - y))
      let worst = Infinity
      for (let i = 0; i < pixels.length; i += 4) {
        const under = luminance(pixels.subarray(i, i + 3))
        worst = Math.min(worst, (Math.max(ink, under) + 0.05) / (Math.min(ink, under) + 0.05))
      }
      return { text, contrast: Math.round(worst * 100) / 100 }
    })
  }, data)
}
async function assertReadable(state) {
  const measured = await contrasts()
  assert.ok(measured.length > 0, `${state}: nothing was measured`)
  console.log(`  ${state}: ${measured.length} texts, the lowest at ${Math.min(...measured.map(({ contrast }) => contrast))}:1`)
  assert.deepEqual(measured.filter(({ contrast }) => contrast < MIN_CONTRAST), [], state)
}

before(async () => {
  dir = createDataDir()
  vite = await startVite()
  for (const i of SOUNDS.keys()) writeTone(join(dir, `${i}.wav`), { seconds: 30, amplitude: 0.2, sampleRate: 8000 })
  app = await launchApp(join(dir, 'data'))
  ids = await run(async (dir, sounds) => {
    const ids = []
    for (const [i, [title, type]] of sounds.entries()) ids.push((await window.api.importAsset({ title, type, file_path: `${dir}/${i}.wav` })).asset.id)
    return ids
  }, dir.replaceAll('\\', '/'), SOUNDS)
  await giveCovers(app, SOUNDS.flatMap(([, , look], i) => (look ? [[ids[i], look]] : [])))
  await run(async (ids, { CELLO, WALTZ, SILENCE, RAIN, WIND, DOOR, SHOT }) => {
    const { id: investigation_id } = await window.api.createInvestigation({ title: 'Capas', type: 'campaign', notes: '' })
    const layer = (sound, enabled = 1) => ({ asset_id: ids[sound], volume: 1, enabled })
    await window.api.createScene({
      investigation_id, kind: 'continuous', name: 'Porto', music_mode: 'track', playlist_id: null, music_asset_id: ids[WALTZ], music_volume: 1, mythos_level: null,
      ambience_layers: [layer(WIND), layer(RAIN)], stings: [layer(DOOR)], sting_min_interval_s: 300, sting_max_interval_s: 600, crossfade_ms: 500
    })
    await window.api.createScene({ investigation_id, name: 'Ritual', steps: [
      { delay_ms: 0, kind: 'level', level: 2 }, { delay_ms: 0, kind: 'effect', asset_id: ids[SHOT] }, { delay_ms: 90_000, kind: 'effect', asset_id: ids[DOOR] }
    ] })
    await window.api.createScene({ investigation_id, name: 'Calmaria', steps: [{ delay_ms: 0, kind: 'effect', asset_id: ids[SHOT] }] })
    const { id } = await window.api.createPlaylist({ investigation_id, name: 'Viagem', mode: 'loop' })
    for (const [position, sound] of [SILENCE, CELLO, WALTZ].entries()) await window.api.addPlaylistItem({ playlist_id: id, asset_id: ids[sound], position })
  }, ids, { CELLO, WALTZ, SILENCE, RAIN, WIND, DOOR, SHOT })
  await app.reload()
  await app.click('Investigações')
  await app.click('Abrir Capas')
  await app.click('Ao Vivo', '.session-modes')
  await waitFor(() => run(() => document.querySelectorAll('.scene-button').length === 3 && document.querySelectorAll('.sfx-button').length === 3), 'the data')
  await sleep(700)
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

test('each button shows the cover of its own sound, and stays plain without one', async () => {
  await setSize([1280, 720])
  await waitForImages()
  assert.equal(await coverIn('.sfx-button', 'Porta'), ids[DOOR])
  assert.equal(await coverIn('.sfx-button', 'Tiro'), null)
  assert.equal(await coverIn('.loop-button', 'Violoncelo'), ids[CELLO])
  assert.equal(await coverIn('.loop-button', 'Vento'), null)
  assert.equal(await coverIn('.scene-button', 'Porto'), ids[RAIN], 'the first layer with an image')
  assert.equal(await coverIn('.scene-button', 'Ritual'), ids[DOOR], 'the first step with an image')
  assert.equal(await coverIn('.scene-button', 'Calmaria'), null)
  assert.equal(await coverIn('.playlist-strip .strip-button', 'Viagem'), ids[CELLO], 'the first track with an image')
})

test('the cover of a playlist follows its track', async () => {
  const track = async (sound, expected) => {
    await waitFor(() => run((title) => document.querySelector('.playlist-strip .strip-detail')?.textContent.includes(title), SOUNDS[sound][0]), SOUNDS[sound][0])
    assert.equal(await coverIn('.playlist-strip .strip-button', 'Viagem'), expected)
  }
  await app.click('Viagem', '.playlist-strip')
  await track(SILENCE, null)
  await app.click('Próxima faixa', '.now-playing')
  await track(CELLO, ids[CELLO])
  await app.click('Próxima faixa', '.now-playing')
  await track(WALTZ, ids[WALTZ])
  await app.click('Viagem', '.playlist-strip')
})

for (const size of SIZES) {
  const name = size.join('x')

  test(`${name}: a cover changes no size, and nothing scrolls`, async () => {
    await setSize(size)
    for (const deck of ['Cenas', 'Playlists', 'Loops']) {
      await openDeck(deck)
      await waitForImages()
      const { withCovers, without, scrolls } = await run(() => {
        const measure = () => [...document.querySelectorAll('.feature-soundboard button')].filter((node) => node.checkVisibility()).map((node) => {
          const { x, y, width, height } = node.getBoundingClientRect()
          return [node.title, x, y, width, height, node.scrollWidth, node.scrollHeight].join(' ')
        })
        const panel = document.querySelector('.module-panel')
        const scrolls = [panel, ...document.querySelectorAll('.live-deck')]
          .filter((node) => node.scrollWidth > node.clientWidth || node.scrollHeight > node.clientHeight).map((node) => node.className)
        const withCovers = measure()
        // Out of the page, not only hidden: the styles ask whether a button has one
        const layers = [...document.querySelectorAll('.cover-backdrop')].map((node) => [node, node.parentElement])
        layers.forEach(([node]) => node.remove())
        const without = measure()
        layers.forEach(([node, parent]) => parent.append(node))
        return { withCovers, without, scrolls }
      })
      assert.deepEqual(withCovers, without, deck)
      assert.deepEqual(scrolls, [], deck)
    }
    await openDeck('Cenas')
  })

  test(`${name}: every text over a white cover has ${MIN_CONTRAST}:1, at rest, under the cursor and playing`, async () => {
    await setSize(size)
    await moveMouse(1, 1)
    for (const deck of ['Cenas', 'Playlists', 'Loops']) {
      await openDeck(deck)
      await waitForImages()
      await assertReadable(`${deck} at rest`)
      const selector = DECK_BUTTONS[deck]
      for (const target of [selector, '.sfx-button']) {
        await hover(target)
        await assertReadable(`${target} under the cursor`)
      }
      await moveMouse(1, 1)
    }

    await openDeck('Cenas')
    for (const scene of ['Porto', 'Ritual']) await app.click(scene, '.scene-strip')
    await waitFor(() => run(() => document.querySelectorAll('.scene-button.is-running').length === 2), 'both scenes')
    await app.click('Porta', '.soundboard-grid')
    await openDeck('Playlists')
    await app.click('Viagem', '.playlist-strip')
    await app.click('Próxima faixa', '.now-playing')
    for (const deck of ['Cenas', 'Playlists', 'Loops']) {
      await openDeck(deck)
      if (deck === 'Loops') await run(() => [...document.querySelectorAll('.loop-button')].find(({ title }) => title === 'Violoncelo').click())
      await waitForImages()
      await sleep(300)
      await assertReadable(`${deck} playing`)
      // The cursor stays on the button that was just clicked
      for (const target of [`${DECK_BUTTONS[deck]}:is([aria-pressed='true'], .is-running):has(> .cover-backdrop)`, `.sfx-button.is-playing:has(> .cover-backdrop)`]) {
        await hover(target)
        await assertReadable(`${target} playing under the cursor`)
      }
      await moveMouse(1, 1)
      if (process.env.E2E_SHOTS) await app.screenshot(join(process.env.E2E_SHOTS, `button-covers-${size[0]}-${deck}.png`))
    }
    await openDeck('Cenas')
    // The progress is over the cover and under the name: with equal layers, the last in the page is on top
    assert.ok(await run(() => {
      const [progress, cover, text] = ['.scene-progress', '.cover-backdrop', '.strip-name'].map((part) => document.querySelector(`.scene-button.is-running:has(.scene-progress) ${part}`))
      const over = (a, b) => {
        const [above, below] = [a, b].map((node) => Number(getComputedStyle(node).zIndex))
        return above > below || (above === below && Boolean(b.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING))
      }
      return over(progress, cover) && over(text, progress)
    }))
    await app.click('Parar tudo')
    await waitFor(() => run(() => !document.querySelector('.is-running, .playlist-strip [aria-pressed=true]')), 'the silence')
  })
}

test('Preparo has the covers in the sounds, and at the top of the cards, as readable', async () => {
  await app.click('Preparo', '.session-modes')
  for (const size of SIZES) {
    await setSize(size)
    for (const [tab, selector, text, expected] of [
      ['Sons', '.sfx-button', 'Porta', DOOR], ['Sons', '.loop-button', 'Chuva', RAIN],
      ['Playlists', '.deck-heading', 'Viagem', CELLO], ['Cenas', '.deck-heading', 'Porto', RAIN]
    ]) {
      await app.click(tab, '.session-tabs')
      await waitForImages()
      assert.equal(await coverIn(selector, text), ids[expected], tab)
      await assertReadable(`${size[0]}, ${tab}`)
    }
  }
})

test('an image that is gone leaves the plain button in its place, and the next one is shown', async () => {
  await app.click('Ao Vivo', '.session-modes')
  await waitForImages()
  const setFile = (file) => run(async (id, file) => {
    const { useAudioStore } = await import('/src/state/audio.store.ts')
    const before = useAudioStore.getState().assets.find((asset) => asset.id === id).cover_file
    useAudioStore.setState(({ assets }) => ({ assets: assets.map((asset) => (asset.id === id ? { ...asset, cover_file: file } : asset)) }))
    return before
  }, ids[DOOR], file)
  const measure = () => run(() => [...document.querySelectorAll('.sfx-button')].map((node) => {
    const { x, y, width, height } = node.getBoundingClientRect()
    return [node.title, x, y, width, height].join(' ')
  }))
  const places = await measure()
  const folder = join(dir, 'data', 'covers')
  const files = readdirSync(folder).map((file) => [file, readFileSync(join(folder, file))])
  for (const [file] of files) rmSync(join(folder, file))
  const good = await setFile('gone.png')
  await waitFor(async () => (await coverIn('.sfx-button', 'Porta')) === null, 'the image to leave')
  assert.deepEqual(await measure(), places)
  for (const [file, bytes] of files) writeFileSync(join(folder, file), bytes)
  await setFile(good)
  await waitFor(async () => (await coverIn('.sfx-button', 'Porta')) === ids[DOOR], 'the new image')
  await waitForImages()
  assert.deepEqual(await measure(), places)
})
