import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'

const LOOPS = ['Chuva', 'Vento no sótão', 'Violoncelo']
const EFFECTS = ['Tiro', 'Porta rangendo', 'Grito', 'Passos', 'Trovão', 'Vidro', 'Relógio', 'Telefone', 'Latido', 'Sino', 'Correntes', 'Risada']

let dir, vite, app
const shot = (name) => process.env.E2E_SHOTS && app.screenshot(join(process.env.E2E_SHOTS, `${name}.png`))
const investigators = () => app.evaluate(() => window.api.getInvestigators(1))
const readState = () => app.evaluate(async () => {
  const { useMythosStore } = await import('/src/state/mythos.store.ts')
  const { VoiceModulator } = await import('/src/audio/VoiceModulator.ts')
  const { level, isVacuum, isPushing } = useMythosStore.getState()
  return { level, isVacuum, isPushing, mic: VoiceModulator.getState().mic }
})
/** Peak of a high tone, sent through the ambient bus, at the speakers. */
const measureTone = (frequency) => app.evaluate(async (frequency) => {
  const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
  const { ctx, bus, output } = AudioEngine
  await AudioEngine.resume()
  const tone = new OscillatorNode(ctx, { frequency })
  const analyser = new AnalyserNode(ctx, { fftSize: 8192, smoothingTimeConstant: 0 })
  tone.connect(bus.ambientBus)
  output.connect(analyser)
  tone.start()
  await new Promise((resolve) => setTimeout(resolve, 400))
  const bins = new Float32Array(analyser.frequencyBinCount)
  analyser.getFloatFrequencyData(bins)
  tone.stop()
  tone.disconnect()
  output.disconnect(analyser)
  return bins[Math.round((frequency * analyser.fftSize) / ctx.sampleRate)]
}, frequency)

before(async () => {
  dir = createDataDir()
  vite = await startVite()
  for (const name of [...LOOPS, ...EFFECTS]) writeTone(join(dir, `${name}.wav`), { seconds: 1, amplitude: 0.2 })
  app = await launchApp(join(dir, 'data'))
  await app.evaluate(async (dir, loops, effects) => {
    const add = (title, type) => window.api.importAsset({ title, type, file_path: `${dir}/${title}.wav` })
    for (const title of loops) await add(title, title === 'Violoncelo' ? 'music' : 'ambience')
    for (const title of effects) await add(title, 'sfx')
    await window.api.createInvestigation({ title: 'As Máscaras de Nyarlathotep', type: 'campaign', notes: '' })
  }, dir.replaceAll('\\', '/'), LOOPS, EFFECTS)
  await app.reload()
  // Every stream that the page opens, to count the live ones
  await app.evaluate(() => {
    window.streams = []
    const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = async (options) => {
      const stream = await open(options)
      window.streams.push(stream)
      return stream
    }
  })
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

const openInvestigation = async () => {
  await app.click('Investigações')
  await app.click('Abrir As Máscaras de Nyarlathotep')
  await app.waitForText('Preparo')
}

test('registers investigators in Preparo', async () => {
  await openInvestigation()
  for (const [character, player, sanity] of [['Harvey Walters', 'Ana', 80], ['Joana Prado', 'Bia', 55], ['Dr. Armitage', 'Caio', 34]]) {
    await app.click('Novo investigador')
    await app.fill('dialog input', character)
    await app.fill('dialog .field:nth-of-type(2) input', player)
    await app.fill('dialog .field:nth-of-type(3) input', sanity)
    if (character.startsWith('Harvey')) await shot('investigator-form')
    await app.click('Cadastrar')
    await waitFor(() => app.evaluate(() => !document.querySelector('dialog[open]')), 'the form to close')
  }
  assert.deepEqual((await investigators()).map(({ sanity }) => sanity), [80, 55, 34])
  await shot('prep-investigators')
})

test('Ao Vivo fits in the window and saves each loss', async () => {
  await app.click('Ao Vivo')
  await app.click('Harvey Walters', '.sanity-list')
  await app.click('Perder 10')
  await app.waitForText('Teste de INT')
  await waitFor(async () => (await investigators())[0].sanity === 70, 'the sanity to be saved')
  await shot('live')
  const overflow = () => app.evaluate(() => {
    const panel = document.querySelector('.module-panel')
    const wide = [...panel.querySelectorAll('.session-live *')]
      .filter((node) => node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).overflowX === 'auto')
      .map((node) => node.className)
    return { x: panel.scrollWidth - panel.clientWidth, y: panel.scrollHeight - panel.clientHeight, wide }
  })
  const tension = await app.evaluate(() => {
    const column = document.querySelector('.session-tension')
    return column.scrollHeight - column.clientHeight
  })
  assert.ok(tension <= 0, `the right column scrolls ${tension}px at 1280x720`)
  assert.deepEqual(await overflow(), { x: 0, y: 0, wide: [] })
  await app.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 600, deviceScaleFactor: 1, mobile: false })
  await sleep(300)
  await shot('live-800')
  assert.deepEqual(await overflow(), { x: 0, y: 0, wide: [] })
  await app.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false })
})

test('a bout can be drawn, and it is saved', async () => {
  await app.click('INT passou')
  await app.click('Iniciar surto')
  await app.waitForText('Em surto')
  await waitFor(async () => (await investigators())[0].mind.phase.name === 'bout', 'the bout to be saved')
  await app.click('Encerrar o surto')
})

test('any level brings the sound back from the vacuum', async () => {
  const open = await measureTone(1000)
  for (const [key, level] of [['e', 3], ['e', 3], ['w', 2], ['q', 1]]) {
    await app.press('v', 'KeyV', 86)
    assert.equal((await readState()).isVacuum, true)
    await sleep(300)
    const silent = await measureTone(1000)
    assert.ok(silent < open - 25, `vacuum: ${silent} dB, open: ${open} dB`)
    await app.press(key, `Key${key.toUpperCase()}`, key.toUpperCase().charCodeAt(0))
    assert.deepEqual(await readState(), { level, isVacuum: false, isPushing: false, mic: 'off' })
    await sleep(2200)
    const restored = await measureTone(1000)
    assert.ok(restored > open - 3, `restored: ${restored} dB, open: ${open} dB`)
  }
})

test('a pushed roll is held, and ends where the pointer goes', async () => {
  const { x, y } = await app.evaluate(() => {
    const box = document.querySelector('.push-hold').getBoundingClientRect()
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  })
  const mouse = (type, y) => app.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: 1, clickCount: 1 })
  for (const [distance, result] of [[-50, 'success'], [50, 'fail']]) {
    await mouse('mousePressed', y)
    assert.equal((await readState()).isPushing, true)
    await mouse('mouseMoved', y + distance)
    await mouse('mouseReleased', y + distance)
    assert.equal((await readState()).isPushing, false)
    const last = await app.evaluate(async () => (await import('/src/state/mythos.store.ts')).useMythosStore.getState().lastPush)
    assert.equal(last, result)
  }
  // Let go in place: the answer comes from the buttons
  await mouse('mousePressed', y)
  await mouse('mouseReleased', y)
  assert.equal((await readState()).isPushing, true)
  await app.click('Desistir da rolagem')
  assert.equal((await readState()).isPushing, false)
})

test('there is only one microphone, and none after leaving', async () => {
  const live = () => app.evaluate(() => window.streams.flatMap((s) => s.getTracks()).filter((t) => t.readyState === 'live').length)
  await app.click('Abrir o microfone')
  await app.waitForText('Microfone aberto')
  assert.equal(await live(), 1)
  for (const mode of ['Preparo', 'Ao Vivo', 'Preparo', 'Ao Vivo']) await app.click(mode, '.session-modes')
  await app.waitForText('Microfone aberto')
  assert.equal(await live(), 1)
  assert.equal(await app.evaluate(() => window.streams.length), 1)

  // Closed before the system finishes opening it
  await app.click('Microfone aberto', '.voice-panel')
  // The voice fades out for 50 ms first, so that it does not click
  await waitFor(async () => (await live()) === 0, 'the microphone to close', 1000)
  await app.evaluate(async () => {
    const { VoiceModulator } = await import('/src/audio/VoiceModulator.ts')
    const opening = VoiceModulator.start()
    VoiceModulator.stop()
    await opening
  })
  assert.equal(await live(), 0)

  await app.click('Abrir o microfone')
  await app.waitForText('Microfone aberto')
  await app.click('Configurações')
  await sleep(500)
  assert.equal(await live(), 0)
  assert.equal((await readState()).mic, 'off')
  await app.click('Investigações')
})

test('leaving the session takes the muffling away, and coming back restores it', async () => {
  const clean = await measureTone(5000)
  await app.evaluate(async () => {
    const { useInvestigatorsStore } = await import('/src/state/investigators.store.ts')
    const { investigators, dispatchSanity } = useInvestigatorsStore.getState()
    investigators.forEach(({ id }) => dispatchSanity(id, { type: 'sanity_corrected', sanity: 5 }))
  })
  await sleep(4000)
  const muffled = await measureTone(5000)
  assert.ok(muffled < clean - 30, `muffled: ${muffled} dB, clean: ${clean} dB`)
  await app.click('Configurações')
  await sleep(4000)
  const outside = await measureTone(5000)
  assert.ok(outside > clean - 3, `outside: ${outside} dB, clean: ${clean} dB`)
  await app.click('Investigações')
  await sleep(4000)
  assert.ok((await measureTone(5000)) < clean - 30)
})

test('Preparo tabs', async () => {
  await app.click('Preparo', '.session-modes')
  for (const [tab, name] of [['Sons', 'prep-sounds'], ['Tensão', 'prep-tension'], ['Voz', 'prep-voice']]) {
    await app.click(tab, '.session-tabs')
    await sleep(150)
    await shot(name)
  }
})

test('the timeline shows, filters and reports a read that fails', async () => {
  const lines = () => app.evaluate(() => [...document.querySelectorAll('.timeline-events tbody tr')].map((row) => row.cells[2].innerText))
  // A quick note of the Dossier is part of what happened
  await app.click('Ao Vivo', '.session-modes')
  await app.press('j', 'KeyJ', 74)
  await waitFor(() => app.evaluate(() => document.querySelector('.dossier-jot input') !== null), 'the Dossier over the stage')
  await app.fill('.dossier-jot input', 'Joana abriu o diário')
  await app.evaluate(() => document.querySelector('.dossier-jot').requestSubmit())
  await app.waitForText('] Joana abriu o diário')
  await app.press('Escape', 'Escape', 27)
  await app.click('Preparo', '.session-modes')
  await app.click('Linha do tempo', '.session-tabs')
  await app.waitForText('Exportar tudo')
  await waitFor(async () => (await lines()).includes('Anotado: “Joana abriu o diário”'), 'the quick note in the timeline')
  const all = await lines()
  assert.ok(all.includes('Harvey Walters perdeu 10 de Sanidade (80 → 70)'), all.join(' | '))
  await shot('timeline')
  // The three levels of the scale, side by side even in the smallest window
  await app.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 600, deviceScaleFactor: 1, mobile: false })
  await sleep(400)
  const scale = await app.evaluate(() => [...document.querySelectorAll('.rhythm-scale span')]
    .map((node) => ({ text: node.textContent, top: node.getBoundingClientRect().top, height: node.getBoundingClientRect().height })))
  assert.deepEqual(scale.map(({ text }) => text), ['I', 'II', 'III'])
  for (const [i, { top, height }] of scale.slice(1).entries()) assert.ok(height > 0 && scale[i].top - top >= height - 0.5, JSON.stringify(scale))
  await shot('timeline-800')
  await app.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false })
  await app.click('Surtos', '.timeline-filters')
  const bouts = await lines()
  assert.ok(bouts.length === 1 && bouts[0].startsWith('Surto de Harvey Walters'))
  await app.click('Tudo', '.timeline-filters')

  // The chart is read with the arrows, event by event, and Escape puts the reading away
  const reading = () => app.evaluate(() => {
    const plot = document.querySelector('[aria-label^="Ritmo da sessão"]')
    return { text: plot.getAttribute('aria-valuetext'), now: plot.getAttribute('aria-valuenow'), hasTip: document.querySelector('.rhythm-tip') !== null }
  })
  await app.evaluate(() => document.querySelector('[aria-label^="Ritmo da sessão"]').focus())
  await app.press('Home')
  const first = await reading()
  assert.ok(first.hasTip && /^\d{2}:\d{2}:\d{2}, \S+: ./.test(first.text), first.text)
  await app.press('ArrowRight')
  assert.equal((await reading()).now, '2')
  await app.press('Escape')
  assert.equal((await reading()).hasTip, false)

  // Many events: only the newest are listed, and the rest on request
  await app.evaluate(async () => {
    const base = Date.now() - 40 * 86400_000
    for (let batch = 0; batch < 10; batch++) {
      await window.api.logEvent(Array.from({ length: 500 }, (_, i) => ({
        investigation_id: 1, event_type: 'sfx_fired', payload_json: '{"title":"Sino"}',
        timestamp: new Date(base + (batch * 500 + i) * 1000).toISOString()
      })))
    }
  })
  await app.click('Voz', '.session-tabs')
  await app.click('Linha do tempo', '.session-tabs')
  await app.waitForText('Mostrar mais antigos')
  assert.equal((await lines()).length, 300)
  await app.click('Mostrar mais antigos')
  assert.equal((await lines()).length, 600)

  // The main process refuses this id, as it would with a broken database
  const setId = (id) => app.evaluate(async (id) => {
    const { useInvestigationStore } = await import('/src/features/investigations/investigation.store.ts')
    const { activeInvestigation, setActive } = useInvestigationStore.getState()
    setActive({ ...activeInvestigation, id })
  }, id)
  await setId(-1)
  await app.waitForText('Não foi possível ler a linha do tempo')
  await app.click('Tentar de novo')
  await app.waitForText('Não foi possível ler a linha do tempo')
  // Going back to the right id reads again by itself
  await setId(1)
  await app.waitForText('Exportar tudo')
  app.problems.splice(0)
})

test('an investigator is removed only after the confirmation', async () => {
  await app.click('Investigadores', '.session-tabs')
  await app.click('Excluir Joana Prado')
  await app.waitForText('Excluir investigador?')
  await app.click('Cancelar')
  assert.equal((await investigators()).length, 3)
  await app.click('Excluir Joana Prado')
  await app.click('Excluir de vez')
  await waitFor(async () => (await investigators()).length === 2, 'the investigator to be removed')
})

test('everything is there after the app is opened again', async () => {
  assert.deepEqual(app.problems, [])
  await app.evaluate(async () => {
    const { useInvestigatorsStore } = await import('/src/state/investigators.store.ts')
    useInvestigatorsStore.getState().dispatchSanity(1, { type: 'sanity_corrected', sanity: 42 })
  })
  // What only the closing of the window saves: an event that waits for others, and a voice changed a moment ago
  const unsaved = await app.evaluate(async () => {
    const { useSessionLogStore } = await import('/src/features/investigations/session-log.store.ts')
    const { useVoicesStore } = await import('/src/state/voices.store.ts')
    const { newVoice } = await import('/src/audio/voice-presets.ts')
    await useSessionLogStore.getState().flush()
    useSessionLogStore.getState().addEntry(1, 'mythos_level_change', { from: 1, to: 3, isLast: true })
    const { id } = await useVoicesStore.getState().add({ ...newVoice([]), name: 'Antes' })
    const { setTimeout } = window
    window.setTimeout = () => 0
    useVoicesStore.getState().change(id, { name: 'Coisa no poço' })
    window.setTimeout = setTimeout
    return { events: useSessionLogStore.getState().pending.length, voice: (await window.api.getVoicePresets())[0].name }
  })
  assert.deepEqual(unsaved, { events: 1, voice: 'Antes' })
  await app.close()
  app = await launchApp(join(dir, 'data'))
  assert.equal((await investigators())[0].sanity, 42)
  const log = await app.evaluate(() => window.api.getSessionLog(1))
  assert.ok(log.some(({ payload_json }) => payload_json?.includes('"isLast":true')), 'the event that was waiting is missing')
  assert.equal((await app.evaluate(() => window.api.getVoicePresets()))[0].name, 'Coisa no poço')
  const types = new Set(log.map(({ event_type }) => event_type))
  for (const type of ['session_start', 'session_end', 'sanity_change', 'threshold_crossed', 'madness_triggered', 'mythos_level_change']) {
    assert.ok(types.has(type), `${type} is missing`)
  }
  const { from, to, name } = JSON.parse(log.find(({ event_type }) => event_type === 'sanity_change').payload_json)
  assert.deepEqual({ from, to, name }, { from: 80, to: 70, name: 'Harvey Walters' })
})
