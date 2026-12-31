import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writePulses, writeTone } from './driver.mjs'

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
  // In a small window the form scrolls, and what is wrong and the buttons stay in sight
  await setSize(800, 600)
  for (const at of ['.actions button[type="submit"]', '.message.is-error']) {
    assert.ok(await app.evaluate((at) => {
      const dialog = document.querySelector('dialog')
      dialog.scrollTop = 0
      const { top, bottom, left } = dialog.querySelector(at).getBoundingClientRect()
      const seen = document.elementFromPoint(left + 5, (top + bottom) / 2)
      return bottom <= innerHeight && seen?.closest(at) !== null
    }, at), `${at} is out of sight at 800x600`)
  }
  await app.click('Criar')
  const [field, message] = await app.evaluate(() => [document.activeElement, document.querySelector('dialog .message.is-error')].map((one) => one.getBoundingClientRect().toJSON()))
  assert.ok(field.bottom <= message.top, `the field with the focus ends at ${field.bottom}, behind the message at ${message.top}`)
  await setSize(1280, 720)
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
  await app.click('Nível I:')
})

test('a scene runs to the end by its key', async () => {
  await app.press('F1', 'F1', 112)
  await waitFor(async () => (await tension()).isVacuum, 'the last step')
  assert.equal(await runningScene(), null)
  await app.click('Nível I:')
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

// ------------------------------------------------ a scene that follows the Mythos Meter

/** Each file has a frequency of its own, which tells it apart in what the speakers get. */
const STEMS = { Base: 700, Cordas: 1100, Metais: 1700 }
const AMBIENCES = { Maré: 2500, Abismo: 3400 }
const PULSE_LOOP = 4
const PULSES = [0.3, 1.1, 2.6]

/** Records the main output and the layers of the Mythos Meter in the audio thread, by the frame of the clock. */
const startRecorder = () => app.evaluate(async () => {
  const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
  const { mythosLayers } = await import('/src/audio/MythosLayers.ts')
  const { ctx } = AudioEngine
  const code = `registerProcessor('recorder', class extends AudioWorkletProcessor {
    process(inputs) {
      const [main, layers] = inputs.map(([channel]) => channel?.slice() ?? new Float32Array(128))
      this.port.postMessage({ frame: currentFrame, main, layers })
      return true
    }
  })`
  await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })))
  const recorder = new AudioWorkletNode(ctx, 'recorder', { numberOfInputs: 2, numberOfOutputs: 1 })
  AudioEngine.bus.masterOutput.connect(recorder, 0, 0)
  mythosLayers.connect(recorder, 0, 1)
  recorder.connect(ctx.destination)
  let blocks = null
  recorder.port.onmessage = ({ data }) => blocks?.push(data)

  /**
   * What sounds over some seconds: the loudness of each frequency, and for the ones with
   * pulses, where the loop is, in seconds of the clock. The same music that never restarts keeps the same place.
   */
  window.hear = async (seconds, frequencies, pulses, loop) => {
    blocks = []
    while (blocks.length * 128 < seconds * ctx.sampleRate) await new Promise((resolve) => setTimeout(resolve, 50))
    const heard = blocks
    blocks = null
    const RATE = ctx.sampleRate
    const HOP = Math.round(RATE / 500)
    const WINDOW = HOP * 10
    const main = new Float32Array(heard.length * 128)
    heard.forEach((block, i) => main.set(block.main, i * 128))
    if (heard.at(-1).frame - heard[0].frame !== (heard.length - 1) * 128) throw new Error('The recording has a hole')
    const start = heard[0].frame / RATE
    const sounds = Object.fromEntries(Object.entries(frequencies).map(([name, frequency]) => {
      const envelope = []
      for (let from = 0; from + WINDOW <= main.length; from += HOP) {
        let [re, im] = [0, 0]
        for (let i = 0; i < WINDOW; i++) {
          const sample = main[from + i] * (1 - Math.cos((2 * Math.PI * i) / WINDOW))
          const angle = (2 * Math.PI * frequency * i) / RATE
          re += sample * Math.cos(angle)
          im += sample * Math.sin(angle)
        }
        envelope.push((2 * Math.hypot(re, im)) / WINDOW)
      }
      const level = Math.max(...envelope)
      // The place of the loop where the pulses fall on the loudest moments
      let best = { score: -1, place: null }
      for (let place = 0; place < loop; place += 0.002) {
        let score = 0
        envelope.forEach((value, i) => {
          const at = (((start + (i * HOP + WINDOW / 2) / RATE - place) % loop) + loop) % loop
          if (pulses.some((pulse) => at >= pulse && at < pulse + 0.15)) score += value
        })
        if (score > best.score) best = { score, place }
      }
      return [name, { level, place: best.place }]
    }))
    const layers = Math.sqrt(heard.reduce((sum, block) => sum + block.layers.reduce((power, x) => power + x * x, 0), 0) / (heard.length * 128))
    return { sounds, layers }
  }
})
const hear = () => app.evaluate((...args) => window.hear(...args), PULSE_LOOP + 0.5, { ...STEMS, ...AMBIENCES }, PULSES, PULSE_LOOP)
/** Each one sounds at about 0.1, and an abrupt pulse of another spreads up to 0.005 over its frequency. */
const audible = ({ sounds }) => Object.keys(sounds).filter((name) => sounds[name].level > 0.02)
const checkbox = (label) => waitFor(() => app.evaluate((label) => {
  const box = [...document.querySelectorAll('dialog[open] label')].find(({ textContent }) => textContent.trim() === label)
  box?.click()
  return Boolean(box)
}, label), `checkbox "${label}"`)
const titlesPlaying = () => app.evaluate(async () => {
  const { AssetPlayer } = await import('/src/audio/AssetPlayer.ts')
  const { useAudioStore } = await import('/src/state/audio.store.ts')
  return useAudioStore.getState().assets.filter(({ id }) => AssetPlayer.getPlayingIds().has(id)).map(({ title }) => title)
})

test('a continuous scene is written with the levels of each sound', async () => {
  for (const [title, frequency] of Object.entries(STEMS)) writePulses(join(dir, `${title}.wav`), { seconds: PULSE_LOOP, period: PULSE_LOOP, frequency, pulses: PULSES })
  for (const [title, frequency] of Object.entries(AMBIENCES)) writeTone(join(dir, `${title}.wav`), { seconds: 2, frequency, amplitude: 0.1 })
  await app.evaluate(async (dir, stems, ambiences) => {
    const { useAudioStore } = await import('/src/state/audio.store.ts')
    for (const title of [...stems, ...ambiences]) {
      const { asset } = await window.api.importAsset({ title, type: stems.includes(title) ? 'music' : 'ambience', file_path: `${dir}/${title}.wav` })
      useAudioStore.getState().addAsset(asset)
    }
  }, dir.replaceAll('\\', '/'), Object.keys(STEMS), Object.keys(AMBIENCES))

  await app.click('Cenas', '.session-tabs')
  await app.click('Nova cena')
  await app.click('Cena Contínua')
  await app.fill('dialog input', 'O ritual do cais')
  await choose('O que fazer com a trilha', 'Camadas musicais (stems por nível)')
  const pick = async (button, titles) => {
    await app.click(button)
    for (const title of titles) await app.pickSound(title)
    await app.click('Pronto')
  }
  await pick('Escolher camadas musicais', Object.keys(STEMS))
  await pick('Escolher ambientes', Object.keys(AMBIENCES))
  await pick('Escolher stings', ['Grito', 'Trovão'])
  const NAMES = { I: 'Investigação', II: 'Presságio', III: 'Encontro' }
  const turnOff = async (title, ...levels) => {
    for (const level of levels) await app.click(`Tocar ${title} no Nível ${level}, ${NAMES[level]}`)
  }
  await turnOff('Base', 'II', 'III')
  await turnOff('Cordas', 'I')
  await turnOff('Metais', 'I', 'II')
  await turnOff('Maré', 'III')
  await turnOff('Abismo', 'I', 'II')
  await turnOff('Grito', 'II', 'III')
  await turnOff('Trovão', 'I')
  // The last level stays: a sound without any would never play
  await turnOff('Base', 'I')
  await checkbox('Substituir o drone e o coração do Mythos por esta cena')
  await checkbox('Intensificar a frequência nos Níveis II e III')
  await shot('stems-form')
  await assertFits('dialog')
  await setSize(800, 600)
  await shot('stems-form-800')
  await assertFits('dialog')
  await setSize(1280, 720)
  await app.click('Criar')
  await isClosed()

  const scene = (await scenes()).find(({ kind }) => kind === 'continuous')
  assert.deepEqual([scene.music_stems, scene.ambience_layers, scene.stings].map((list) => list.map(({ levels_mask }) => levels_mask)), [[1, 6, 4], [3, 4], [1, 6]])
  assert.deepEqual([scene.use_music_stems, scene.replaces_mythos_layers, scene.sting_mythos_scale], [1, 1, 1])
})

test('the keys of the Mythos Meter change what the scene plays, and its music stays in step', async () => {
  const buttons = () => app.evaluate(() => [...document.querySelectorAll('.session-live button')].map((node) => node.getAttribute('aria-label') ?? node.textContent).length)
  await app.click('Ao Vivo', '.session-modes')
  await startRecorder()
  await app.press('w', 'KeyW', 87)
  await sleep(3000)
  assert.ok((await hear()).layers > 0.0005, 'the drone of Level II does not sound without the scene')
  await app.press('q', 'KeyQ', 81)
  const before = await buttons()
  await app.click('O ritual do cais', '.scene-strip')
  // The fade of the scene, and the one of the layers of the Mythos Meter
  await sleep(4500)
  await shot('live-stems')

  const places = {}
  const strike = async (title) => {
    await app.click('Golpear um sting da cena agora')
    await waitFor(async () => (await titlesPlaying()).includes(title), `the sting ${title}`)
    const others = ['Grito', 'Trovão'].filter((other) => other !== title)
    await sleep(2300)
    assert.ok(!(await titlesPlaying()).some((playing) => others.includes(playing)))
  }
  const check = async (level, expected) => {
    const heard = await hear()
    const report = `at ${level}: ${JSON.stringify(heard)}`
    assert.deepEqual(audible(heard).sort(), [...expected].sort(), report)
    for (const name of expected.filter((name) => name in STEMS)) (places[name] ??= []).push(heard.sounds[name].place)
    return heard
  }
  await check('Level I', ['Base', 'Maré'])
  await app.waitForText('Ativa, 2 camadas')
  await strike('Grito')

  await app.press('w', 'KeyW', 87)
  await sleep(4500)
  assert.ok((await check('Level II', ['Cordas', 'Maré'])).layers < 0.0003, 'the drone of Level II sounds over the scene')
  await strike('Trovão')

  await app.press('e', 'KeyE', 69)
  await sleep(4500)
  assert.ok((await check('Level III', ['Cordas', 'Metais', 'Abismo'])).layers < 0.0003, 'the ambience of Level III sounds over the scene')
  await app.waitForText('Ativa, 3 camadas')
  assert.equal(await buttons(), before, 'the scene adds a button to Ao Vivo')

  await app.press('v', 'KeyV', 86)
  await sleep(1500)
  assert.deepEqual(audible(await hear()), [], 'something sounds in the vacuum')

  await app.press('q', 'KeyQ', 81)
  await sleep(4500)
  await check('Level I again', ['Base', 'Maré'])

  // The three files, and Base before and after four changes, are at the same place of the same loop
  const all = Object.values(places).flat()
  assert.deepEqual(Object.entries(places).map(([name, list]) => [name, list.length]), [['Base', 2], ['Cordas', 2], ['Metais', 1]])
  const spread = Math.max(...all.map((place) => Math.abs(((place - all[0] + PULSE_LOOP * 1.5) % PULSE_LOOP) - PULSE_LOOP / 2)))
  assert.ok(spread <= 0.004, `the stems are ${spread * 1000} ms apart: ${JSON.stringify(places)}`)
})

test('the levels are heard from the card, and the end of the scene leaves nothing on', async () => {
  await app.click('Preparo', '.session-modes')
  await app.click('Cenas', '.session-tabs')
  await app.click('Testar no Nível III, Encontro')
  await waitFor(async () => (await tension()).level === 3, 'the level of the card')
  await waitFor(async () => String((await titlesPlaying()).sort()) === 'Abismo,Cordas,Metais', 'the sounds of Level III')
  await shot('prep-stems')
  await setSize(800, 600)
  await shot('prep-stems-800')
  await assertFits('.session-prep')
  await setSize(1280, 720)
  await app.click('Testar no Nível I, Investigação')
  await app.click('Encerrar O ritual do cais')
  await sleep(4500)
  assert.deepEqual(audible(await hear()), [])
  assert.deepEqual(await titlesPlaying(), [])
  await app.click('Excluir O ritual do cais')
  await app.click('Excluir de vez')
  await isClosed()
})

test('stems too long for the memory stay in step too', async () => {
  const LONG = { 'Órgão sem fim': 700, 'Coro sem fim': 1700 }
  for (const [title, frequency] of Object.entries(LONG)) {
    writePulses(join(dir, `${title}.wav`), { seconds: 640, period: PULSE_LOOP, frequency, pulses: PULSES, sampleRate: 8000 })
  }
  await app.evaluate(async (dir, titles) => {
    const { useAudioStore } = await import('/src/state/audio.store.ts')
    const { useScenesStore } = await import('/src/state/scenes.store.ts')
    const music_stems = []
    for (const title of titles) {
      const { asset } = await window.api.importAsset({ title, type: 'music', file_path: `${dir}/${title}.wav` })
      useAudioStore.getState().addAsset(asset)
      music_stems.push({ asset_id: asset.id, volume: 1, enabled: 1, levels_mask: music_stems.length === 0 ? 7 : 6 })
    }
    await window.api.createScene({
      investigation_id: 1, kind: 'continuous', name: 'Missa sem fim', music_mode: 'keep', playlist_id: null, music_asset_id: null, music_volume: 1, mythos_level: null,
      use_music_stems: 1, music_stems, replaces_mythos_layers: 1, sting_mythos_scale: 0, ambience_layers: [], stings: [], sting_min_interval_s: 20, sting_max_interval_s: 45, crossfade_ms: 500
    })
    await useScenesStore.getState().load(1)
  }, dir.replaceAll('\\', '/'), Object.keys(LONG))
  await app.click('Testar Missa sem fim')
  await waitFor(async () => (await titlesPlaying()).length === 1, 'the first stem')
  await sleep(4000)
  const alone = await hear()
  assert.deepEqual(audible(alone), ['Base'], JSON.stringify(alone))
  await app.click('Testar no Nível II, Presságio')
  await sleep(4000)
  const together = await hear()
  assert.deepEqual(audible(together), ['Base', 'Metais'], JSON.stringify(together))
  for (const place of [together.sounds.Base.place, together.sounds.Metais.place]) {
    assert.ok(Math.abs(place - alone.sounds.Base.place) <= 0.004, JSON.stringify([alone, together]))
  }
  await app.click('Testar no Nível I, Investigação')
  await app.click('Encerrar Missa sem fim')
  await app.click('Excluir Missa sem fim')
  await app.click('Excluir de vez')
  await isClosed()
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
