/**
 * Files that moved, as the Keeper sees them: the mark, the session, the search and
 * the option to copy imports. Each test goes on from the one before.
 */
import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'

/** [title, type, seconds]: each length is another size. */
const SOUNDS = [['Chuva', 'ambience', 1], ['Sino', 'sfx', 2], ['Porta', 'sfx', 3]]
let dir, vite, app, choices
const assets = {}
const call = (name, ...args) => app.evaluate((name, args) => window.api[name](...args), name, args)
const choose = (...paths) => writeFileSync(choices, JSON.stringify(paths))
const path = (...parts) => join(dir, ...parts)
const text = (selector) => app.evaluate((selector) =>
  [...document.querySelectorAll(selector)].map((node) => node.innerText.replace(/\s+/g, ' ').trim()).join(' | '), selector)
const waitForIn = async (selector, part) => {
  let last
  try {
    await waitFor(async () => (last = await text(selector)).includes(part), `"${part}" in ${selector}`)
  } catch (cause) {
    throw new Error(`"${part}" is not in ${selector}: ${last}`, { cause })
  }
}
const count = (selector) => app.evaluate((selector) => document.querySelectorAll(selector).length, selector)
const open = async () => {
  app = await launchApp(path('data'), { openFrom: choices })
  await waitFor(() => app.evaluate(() => document.querySelector('.app-console:not([inert])') !== null), 'the opening to end', 30_000)
}
/** The screen in both sizes, to be looked at. */
const shot = async (name) => {
  if (!process.env.E2E_SHOTS) return
  for (const [width, height] of [[800, 600], [1280, 720]]) {
    await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await new Promise((resolve) => setTimeout(resolve, 400))
    await app.screenshot(join(process.env.E2E_SHOTS, `relink-${name}-${width}.png`))
  }
}

before(async () => {
  dir = createDataDir()
  choices = path('choices.json')
  vite = await startVite()
  await open()
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

test('a file that moved while the app was closed is marked when it opens again', async () => {
  for (const [title, type, seconds] of SOUNDS) {
    writeTone(path(`${title}.wav`), { seconds, sampleRate: 8000 })
    assets[title] = (await call('importAsset', { title, type, file_path: path(`${title}.wav`) })).asset
  }
  await call('updateAsset', assets.Sino.id, { volume: 0.4, tags: ['Noite'] })
  const { id } = await call('createInvestigation', { title: 'Casa', type: 'oneshot', notes: '' })
  const playlist = await call('createPlaylist', { investigation_id: id, name: 'Noite', mode: 'oneshot' })
  await call('addPlaylistItem', { playlist_id: playlist.id, asset_id: assets.Chuva.id, position: 0 })
  await call('createScene', { investigation_id: id, name: 'Sinos', steps: [{ kind: 'effect', asset_id: assets.Sino.id, delay_ms: 0 }] })
  await app.close()

  mkdirSync(path('novo', 'fundo'), { recursive: true })
  renameSync(path('Chuva.wav'), path('novo', 'fundo', 'Chuva.wav'))
  renameSync(path('Sino.wav'), path('novo', 'Sino.wav'))
  renameSync(path('Porta.wav'), path('novo', 'Porta velha.wav'))
  await open()
  // Before the library is opened
  await waitFor(async () => (await call('getAllAssets')).every(({ missing_flag }) => missing_flag === 1), 'the check at the start')
})

test('the session tells which sound is missing, and the rest of the scene goes on', async () => {
  await app.click('Investigações')
  await app.click('Abrir Casa')
  await app.click('Playlists', '.session-tabs')
  await waitForIn('.deck-items', 'Arquivo não encontrado')
  await app.click('Cenas', '.session-tabs')
  await waitForIn('.deck-items', 'Arquivo não encontrado')
  await shot('scenes')
  await app.click('Ao Vivo', '.session-modes')
  await app.click('Sinos', '.scene-strip')
  await waitForIn('.session-notices', 'Arquivo não encontrado: "Sino"')
  await app.click('Porta', '.soundboard-grid')
  await waitForIn('.session-notices', 'Arquivo não encontrado: "Porta"')
  await shot('live')
  await app.click('Preparo', '.session-modes')
})

test('the warning of Prep opens the library with only the missing files, and only that time', async () => {
  // One that is in place, so that the filter has something to hide
  writeTone(path('Grilo.wav'), { seconds: 4, sampleRate: 8000 })
  const { asset } = await call('importAsset', { title: 'Grilo', type: 'sfx', file_path: path('Grilo.wav') })
  const loadAssets = () => app.evaluate(async () => { await (await import('/src/state/audio.store.ts')).useAudioStore.getState().loadAssets() })
  await loadAssets()
  const rows = () => app.evaluate(() => [...document.querySelectorAll('.library-list [data-sound]')].length)

  const line = await app.evaluate(() => {
    const button = [...document.querySelectorAll('.readiness.is-line button')].at(-1)
    return { text: button.textContent, label: button.getAttribute('aria-label') }
  })
  assert.equal(line.text, '3 arquivos ausentes')
  assert.ok(line.label.startsWith(`${line.text}: `) && line.label.includes('Sino') && line.label.endsWith('Localizar no Liber Azathoth'), line.label)
  await app.click('3 arquivos ausentes', '.readiness')
  await waitForIn('.library-notice', '3 sons com arquivo não encontrado')
  assert.equal(await rows(), 3)
  await shot('filtered')
  await app.click('Efeitos Nativos', '.liber-tabs')
  await app.click('Biblioteca', '.liber-tabs')
  await waitFor(async () => (await rows()) === 4, 'the library without the filter')

  await app.click('Investigações')
  await app.click('Dossiê', '.session-tabs')
  await waitForIn('.readiness.is-list', '3 arquivos não encontrados (')
  await shot('dossier')
  await app.click('3 arquivos não encontrados', '.readiness')
  await waitFor(async () => (await rows()) === 3, 'the filtered library')

  // The sound leaves the filtered list with its mark, and the focus stays on the page
  mkdirSync(path('outra'))
  copyFileSync(path('novo', 'Sino.wav'), path('outra', 'Sino.wav'))
  choose(path('outra', 'Sino.wav'))
  await app.click('Localizar arquivo de Sino')
  await waitFor(async () => (await rows()) === 2, 'the found one to leave')
  await waitFor(() => app.evaluate(() => document.activeElement.dataset.control === 'edit'), 'the focus on another sound')
  // As it was, for the tests below
  rmSync(path('outra'), { recursive: true })
  await call('deleteAsset', asset.id)
  await app.click('Investigações')
  await loadAssets()
})

test('the library marks them, and the folder brings back what it can', async () => {
  await app.click('Liber Azathoth')
  await waitForIn('.library-notice', '3 sons com arquivo não encontrado')
  assert.equal(await count('.missing-badge'), 3)
  await shot('library')

  choose(path('novo'))
  await app.click('Localizar pasta')
  await waitForIn('.modal', '2 sons de volta: Chuva, Sino')
  await waitForIn('.modal', 'Sem arquivo com o mesmo nome')
  await shot('summary')

  choose(path('novo', 'Porta velha.wav'))
  await app.click('Localizar arquivo de Porta')
  await waitFor(async () => !(await text('.modal')).includes('Localizar arquivo'), 'the last one to leave the list')
  await app.click('Fechar')
  await waitFor(async () => (await count('.missing-badge')) === 0, 'the marks to go away')
  assert.equal(await count('.message.is-warning'), 0)

  const sino = (await call('getAllAssets')).find(({ id }) => id === assets.Sino.id)
  assert.deepEqual([sino.volume, sino.tags, sino.file_path.endsWith('Sino.wav')], [0.4, ['Noite'], true])
})

test('one file is found from its row, and a wrong choice is explained', async () => {
  renameSync(path('novo', 'Sino.wav'), path('novo', 'Badalo.wav'))
  await app.click('Menu principal')
  await app.click('Liber Azathoth')
  await waitForIn('.library-title', 'Arquivo não encontrado')

  choose(path('novo', 'Porta velha.wav'))
  await app.click('Localizar arquivo de Sino')
  await waitForIn('.library-notice', 'já está na biblioteca, como “Porta”')
  choose(path('novo', 'Badalo.wav'))
  await app.click('Localizar arquivo de Sino')
  await waitFor(async () => (await count('.missing-badge')) === 0, 'the mark to go away')
  // It moves in the frame after the mark goes away
  await waitFor(() => app.evaluate(() => document.activeElement.getAttribute('aria-label') === 'Editar Sino'), 'the focus to stay on the row')
})

test('the option copies the next imports, and stays after the app opens again', async () => {
  await app.click('Configurações')
  await app.click('Biblioteca & Atalhos', '.settings-tabs')
  const isChecked = () => app.evaluate(() => document.querySelector('.settings-check input:not(:disabled)')?.checked)
  await waitFor(async () => (await isChecked()) === false, 'the option to be read')
  // The whole label is the target, as for any checkbox
  await app.evaluate(() => document.querySelector('.settings-check span span').click())
  await waitFor(async () => (await call('getSettings')).copyImportsToLibrary, 'the option to be saved')
  await shot('settings')

  writeTone(path('Sirene.wav'), { seconds: 1, frequency: 600 })
  const original = readFileSync(path('Sirene.wav'))
  await app.click('Liber Azathoth')
  await app.chooseFiles('.library-file input', [path('Sirene.wav')])
  await app.waitForText('Importado como Música: Sirene')
  const library = path('data', 'library')
  assert.deepEqual(readdirSync(library).map((name) => readFileSync(join(library, name))), [original])
  renameSync(path('Sirene.wav'), path('novo', 'Sirene.wav'))
  assert.equal((await call('checkAssetFiles')).find(({ title }) => title === 'Sirene').missing_flag, 0)

  await app.close()
  await open()
  await app.click('Configurações')
  await app.click('Biblioteca & Atalhos', '.settings-tabs')
  await waitFor(async () => (await isChecked()) === true, 'the option to still be on')
})

test('with 2000 sounds, the check does not hold the screen', async (t) => {
  await call('updateSettings', { copyImportsToLibrary: false })
  mkdirSync(path('muitos'))
  const paths = Array.from({ length: 2000 }, (_, i) => path('muitos', `som-${i}.wav`))
  writeTone(paths[0], { seconds: 0.01, sampleRate: 8000 })
  const tone = readFileSync(paths[0])
  for (const file of paths) writeFileSync(file, tone)
  await app.evaluate(async (paths) => {
    for (const [i, file_path] of paths.entries()) await window.api.importAsset({ title: `Som ${i}`, type: 'sfx', file_path })
  }, paths)
  await app.reload()

  // The longest the page went without drawing while every file was looked for
  const measure = () => app.evaluate(async () => {
    let longest = 0
    let last = performance.now()
    let isDone = false
    const frame = (now) => {
      longest = Math.max(longest, now - last)
      last = now
      if (!isDone) requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
    const start = performance.now()
    await window.api.checkAssetFiles()
    const took = performance.now() - start
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    isDone = true
    return { took: Math.round(took), longest: Math.round(longest) }
  })
  const present = await measure()
  let start = Date.now()
  await app.click('Liber Azathoth')
  await waitForIn('.feature-library > header', '2004 sons')
  t.diagnostic(`library open with every file in place: ${Date.now() - start} ms`)
  await app.click('Menu principal')
  // Windows refuses while anything still has one of the files open, as an antivirus does
  await waitFor(() => {
    try {
      renameSync(path('muitos'), path('outros'))
      return true
    } catch (error) {
      if (error.code !== 'EPERM' && error.code !== 'EBUSY') throw error
      return false
    }
  }, 'the folder to be free', 30_000)
  const gone = await measure()
  t.diagnostic(`2000 sounds, check: ${JSON.stringify(present)} ms with the files, ${JSON.stringify(gone)} ms without`)
  assert.ok(present.longest < 500 && gone.longest < 500, 'the page froze')

  start = Date.now()
  await app.click('Liber Azathoth')
  await waitForIn('.library-notice', '2000 sons com arquivo não encontrado')
  t.diagnostic(`library open with 2000 missing sounds: ${Date.now() - start} ms`)
  await shot('many')

  choose(path('outros'))
  const searching = Date.now()
  await app.click('Localizar pasta')
  await waitFor(() => app.evaluate(() => document.querySelector('.relink-summary') !== null), 'the summary', 60_000)
  t.diagnostic(`folder search for 2000 sounds, until the summary: ${Date.now() - searching} ms`)
  await waitForIn('.relink-summary', '2000 sons de volta')
})
