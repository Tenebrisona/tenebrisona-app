import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'

const LOOPS = ['Chuva', 'Vento no sótão', 'Violoncelo']
const EFFECTS = ['Tiro', 'Porta rangendo', 'Grito', 'Passos', 'Trovão', 'Vidro', 'Relógio', 'Telefone', 'Latido', 'Sino']

let dir, vite, app
const shot = (name) => process.env.E2E_SHOTS && app.screenshot(join(process.env.E2E_SHOTS, `${name}.png`))
const playlists = () => app.evaluate(() => window.api.getPlaylists(1))
const scenes = () => app.evaluate(() => window.api.getScenes(1))
const playback = () => app.evaluate(async () => {
  const { PlaylistPlayer } = await import('/src/audio/PlaylistPlayer.ts')
  return PlaylistPlayer.getState().playback?.asset.title ?? null
})
const runningScene = () => app.evaluate(async () => {
  const { useScenePlayer } = await import('/src/features/soundboard/scene-player.ts')
  return useScenePlayer.getState().running?.scene.name ?? null
})
const tension = () => app.evaluate(async () => {
  const { useMythosStore } = await import('/src/state/mythos.store.ts')
  const { level, isVacuum } = useMythosStore.getState()
  return { level, isVacuum }
})
const isClosed = () => waitFor(() => app.evaluate(() => !document.querySelector('dialog[open]')), 'the dialog to close')
/** Chooses an option of a select by its text, the way a user leaves it. */
const choose = (label, option) => waitFor(() => app.evaluate((label, option) => {
  const select = [...document.querySelectorAll('select')].find((node) => node.getAttribute('aria-label') === label)
  const chosen = [...(select?.options ?? [])].find(({ text }) => text === option)
  if (!chosen) return false
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, chosen.value)
  select.dispatchEvent(new Event('change', { bubbles: true }))
  return true
}, label, option), `option "${option}" of "${label}"`)
const setSize = async (width, height) => {
  await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  await sleep(300)
}
/** Nothing may be wider than its box, and the page itself never scrolls. */
const assertFits = async (scope) => {
  const overflow = await app.evaluate((scope) => {
    const panel = document.querySelector('.module-panel')
    const wide = [...document.querySelectorAll(`${scope}, ${scope} *`)]
      .filter((node) => node.scrollWidth > node.clientWidth + 1 && ['auto', 'scroll'].includes(getComputedStyle(node).overflowX))
      .map((node) => node.className)
    return {
      x: panel.scrollWidth - panel.clientWidth,
      y: panel.scrollHeight - panel.clientHeight,
      page: document.documentElement.scrollWidth - innerWidth,
      wide
    }
  }, scope)
  assert.deepEqual(overflow, { x: 0, y: 0, page: 0, wide: [] })
}

before(async () => {
  dir = createDataDir()
  vite = await startVite()
  for (const name of [...LOOPS, ...EFFECTS]) writeTone(join(dir, `${name}.wav`), { seconds: 2, amplitude: 0.2 })
  app = await launchApp(join(dir, 'data'))
  await app.evaluate(async (dir, loops, effects) => {
    const add = (title, type) => window.api.importAsset({ title, type, file_path: `${dir}/${title}.wav` })
    for (const title of loops) await add(title, title === 'Violoncelo' ? 'music' : 'ambience')
    for (const title of effects) await add(title, 'sfx')
    await window.api.createInvestigation({ title: 'A Casa Corbitt', type: 'campaign', notes: '' })
  }, dir.replaceAll('\\', '/'), LOOPS, EFFECTS)
  await app.reload()
  await app.click('Investigações')
  await app.click('Abrir A Casa Corbitt')
  await app.waitForText('Preparo')
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

test('Ao Vivo leaves out the decks without anything, and gives their room to the effects', async () => {
  await app.click('Ao Vivo', '.session-modes')
  await app.waitForText('Nada em cena')
  assert.deepEqual(await app.evaluate(() => [...document.querySelectorAll('.live-deck')].map(({ className }) => className)), ['live-deck is-loops'])
  assert.equal(await app.evaluate(() => document.querySelector('.deck-tabs')), null)
  await app.click('Preparo', '.session-modes')
})

test('a playlist is created, ordered by keyboard and renamed', async () => {
  await app.click('Playlists', '.session-tabs')
  await app.click('Nova playlist')
  await app.fill('dialog input', 'Noite')
  await app.click('Criar')
  await isClosed()
  for (const [i, title] of LOOPS.entries()) {
    if (i === 0) await app.click('Adicionar sons a Noite')
    await app.pickSound(title)
    await waitFor(async () => (await playlists())[0].items.length === i + 1, 'the track to be saved')
  }
  await app.click('Pronto')
  const first = (await playlists())[0].items.map(({ id }) => id)
  await app.evaluate(() => document.querySelector('[aria-label="Subir faixa 3, Violoncelo"]').focus())
  await app.press('Enter', 'Enter', 13)
  const order = async () => (await playlists())[0].items.map(({ id }) => first.indexOf(id))
  await waitFor(async () => String(await order()) === '0,2,1', 'the new order to be saved')
  // The focus stays on the button, so the key can be pressed again
  assert.equal(await app.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Subir faixa 2, Violoncelo')

  await app.click('Editar Noite')
  await app.fill('dialog input', 'Noite chuvosa')
  await app.click('Salvar')
  await isClosed()
  assert.equal((await playlists())[0].name, 'Noite chuvosa')
  await shot('prep-playlists')
  await assertFits('.session-prep')
})

test('a playlist goes on by itself and stops with one click', async () => {
  await app.click('Ao Vivo', '.session-modes')
  await app.click('Noite chuvosa', '.playlist-strip')
  await app.waitForText('1 de 3: Chuva')
  await shot('live-playlist')
  await waitFor(async () => (await playback()) === 'Violoncelo', 'the first track to end')
  await app.press('n', 'KeyN', 78)
  await waitFor(async () => (await playback()) === 'Vento no sótão', 'the next track')
  await waitFor(async () => (await playback()) === 'Chuva', 'the loop to start again')
  await app.click('Noite chuvosa', '.playlist-strip')
  assert.equal(await playback(), null)
})

test('stopping every sound also stops the playlist', async () => {
  await app.click('Noite chuvosa', '.playlist-strip')
  await app.click('Parar tudo')
  await sleep(500)
  assert.equal(await playback(), null)
  assert.equal(await app.evaluate(() => document.querySelector('.stop-all')), null)
})

test('a scene is written in Preparo', async () => {
  await app.click('Preparo', '.session-modes')
  await app.click('Cenas', '.session-tabs')
  await app.click('Nova cena')
  await app.click('Cena Sequencial')
  await app.fill('dialog input', 'A porta')
  await app.click('Criar')
  await app.waitForText('Passo 1: escolha o som')
  await app.click('Som do passo 1')
  await app.pickSound('Porta rangendo')
  await app.click('Adicionar passo')
  await choose('Ação do passo 2', 'Nível do Mythos Meter')
  await choose('Nível do passo 2', 'III, Encontro')
  await app.fill('[aria-label="Espera do passo 2, em segundos"]', '1,5')
  await app.click('Adicionar passo')
  await choose('Ação do passo 3', 'Ligar o Vácuo')
  await app.fill('[aria-label="Espera do passo 3, em segundos"]', '4')
  await shot('scene-form')
  await assertFits('dialog')
  await setSize(800, 600)
  await shot('scene-form-800')
  await assertFits('dialog')
  await setSize(1280, 720)
  await app.click('Criar')
  await isClosed()
  const [{ steps }] = await scenes()
  assert.deepEqual(steps.map(({ kind, delay_ms }) => [kind, delay_ms]), [['effect', 0], ['level', 1500], ['vacuum_on', 4000]])
  await shot('prep-scenes')
})

test('a scene shows its progress, and a cancel leaves the other steps out', async () => {
  await app.click('Ao Vivo', '.session-modes')
  await app.click('A porta', '.scene-strip')
  await app.waitForText('2 de 3: Nível III')
  assert.equal(await app.evaluate(() => document.querySelector('.scene-button.is-running').getAttribute('aria-label')),
    'Cancelar A porta, 2 de 3: Mythos Meter: III, Encontro')
  await waitFor(async () => (await tension()).level === 3, 'the level to change')
  await shot('live-scene')
  await app.press('Escape', 'Escape', 27)
  assert.equal(await runningScene(), null)
  await sleep(4500)
  assert.deepEqual(await tension(), { level: 3, isVacuum: false })
  await app.click('Nível 1')
})

test('a scene runs to the end by its key', async () => {
  await app.press('F1', 'F1', 112)
  await waitFor(async () => (await tension()).isVacuum, 'the last step')
  assert.equal(await runningScene(), null)
  await app.click('Nível 1')
})

test('leaving the session, changing the mode and stopping every sound cancel the scene', async () => {
  const start = async () => {
    await app.click('A porta', '.scene-strip')
    await waitFor(async () => (await runningScene()) === 'A porta', 'the scene to start')
  }
  await start()
  await app.click('Parar tudo')
  assert.equal(await runningScene(), null)
  await start()
  await app.click('Preparo', '.session-modes')
  assert.equal(await runningScene(), null)
  await app.click('Ao Vivo', '.session-modes')
  await start()
  await app.click('Configurações')
  await waitFor(async () => (await runningScene()) === null, 'the scene to be canceled')
  await sleep(6000)
  assert.deepEqual(await tension(), { level: 1, isVacuum: false })
  await app.click('Investigações')
})

test('Ao Vivo fits with many playlists and scenes, and has no editing', async () => {
  await app.evaluate(async () => {
    const [{ steps }] = await window.api.getScenes(1)
    for (const name of ['Passos no porão', 'O ritual começa', 'Uma cena com um nome comprido demais para caber no botão']) {
      await window.api.createScene({ investigation_id: 1, name, steps })
    }
    const [{ items }] = await window.api.getPlaylists(1)
    for (const name of ['Viagem', 'Uma playlist com um nome comprido demais para caber']) {
      const { id } = await window.api.createPlaylist({ investigation_id: 1, name, mode: 'oneshot' })
      await window.api.addPlaylistItem({ playlist_id: id, asset_id: items[0].asset_id, position: 0 })
    }
    const { useScenesStore } = await import('/src/state/scenes.store.ts')
    const { usePlaylistsStore } = await import('/src/state/playlists.store.ts')
    await Promise.all([useScenesStore.getState().load(1), usePlaylistsStore.getState().load(1)])
  })
  await app.click('Ao Vivo', '.session-modes')
  await app.click('Noite chuvosa', '.playlist-strip')
  await app.click('A porta', '.scene-strip')
  for (const [width, height, name] of [[1280, 720, 'live-decks'], [800, 600, 'live-decks-800']]) {
    await setSize(width, height)
    await shot(name)
    await assertFits('.session-live')
    const effects = await app.evaluate(() => document.querySelector('.soundboard-grid').clientHeight)
    assert.ok(effects >= 72, `only ${effects}px are left for the effects at ${width}x${height}`)
  }
  const names = await app.evaluate(() =>
    [...document.querySelectorAll('.feature-soundboard button')].map((node) => node.getAttribute('aria-label') ?? node.textContent))
  assert.ok(!names.some((name) => /Excluir|Editar|Subir|Descer|Tirar/.test(name)), names.join(' | '))
  await app.click('Preparo', '.session-modes')
  for (const tab of ['Playlists', 'Cenas']) {
    await app.click(tab, '.session-tabs')
    await shot(`prep-${tab.toLowerCase()}-800`)
    await assertFits('.session-prep')
  }
  await setSize(1280, 720)
  await app.click('Parar tudo')
})

test('an imported sound is shown on the list even with a search that hides it', async () => {
  writeTone(join(dir, 'Zumbido.wav'), { seconds: 1 })
  await app.click('Liber Azathoth')
  await app.fill('.library-search input', 'nada tem este nome')
  await app.waitForText('Nenhum som encontrado')
  await app.evaluate(async (dir) => {
    const { useAudioStore } = await import('/src/state/audio.store.ts')
    const { useImportStore } = await import('/src/features/liber-azathoth/import.store.ts')
    const { asset } = await window.api.importAsset({ title: 'Zumbido', type: 'ambience', file_path: `${dir}/Zumbido.wav` })
    useAudioStore.getState().addAsset(asset)
    useImportStore.setState(({ report }) => ({ report: { ...report, added: [asset] } }))
  }, dir.replaceAll('\\', '/'))
  await app.click('Mostrar Zumbido na lista')
  await waitFor(() => app.evaluate(() => {
    const row = document.activeElement.closest('[data-sound]')
    if (!row?.textContent.includes('Zumbido')) return false
    const [box, list] = [row, row.parentElement].map((node) => node.getBoundingClientRect())
    return box.top >= list.top - 1 && box.bottom <= list.bottom + 1
  }), 'the sound to be in sight, with the focus')
  await app.click('Investigações')
})

test('both are deleted only after the confirmation', async () => {
  for (const [tab, name, title, read] of [['Playlists', 'Viagem', 'Excluir playlist?', playlists], ['Cenas', 'A porta', 'Excluir cena?', scenes]]) {
    const count = (await read()).length
    await app.click(tab, '.session-tabs')
    await app.click(`Excluir ${name}`)
    await app.waitForText(title)
    await app.click('Cancelar')
    assert.equal((await read()).length, count)
    await app.click(`Excluir ${name}`)
    await app.click('Excluir de vez')
    await isClosed()
    assert.equal((await read()).length, count - 1)
  }
})

test('the timeline remembers the scenes, even after the app is opened again', async () => {
  assert.deepEqual(app.problems, [])
  await app.close()
  app = await launchApp(join(dir, 'data'))
  assert.equal((await scenes()).length, 3)
  const log = await app.evaluate(() => window.api.getSessionLog(1))
  const count = (type) => log.filter(({ event_type }) => event_type === type).length
  assert.ok(count('scene_started') >= 5)
  assert.ok(count('scene_canceled') >= 4)
  const { name, done, total } = JSON.parse(log.find(({ event_type }) => event_type === 'scene_canceled').payload_json)
  assert.deepEqual({ name, done, total }, { name: 'A porta', done: 2, total: 3 })
})
