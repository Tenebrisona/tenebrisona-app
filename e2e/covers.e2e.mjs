/**
 * The images of the sounds: found in the file, beside it and in a search, chosen and removed by the Keeper.
 * The answers of the internet are made here. Each test goes on from the one before.
 */
import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { writeVbrMp3 } from './audio-files.mjs'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'

/** Smaller than what the app takes from a search, which icon.png is not. */
const ICON = join(import.meta.dirname, '..', 'docs', 'assets', 'logo.png')
let dir, vite, app
const path = (...parts) => join(dir, ...parts)
const run = (fn, ...args) => app.evaluate(fn, ...args)

/** What the providers say from now on: 'found', 'nothing' or 'offline'. */
let mode = 'found'
const answerWith = (next) => { mode = next }
/** Every address that the app asked for. */
let asked = []
/** The words of each search since the last call. */
const takeSearches = () => {
  const searches = asked.filter(({ hostname, pathname }) => hostname === 'api.openverse.org' && !pathname.endsWith('/thumb/'))
  asked = []
  return searches.map(({ searchParams }) => searchParams.get('q'))
}
/** Six good images, and one that a redirect takes out of the hosts that the app trusts. */
const RESULTS = Array.from({ length: 7 }, (_, i) => ({
  id: `0000000${i}-0000-4000-8000-000000000000`, title: `Storm ${i + 1}`, creator: 'Ana Prado',
  license: 'by', license_version: '4.0', foreign_landing_url: `https://example.org/storm/${i}`, mature: false, tags: []
}))
const NOTHING = { 'api.openverse.org': { results: [] }, 'api.artic.edu': { data: [] }, 'collectionapi.metmuseum.org': { total: 0, objectIDs: null }, 'musicbrainz.org': { releases: [] } }

/** Stands for the internet: the address that the app wanted comes in `for`. */
const internet = createServer((request, response) => {
  const url = new URL(new URL(request.url, 'http://localhost').searchParams.get('for'))
  asked.push(url)
  if (mode === 'offline') return response.destroy()
  if (url.pathname.includes('/00000006-')) return response.writeHead(302, { Location: 'https://example.org/stolen.png' }).end()
  if (url.pathname.endsWith('/thumb/')) return response.end(readFileSync(ICON))
  const isFound = mode === 'found' && url.hostname === 'api.openverse.org'
  response.setHeader('Content-Type', 'application/json')
  response.end(JSON.stringify(isFound ? { results: RESULTS } : NOTHING[url.hostname] ?? { batchcomplete: true }))
})
/** The app asks as always, and only the address changes on the way out. */
const preloadSource = (port) => `
  const { app, net } = require('electron')
  app.whenReady().then(() => {
    const request = net.request.bind(net)
    net.request = ({ url, ...options }) => request({ ...options, url: 'http://127.0.0.1:${port}/?for=' + encodeURIComponent(url) })
  })
`

/** Puts an image inside an MP3, as a player that writes tags does. */
function tagWithCover(file, image) {
  const body = Buffer.concat([Buffer.from('\0image/png\0\x03\0', 'latin1'), image])
  const frame = Buffer.concat([Buffer.from('APIC'), Buffer.alloc(6), body])
  frame.writeUInt32BE(body.length, 4)
  const head = Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, ...[21, 14, 7, 0].map((bits) => (frame.length >> bits) & 127)])
  writeFileSync(file, Buffer.concat([head, frame, readFileSync(file)]))
}

/** The image in the row of a sound: its width in pixels, 0 for the icon, null without the row. */
const coverOf = (title) => run((title) => {
  const row = [...document.querySelectorAll('.library-list > li')].find((item) => item.querySelector('.library-title span').textContent === title)
  if (!row) return null
  const image = row.querySelector('.sound-cover img')
  return image ? image.naturalWidth : 0
}, title)
const waitForCover = (title) => waitFor(async () => (await coverOf(title)) > 0, `the cover of ${title}`)
const inEditor = () => run(() => {
  const editor = document.querySelector('dialog[open] .cover-editor')
  return { text: editor?.innerText ?? '', image: editor?.querySelector('.sound-cover img')?.naturalWidth ?? 0 }
})
const waitForEditor = (text) => waitFor(async () => (await inEditor()).text.includes(text), `"${text}" in the editor`)
const focused = () => run(() => document.activeElement.getAttribute('aria-label') ?? document.activeElement.textContent)
const importAs = async (type, ...files) => {
  await run((type) => {
    const select = document.querySelector('.library-import select')
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, type)
    select.dispatchEvent(new Event('change', { bubbles: true }))
  }, type)
  await app.chooseFiles('.library-import input[type=file]', files)
}
const editorCloses = () => waitFor(() => run(() => document.querySelector('dialog[open]') === null), 'the editor to close')
const saved = () => readdirSync(path('data', 'covers'))
const shot = async (name) => {
  if (!process.env.E2E_SHOTS) return
  for (const [width, height] of [[800, 600], [1280, 720]]) {
    await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await run(() => (document.querySelector('.cover-search') ?? document.querySelector('.cover-facts'))?.scrollIntoView({ block: 'nearest' }))
    await new Promise((resolve) => setTimeout(resolve, 400))
    await app.screenshot(join(process.env.E2E_SHOTS, `covers-${name}-${width}.png`))
  }
}

before(async () => {
  dir = createDataDir()
  await new Promise((resolve) => internet.listen(0, '127.0.0.1', resolve))
  writeFileSync(path('internet.cjs'), preloadSource(internet.address().port))
  mkdirSync(path('album'))
  mkdirSync(path('sons'))
  writeVbrMp3(path('sons', 'Hino.mp3'), { seconds: 3 })
  tagWithCover(path('sons', 'Hino.mp3'), readFileSync(ICON))
  writeTone(path('album', 'Valsa.wav'), { seconds: 2 })
  copyFileSync(ICON, path('album', 'Folder.PNG'))
  for (const name of ['Marcha', '01 - Trovao_final']) writeTone(path('sons', `${name}.wav`), { seconds: 1 })
  process.env.TENEBRISONA_COVER_SEARCH = 'on'
  vite = await startVite()
  app = await launchApp(path('data'), { preload: path('internet.cjs'), openFrom: path('choices.json') })
  await app.click('Liber Azathoth')
  await app.waitForText('Importar como')
})
after(async () => {
  await app?.kill()
  await vite?.close()
  internet.close()
  await removeDir(dir)
})

test('music gets the image of its file or of its folder, and nothing is asked to the internet', async () => {
  await importAs('music', path('sons', 'Hino.mp3'), path('album', 'Valsa.wav'))
  await waitForCover('Hino')
  await waitForCover('Valsa')
  // What somebody says has no image, and is not looked for
  await importAs('voice', path('sons', 'Marcha.wav'))
  await waitFor(async () => (await coverOf('Marcha')) === 0, 'the row of Marcha')
  // The same image is kept once, and no larger than it needs to be
  assert.equal(saved().length, 1)
  assert.ok((await coverOf('Hino')) <= 512)
  assert.deepEqual(takeSearches(), [])
})

test('an effect gets the image of a search, which only has what its clean title means', async () => {
  await importAs('sfx', path('sons', '01 - Trovao_final.wav'))
  await waitForCover('01 - Trovao_final')
  assert.deepEqual(takeSearches(), ['lightning storm'])
  assert.deepEqual(app.problems, [])
})

test('the image takes no height from the rows, and leaves room for the titles of a small window', async () => {
  await app.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 600, deviceScaleFactor: 1, mobile: false })
  const { now, without } = await run(async () => {
    const measure = () => [...document.querySelectorAll('.library-list > li')].map((row) => ({
      height: row.getBoundingClientRect().height, title: row.querySelector('.library-title').getBoundingClientRect().width
    }))
    const now = measure()
    const style = document.createElement('style')
    style.textContent = '.library-list .sound-cover { display: none !important }'
    document.head.append(style)
    const without = measure()
    style.remove()
    return { now, without }
  })
  assert.equal(now.length, 4)
  now.forEach(({ height, title }, i) => {
    assert.equal(height, without[i].height)
    assert.ok(title >= 240, `${title} px for the title`)
  })
  await shot('list')
  await app.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false })
})

test('the Keeper searches and chooses with the keyboard alone', async () => {
  await app.click('Editar Marcha')
  await waitForEditor('Sem imagem.')
  await app.click('Buscar imagem')
  await waitFor(() => run(() => document.activeElement.value === 'Marcha'), 'the field with the title')
  await app.fill('.cover-query input', 'thunder')
  await app.press('Enter', 'Enter', 13)
  await waitForEditor('6 imagens')
  assert.deepEqual(takeSearches(), ['thunder'])
  await shot('results')
  assert.ok(asked.length === 0 && await run(() => !document.body.innerHTML.includes('stolen')))
  // The page never has an address of the internet
  assert.ok(await run(() => [...document.querySelectorAll('.cover-results img')].every(({ src }) => src.startsWith('data:image/png;base64,'))))
  // The button of the search, the three kinds of image, the mood and the first image
  for (let i = 0; i < 7; i++) await app.press('Tab', 'Tab', 9)
  assert.match(await focused(), /^Storm 2, de Ana Prado/)
  await app.press('Enter', 'Enter', 13)
  await waitForEditor('Storm 2, de Ana Prado. Licença: CC BY 4.0.')
  await waitFor(async () => (await inEditor()).image > 0, 'the image in the editor')
  await waitFor(async () => (await focused()) === 'Buscar imagem', 'the focus back on the button')
  assert.ok((await coverOf('Marcha')) > 0)
  await shot('credit')
})

test('it says when there is nothing, and when there is no internet', async () => {
  await app.click('Buscar imagem')
  answerWith('nothing')
  await app.fill('.cover-query input', 'xyzzy')
  await app.press('Enter', 'Enter', 13)
  await waitForEditor('Nenhuma imagem para “xyzzy”')
  await shot('nothing')
  answerWith('offline')
  await app.press('Enter', 'Enter', 13)
  await waitForEditor('A busca não respondeu')
  assert.ok(await run(() => document.querySelector('.cover-status').getBoundingClientRect().bottom <=
    document.querySelector('.library-footer').getBoundingClientRect().top), 'the answer is behind the buttons')
  await shot('offline')
})

test('an image of the computer replaces it, a file that is not one is refused, and removing asks for no other', async () => {
  writeFileSync(path('falsa.png'), '<svg onload="alert(1)"/>')
  writeFileSync(path('choices.json'), JSON.stringify([path('falsa.png'), path('grande.png')]))
  await app.screenshot(path('grande.png'))
  await app.click('Enviar imagem')
  await waitForEditor('O app não consegue usar este arquivo')
  assert.match((await inEditor()).text, /Storm 2/)
  await app.click('Enviar imagem')
  await waitForEditor('Escolhida por você no computador.')
  await waitFor(async () => (await inEditor()).image === 512, 'a smaller copy of the image')
  await app.click('Remover imagem')
  await waitForEditor('Sem imagem.')
  await waitFor(async () => (await focused()) === 'Buscar imagem', 'the focus on a button that is still there')
  await app.click('Salvar')
  await editorCloses()
  assert.equal(await coverOf('Marcha'), 0)

  answerWith('found')
  takeSearches()
  await app.reload()
  await app.click('Liber Azathoth')
  await waitForCover('Hino')
  await new Promise((resolve) => setTimeout(resolve, 1000))
  assert.equal(await coverOf('Marcha'), 0)
  assert.deepEqual(takeSearches(), [])
})

test('leaving the editor without saving gives back the image from before', async () => {
  const before = await coverOf('Hino')
  const files = saved()
  const source = () => run(() => document.querySelector('.library-list .sound-cover img')?.src)
  const image = await source()
  await app.click('Editar Hino')
  await waitForEditor('Buscar imagem')
  // The search follows the title that is being written, until the Keeper writes another one
  const title = 'dialog[open] .editor-identity input'
  const looksFor = (text) => waitFor(() => run((text) => document.querySelector('.cover-query input').value === text, text), `"${text}" in the search`)
  await app.click('Buscar imagem')
  await looksFor('Hino')
  await app.fill(title, 'Chuva no telhado')
  await looksFor('Chuva no telhado')
  await app.fill('.cover-query input', 'rain')
  await app.fill(title, 'Vento')
  await waitFor(() => run((title) => document.querySelector(title).value === 'Vento', title), 'the last title')
  await looksFor('rain')
  await app.click('Remover imagem')
  await waitForEditor('Sem imagem.')
  await waitFor(async () => (await coverOf('Hino')) === 0, 'the row without its image')
  await app.click('Cancelar')
  await app.waitForText('Descartar')
  await app.click('Descartar')
  await editorCloses()
  await waitForCover('Hino')
  assert.equal(await coverOf('Hino'), before)
  assert.equal(await source(), image)
  assert.deepEqual(saved(), files)
})

test('the image of a removed sound goes away when no other uses it', async () => {
  assert.equal(saved().length, 1)
  for (const title of ['Hino', 'Valsa', '01 - Trovao_final']) {
    await app.click(`Remover ${title}`)
    await app.click('Remover som')
    await waitFor(async () => (await coverOf(title)) === null, `${title} to go away`)
  }
  await waitFor(async () => saved().length === 0, 'the folder of covers to be empty')
  assert.deepEqual(app.problems, [])
})
