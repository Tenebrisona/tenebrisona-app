/** What the Keeper prepares is what Ao Vivo shows: who came, the repertoire, the scenes, the playlists and the voice. */
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'

const LOOPS = ['Chuva', 'Vento', 'Mar', 'Violoncelo', 'Valsa']
const EFFECTS = ['Asas', 'Batida', 'Correntes', 'Grito', 'Latido', 'Motor', 'Passos', 'Sino', 'Tiro', 'Trovão', 'Vidro']

let dir, vite, app
const shot = (name) => process.env.E2E_SHOTS && app.screenshot(join(process.env.E2E_SHOTS, `loadout-${name}.png`))
const texts = (selector) => app.evaluate((selector) => [...document.querySelectorAll(selector)].map((node) => node.textContent), selector)
const waitForTexts = (selector, expected, message) => waitFor(async () => String(await texts(selector)) === String(expected), message)
const effects = () => app.evaluate(() => [...document.querySelectorAll('.sfx-button')].map((node) => [node.querySelector('kbd')?.textContent ?? '', node.title]))
const tab = (name) => app.click(name, '.session-tabs')
const mode = (name) => app.click(name, '.session-modes')
const isClosed = () => waitFor(() => app.evaluate(() => !document.querySelector('dialog[open]')), 'the dialog to close')
const toggle = (label) => waitFor(() => app.evaluate((label) => {
  const box = document.querySelector(`input[type=checkbox][aria-label="${label}"]`) ??
    [...document.querySelectorAll('label')].find((node) => node.textContent.trim() === label)?.querySelector('input')
  box?.click()
  return Boolean(box)
}, label), `checkbox "${label}"`)
const setSize = async (width, height) => {
  await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  await sleep(400)
}
const playing = () => app.evaluate(async () => {
  const { AssetPlayer } = await import('/src/audio/AssetPlayer.ts')
  const { useAudioStore } = await import('/src/state/audio.store.ts')
  const ids = AssetPlayer.getPlayingIds()
  return useAudioStore.getState().assets.filter(({ id }) => ids.has(id)).map(({ title }) => title).sort()
})
const mark = () => app.evaluate(() => {
  window.marked = [...document.querySelectorAll('.feature-session :is(button, input, select)')].filter((node) => node.checkVisibility()).map((node) => {
    const { x, y, width, height } = node.getBoundingClientRect()
    return { node, name: (node.getAttribute('aria-label') ?? node.textContent).trim(), box: [x, y, width, height].join(' ') }
  })
})
const assertStill = async (state) => {
  await sleep(200)
  const { moved, isScrolling } = await app.evaluate(() => {
    const panel = document.querySelector('.module-panel')
    return {
      moved: window.marked.flatMap(({ node, name, box }) => {
        const { x, y, width, height } = node.getBoundingClientRect()
        return node.isConnected && [x, y, width, height].join(' ') === box ? [] : [name]
      }),
      isScrolling: panel.scrollHeight > panel.clientHeight || panel.scrollWidth > panel.clientWidth
    }
  })
  assert.deepEqual({ moved, isScrolling }, { moved: [], isScrolling: false }, state)
}

before(async () => {
  dir = createDataDir()
  vite = await startVite()
  for (const name of [...LOOPS, ...EFFECTS]) writeTone(join(dir, `${name}.wav`), { seconds: 3, amplitude: 0.1, sampleRate: 8000 })
  app = await launchApp(join(dir, 'data'))
  await app.evaluate(async (dir, loops, effects) => {
    const ids = {}
    for (const title of [...loops, ...effects]) {
      const type = effects.includes(title) ? 'sfx' : loops.indexOf(title) < 3 ? 'ambience' : 'music'
      ids[title] = (await window.api.importAsset({ title, type, file_path: `${dir}/${title}.wav` })).asset.id
    }
    const { id: investigation_id } = await window.api.createInvestigation({ title: 'O Farol', type: 'campaign', notes: '', create_collection: true })
    const [{ id: collection }] = await window.api.getCollections()
    await window.api.setCollectionAssets(collection, ['Mar', 'Sino', 'Trovão', 'Grito'].map((title) => ids[title]))
    for (const [character_name, sanity] of [['Ada', 60], ['Bento', 20], ['Clara', 50]]) {
      const mind = { sanity, mythos: 0, dayStart: sanity, dayLoss: 0, phase: { name: 'sane' } }
      await window.api.createInvestigator({ investigation_id, character_name, player_name: 'Ana', status: 'alive', mind })
    }
    for (const name of ['Tema', 'Só da cena']) {
      const { id } = await window.api.createPlaylist({ investigation_id, name, mode: 'loop' })
      await window.api.addPlaylistItem({ playlist_id: id, asset_id: ids.Valsa, position: 0 })
    }
    await window.api.createScene({ investigation_id, name: 'Porta arrombada', steps: [{ delay_ms: 0, kind: 'level', level: 2 }, { delay_ms: 60_000, kind: 'effect', asset_id: ids.Tiro }] })
    await window.api.createScene({ investigation_id, name: 'Capítulo velho', steps: [{ delay_ms: 0, kind: 'level', level: 1 }] })
  }, dir.replaceAll('\\', '/'), LOOPS, EFFECTS)
  await app.reload()
  await app.click('Investigações')
  await app.click('Abrir O Farol')
  await app.waitForText('Bento')
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

test('an investigation with its collection shows only the sounds of that collection', async () => {
  await mode('Ao Vivo')
  await waitForTexts('.sfx-title', ['Grito', 'Sino', 'Trovão'], 'the effects of the collection')
  assert.deepEqual(await texts('.loop-title'), ['Mar'])
  await mode('Preparo')
})

test('whoever is away leaves Ao Vivo and the Sanity of the group, and comes back whole', async () => {
  await tab('Investigadores')
  assert.match((await texts('.session-group p'))[0], /43/)
  await toggle('Bento presente na sessão')
  await app.waitForText('Ausente hoje')
  assert.match((await texts('.session-group p'))[0], /55/)
  await shot('away')
  await mode('Ao Vivo')
  assert.deepEqual(await texts('.sanity-name'), ['Ada', 'Clara'])
  await mode('Preparo')
  await toggle('Bento presente na sessão')
  await mode('Ao Vivo')
  assert.deepEqual(await texts('.sanity-name'), ['Ada', 'Bento', 'Clara'])
  assert.match((await texts('.session-group p'))[0], /43/)
  await mode('Preparo')
})

test('the order of the repertoire is the order of the keys', async () => {
  await tab('Sons')
  await app.click('Repertório escolhido')
  await app.waitForText('O repertório está vazio')
  await app.click('Montar repertório')
  await app.click('Importar de O Farol')
  await waitForTexts('.repertoire-list .repertoire-name', ['Grito', 'Sino', 'Trovão', 'Mar'].map((title) => `${title} `), 'the collection')
  await app.click('Adicionar sons')
  for (const title of ['Tiro', 'Vidro', 'Asas', 'Batida', 'Passos', 'Motor', 'Latido', 'Chuva']) await app.pickSound(title)
  await app.click('Pronto')
  await app.click('Subir Tiro')
  await shot('repertoire')
  await app.click('Tirar Sino')
  await app.click('Pronto')
  await isClosed()
  await mode('Ao Vivo')
  const order = ['Grito', 'Tiro', 'Trovão', 'Vidro', 'Asas', 'Batida', 'Passos', 'Motor', 'Latido']
  assert.deepEqual(await effects(), order.map((title, i) => [String(i + 1), title]))
  assert.deepEqual(await texts('.loop-title'), ['Mar', 'Chuva'])
  await app.press('2', 'Digit2', 50)
  await waitFor(async () => (await playing()).includes('Tiro'), 'the second effect')
  assert.ok(!(await playing()).includes('Trovão'))

  // The same after the app opens the investigation again
  await mode('Preparo')
  await app.click('Investigações', '.session-exits')
  await app.click('Abrir O Farol')
  await mode('Ao Vivo')
  await waitForTexts('.sfx-title', order, 'the repertoire of the database')
  await mode('Preparo')
})

test('a continuous scene is written in Preparo', async () => {
  await tab('Cenas')
  await app.click('Nova cena')
  await app.fill('dialog input', 'Cais à noite')
  await app.evaluate(() => {
    const select = document.querySelector('dialog select[aria-label="O que fazer com a trilha"]')
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, 'track')
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await app.click('Faixa da cena')
  await app.pickSound('Violoncelo')
  await app.click('Escolher ambientes')
  await app.pickSound('Chuva')
  await app.pickSound('Vento')
  await app.click('Pronto')
  await app.click('Escolher stings')
  await app.pickSound('Sino')
  await app.click('Pronto')
  await app.click('Raro')
  await shot('scene-form')
  await app.click('Criar cena')
  await isClosed()
  const [scene] = (await app.evaluate(() => window.api.getScenes(1))).filter(({ kind }) => kind === 'continuous')
  assert.equal(scene.name, 'Cais à noite')
  assert.deepEqual([scene.ambience_layers.length, scene.stings.length, scene.sting_min_interval_s, scene.sting_max_interval_s], [2, 1, 45, 90])
})

test('a scene and a playlist out of Ao Vivo give up their place and their key', async () => {
  await toggle('Exibir Capítulo velho no Ao Vivo')
  await tab('Playlists')
  await toggle('Exibir Só da cena no Ao Vivo')
  await sleep(200)
  await mode('Ao Vivo')
  await waitForTexts('.scene-button .strip-name', ['Porta arrombada', 'Cais à noite'], 'the scenes')
  assert.deepEqual(await texts('.scene-button kbd'), ['F1', 'F2'])
  assert.deepEqual(await texts('.playlist-strip .strip-name'), ['Tema'])
  await mode('Preparo')
  await toggle('Exibir Tema no Ao Vivo')
  await sleep(200)
  await mode('Ao Vivo')
  assert.equal(await app.evaluate(() => document.querySelector('.playlist-strip')), null)
})

for (const [width, height] of [[800, 600], [1280, 720], [1920, 1080]]) {
  test(`${width}x${height}: an atmosphere and a sequence go together, and nothing moves`, async () => {
    await setSize(width, height)
    await mark()
    await app.press('F2', 'F2', 113)
    await waitFor(async () => String(await playing()) === 'Chuva,Vento,Violoncelo', 'the atmosphere')
    await app.waitForText('Ativa, 2 camadas')
    await assertStill('atmosphere')
    await app.press('F1', 'F1', 112)
    await app.waitForText('Porta arrombada, passo 2 de 2')
    assert.deepEqual(await playing(), ['Chuva', 'Vento', 'Violoncelo'])
    await assertStill('both')
    await app.click('Golpear um sting da cena agora')
    await waitFor(async () => (await playing()).includes('Sino'), 'the sting')
    await shot(`${width}-both`)
    // The button ends the same scene as Escape: the sequence first, and then the atmosphere
    const stopButton = () => app.evaluate(() => {
      const { ariaLabel, disabled } = document.querySelector('.now-button[aria-keyshortcuts="Escape"]')
      return [ariaLabel, disabled]
    })
    assert.deepEqual(await stopButton(), ['Encerrar Porta arrombada', false])
    await app.click('Encerrar Porta arrombada', '.now-playing')
    // The second click of a double one
    await app.evaluate(() => void document.querySelector('.now-button[aria-keyshortcuts="Escape"]').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 })))
    await waitFor(async () => (await stopButton())[0] !== 'Encerrar Porta arrombada', 'the button to name the atmosphere')
    assert.ok((await playing()).includes('Chuva'))
    await assertStill('sequence ended by the button')
    await app.press('F1', 'F1', 112)
    await app.waitForText('Porta arrombada, passo 2 de 2')
    // The first Escape ends the sequence, and the second the atmosphere
    await app.press('Escape', 'Escape', 27)
    await waitFor(async () => !(await texts('.now-items')).join().includes('passo'), 'the sequence to end')
    assert.ok((await playing()).includes('Chuva'))
    await assertStill('sequence canceled')
    await app.press('Escape', 'Escape', 27)
    await waitFor(async () => !(await playing()).some((title) => LOOPS.includes(title)), 'the atmosphere to fade')
    await app.waitForText('Nada em cena')
    assert.deepEqual(await stopButton(), ['Encerrar a cena em andamento', true])
    await assertStill('nothing')
    // A sequence alone, with no atmosphere under it
    await app.press('F1', 'F1', 112)
    await app.waitForText('Porta arrombada, passo 2 de 2')
    await app.click('Encerrar Porta arrombada', '.now-playing')
    await app.waitForText('Nada em cena')
  })
}

test('without the voice in Ao Vivo, the microphone closes and its module leaves', async () => {
  await setSize(1280, 720)
  await mode('Preparo')
  await tab('Voz')
  const mic = () => app.evaluate(async () => (await import('/src/audio/VoiceModulator.ts')).VoiceModulator.getState().mic)
  await app.evaluate(async () => (await import('/src/audio/VoiceModulator.ts')).VoiceModulator.start())
  assert.equal(await mic(), 'on')
  await toggle('Exibir o Modulador de Voz no Ao Vivo')
  await waitFor(async () => (await mic()) === 'off', 'the microphone to close')
  await sleep(200)
  await mode('Ao Vivo')
  assert.equal(await app.evaluate(() => document.querySelector('.voice-panel')), null)
  await shot('no-voice')
  await mode('Preparo')
  await toggle('Exibir o Modulador de Voz no Ao Vivo')
  await sleep(200)
  await mode('Ao Vivo')
  await waitFor(() => app.evaluate(() => Boolean(document.querySelector('.voice-panel .voice-select'))), 'the voice')
  await mode('Preparo')
})

test('the notes of the dossier are saved while they are written, and the readiness opens its tab', async () => {
  await tab('Dossiê')
  await app.fill('.dossier textarea', 'O faroleiro mente.')
  await waitFor(async () => (await app.evaluate(() => window.api.getInvestigations()))[0].notes === 'O faroleiro mente.', 'the notes')
  await shot('dossier')
  await setSize(800, 600)
  await shot('dossier-800')
  assert.ok(await app.evaluate(() => {
    const panel = document.querySelector('.session-tabpanel')
    return panel.scrollHeight <= panel.clientHeight
  }), 'the dossier scrolls')
  await app.click('9 efeitos, 2 loops', '.readiness')
  assert.equal(await app.evaluate(() => document.querySelector('[role=tab][aria-selected=true]').textContent), 'Sons')
  await setSize(1280, 720)
})

test('a duplicate has the scenes and the repertoire, and no people', async () => {
  await app.click('Investigações', '.session-exits')
  await app.click('Duplicar O Farol')
  await waitFor(async () => (await app.evaluate(() => window.api.getInvestigations())).length === 2, 'the copy')
  await shot('list')
  const copy = (await app.evaluate(() => window.api.getInvestigations())).find(({ title }) => title !== 'O Farol')
  assert.deepEqual([copy.scene_count, copy.playlist_count, copy.investigator_count], [3, 2, 0])
  assert.equal((await app.evaluate((id) => window.api.getInvestigationLoadout(id), copy.id)).asset_ids.length, 11)
  assert.deepEqual(app.problems, [])
})
