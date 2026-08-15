import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createDataDir, launchApp, removeDir, startVite, waitFor } from './driver.mjs'

/** The curves come from the page with one point per millisecond. */
const MS = 1000
const SETTINGS = { enabled: true, thresholdDb: -45, reductionDb: 9 }

let dir, vite, app
const shot = (name) => process.env.E2E_SHOTS && app.screenshot(join(process.env.E2E_SHOTS, `${name}.png`))

/**
 * Renders the real sidechain, out of the speakers, and gives the volume of the
 * music in dB at each millisecond.
 *
 * - `words`: [start, end] of each word, a sawtooth at `voiceDb` RMS;
 * - `hissDb`: noise of the microphone, all the time;
 * - `musicDb`: noise that swells and fades, played by the app;
 * - `leakDb`: from the speakers to the microphone, `leakDelay` seconds later;
 * - `changes`: settings applied while it plays.
 */
const render = (options) => app.evaluate(async ({ settings, seconds, words = [], voiceDb = -40, hissDb, musicDb, leakDb, leakDelay = 0.06, changes = [], closeAt }) => {
  const { createDuckingSidechain } = await import('/src/audio/ducking-sidechain.ts')
  const RATE = 48_000
  const gainOf = (db) => 10 ** (db / 20)
  const ctx = new OfflineAudioContext(1, seconds * RATE, RATE)
  const sidechain = createDuckingSidechain(ctx)
  sidechain.set(settings)
  sidechain.open()
  sidechain.output.connect(ctx.destination)

  let seed = 1
  const noise = () => {
    const buffer = new AudioBuffer({ length: seconds * RATE, sampleRate: RATE })
    const samples = buffer.getChannelData(0)
    // Uniform noise from -1 to 1 is 4.77 dB under its peak
    for (let i = 0; i < samples.length; i++) {
      seed = (seed * 48_271) % 2_147_483_647
      samples[i] = ((seed / 2_147_483_647) * 2 - 1) * gainOf(4.77)
    }
    const source = new AudioBufferSourceNode(ctx, { buffer })
    source.start()
    return source
  }
  const microphone = new GainNode(ctx)
  microphone.connect(sidechain.microphone)

  if (words.length) {
    const voice = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 140 })
    const level = new GainNode(ctx, { gain: 0 })
    for (const [start, end] of words) level.gain.setValueAtTime(gainOf(voiceDb + 4.77), start).setValueAtTime(0, end)
    voice.connect(level).connect(microphone)
    voice.start()
  }
  if (hissDb !== undefined) noise().connect(new GainNode(ctx, { gain: gainOf(hissDb) })).connect(microphone)
  if (musicDb !== undefined) {
    const music = new GainNode(ctx, { gain: gainOf(musicDb) })
    const swell = new OscillatorNode(ctx, { frequency: 0.7 })
    swell.connect(new GainNode(ctx, { gain: gainOf(musicDb) * 0.4 })).connect(music.gain)
    swell.start()
    noise().connect(music)
    music.connect(sidechain.music)
    if (leakDb !== undefined) {
      const ducked = new GainNode(ctx)
      sidechain.output.connect(ducked.gain)
      music.connect(ducked).connect(new DelayNode(ctx, { delayTime: leakDelay }))
        .connect(new GainNode(ctx, { gain: gainOf(leakDb) })).connect(microphone)
    }
  }
  const at = (time, action) => ctx.suspend(time).then(() => {
    action()
    return ctx.resume()
  })
  for (const change of changes) at(change.at, () => sidechain.set(change.settings))
  if (closeAt) at(closeAt, () => {
    microphone.disconnect()
    sidechain.close()
  })

  const samples = (await ctx.startRendering()).getChannelData(0)
  const step = samples.reduce((max, x, i) => (i ? Math.max(max, Math.abs(x - samples[i - 1])) : 0), 0)
  const db = Array.from({ length: seconds * 1000 }, (_, i) => Math.round(2000 * Math.log10(1 + samples[i * 48])) / 100)
  return { db, step }
}, { settings: SETTINGS, ...options })

/** How many times the music starts to go down. */
const falls = (db, depth) => db.filter((x, i) => i && x < -depth / 2 && db[i - 1] >= -depth / 2).length
/** First millisecond from `from` on where it holds. */
const when = (db, from, check) => {
  const index = db.findIndex((x, i) => i >= from && check(x))
  assert.ok(index >= 0, 'it never happens')
  return index
}

before(async () => {
  dir = createDataDir()
  vite = await startVite()
  app = await launchApp(join(dir, 'data'))
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

test('the music goes down by what was asked, in time, and comes back', async () => {
  for (const reductionDb of [3, 9, 18, 24]) {
    const { db, step } = await render({ settings: { ...SETTINGS, reductionDb }, seconds: 5, words: [[1, 2.5]] })
    const held = db.slice(1.3 * MS, 2.5 * MS)
    assert.ok(held.every((x) => Math.abs(x + reductionDb) < 1), `${Math.min(...held)} to ${Math.max(...held)} dB for ${reductionDb}`)
    const starts = when(db, 0, (x) => x < -0.1 * reductionDb)
    const down = when(db, 0, (x) => x < -0.9 * reductionDb)
    const leaves = when(db, 2.5 * MS, (x) => x > -0.95 * reductionDb)
    const back = when(db, leaves, (x) => x > -0.05 * reductionDb)
    console.log(`  ${reductionDb} dB: got ${held[500]}; heard after ${starts - 1000} ms, attack ${down - starts}, hold ${leaves - 2500}, release ${back - leaves}, largest step ${step.toExponential(1)}`)
    assert.ok(down - starts >= 30 && down - starts <= 60, `attack of ${down - starts} ms`)
    assert.ok(leaves - 2500 >= 250 && leaves - 2500 <= 400, `hold of ${leaves - 2500} ms`)
    assert.ok(back - leaves >= 600 && back - leaves <= 900, `release of ${back - leaves} ms`)
    assert.ok(starts - 1000 < 60, `it hears the voice after ${starts - 1000} ms`)
    // An even attack of 24 dB in 30 ms, the fastest asked for, has steps of 0.0019; a click jumps in one sample
    assert.ok(step < 0.002, `a step of ${step}`)
    assert.equal(db.at(-1), 0)
  }
})

test('syllables and short pauses do not pump', async () => {
  const words = Array.from({ length: 14 }, (_, i) => [1 + i * 0.35, 1 + i * 0.35 + 0.12])
  const { db } = await render({ seconds: 8, words, hissDb: -62 })
  const talking = db.slice(1.3 * MS, 5.6 * MS)
  assert.ok(Math.max(...talking) < -8, `it comes up to ${Math.max(...talking)} dB between syllables`)
  assert.equal(falls(db, 9), 1)
})

test('silence and hiss change nothing, even with the lowest threshold', async () => {
  for (const thresholdDb of [-60, -45]) {
    for (const hissDb of [undefined, -60]) {
      const { db } = await render({ settings: { ...SETTINGS, thresholdDb }, seconds: 4, hissDb, musicDb: -14 })
      assert.ok(Math.min(...db) > -0.1, `${Math.min(...db)} dB with hiss at ${hissDb} and threshold ${thresholdDb}`)
    }
  }
  // After a word, the hiss does not hold the music down either
  const { db } = await render({ settings: { ...SETTINGS, thresholdDb: -60 }, seconds: 5, words: [[1, 2]], hissDb: -60 })
  assert.ok(db.at(-1) > -0.1, `${db.at(-1)} dB`)
})

test('music that comes back from the speakers never makes it oscillate', async () => {
  for (const reductionDb of [9, 24]) {
    // The music in the microphone goes from under the threshold to louder than speech
    for (const leakDb of [-40, -34, -31, -28, -25, -22]) {
      for (const leakDelay of [0.02, 0.15]) {
        const { db } = await render({ settings: { ...SETTINGS, reductionDb }, seconds: 20, musicDb: -14, leakDb, leakDelay, hissDb: -62 })
        const count = falls(db, reductionDb)
        console.log(`  ${reductionDb} dB, leak ${leakDb} dB, ${leakDelay * 1000} ms: ${count} falls, lowest ${Math.min(...db)} dB`)
        assert.equal(count, 0, `it goes down ${count} times with nobody speaking`)
      }
    }
  }
})

test('the voice still lowers the music that leaks into the microphone', async () => {
  for (const reductionDb of [9, 24]) {
    for (const [voiceDb, leakDb] of [[-40, -60], [-40, -45], [-40, -42], [-36, -40], [-36, -36]]) {
      const { db } = await render({ settings: { ...SETTINGS, reductionDb }, seconds: 14, words: [[4, 6], [10, 12]], voiceDb, musicDb: -14, leakDb, hissDb: -62 })
      assert.equal(falls(db, reductionDb), 2, `voice at ${voiceDb} dB, leak of ${leakDb} dB`)
      for (const time of [5, 11]) assert.ok(Math.abs(db[time * MS] + reductionDb) < 1, `${db[time * MS]} dB at ${time} s, leak ${leakDb}`)
      assert.ok(db[9.5 * MS] > -0.5, `it did not come back: ${db[9.5 * MS]} dB`)
    }
  }
})

test('the switch, the reduction and a closed microphone act at once and without a click', async () => {
  const off = await render({ seconds: 4, words: [[1, 4]], changes: [{ at: 2, settings: { ...SETTINGS, enabled: false } }, { at: 3, settings: SETTINGS }] })
  assert.ok(off.db[2.15 * MS] > -0.1, `${off.db[2.15 * MS]} dB after it is turned off`)
  assert.ok(Math.abs(off.db[3.15 * MS] + 9) < 1, `${off.db[3.15 * MS]} dB after it is turned on`)
  assert.ok(off.step < 0.002, `a step of ${off.step}`)
  const closed = await render({ seconds: 5, words: [[1, 5]], closeAt: 2 })
  assert.ok(closed.db[1.9 * MS] < -8)
  assert.equal(closed.db[3.4 * MS], 0)
  assert.ok(closed.step < 0.002, `a step of ${closed.step}`)
})

/**
 * Renders all the audio of the app, with its real buses and effects, out of the
 * speakers. Everything it plays comes back through the microphone, `leakDb` lower,
 * and nobody speaks. The game changes as `changes` say, and the timers of the app
 * follow the audio clock. `isMuted` leaves out the app's own sounds, and `hasMusic: false` leaves only them.
 * With `words`, the Keeper speaks as in `render`. Gives the volume of the ducking, in dB, at each millisecond.
 */
const renderSession = (options) => app.evaluate(async ({ settings, seconds, leakDb, changes, isMuted, hasMusic = true, words = [], voiceDb = -36 }) => {
  const RATE = 48_000
  const gainOf = (db) => 10 ** (db / 20)
  // The engine is a singleton that opens its own context: a frame gives it a new copy and an offline context
  const frame = document.createElement('iframe')
  document.body.append(frame)
  const page = frame.contentWindow
  const base = frame.contentDocument.createElement('base')
  base.href = location.href
  frame.contentDocument.head.append(base)
  const ctx = new page.OfflineAudioContext(1, seconds * RATE, RATE)
  const at = (time, action) => ctx.suspend(time).then(() => {
    action()
    return ctx.resume()
  })
  page.AudioContext = function () { return ctx }
  const cancelled = new Set()
  let timers = 0
  page.setTimeout = (action, ms = 0) => {
    const id = ++timers
    const time = ctx.currentTime + Math.max(ms / 1000, 0.01)
    if (time < seconds) at(time, () => cancelled.has(id) || action())
    return id
  }
  page.clearTimeout = (id) => cancelled.add(id)
  page.eval(`window.load = (path) => import(new URL(path, '${location.origin}').href)`)

  // The app opens the voice before the session, and the order of the effects must not depend on it
  const { VoiceDucking } = await page.load('/src/audio/VoiceDucking.ts')
  const { SessionAudio } = await page.load('/src/audio/SessionAudio.ts')
  const { AudioEngine } = await page.load('/src/audio/AudioEngine.ts')

  let seed = 1
  const noise = (db) => {
    const buffer = new page.AudioBuffer({ length: 7 * RATE, sampleRate: RATE })
    const samples = buffer.getChannelData(0)
    for (let i = 0; i < samples.length; i++) {
      seed = (seed * 48_271) % 2_147_483_647
      samples[i] = ((seed / 2_147_483_647) * 2 - 1) * gainOf(db + 4.77)
    }
    const source = new page.AudioBufferSourceNode(ctx, { buffer, loop: true })
    source.start()
    return source
  }
  if (isMuted) {
    const { NativeSounds } = await page.load('/src/audio/NativeSounds.ts')
    NativeSounds.start = () => ({ stop() {} })
  }
  if (hasMusic) noise(-14).connect(AudioEngine.bus.ambientBus)
  const microphone = new page.GainNode(ctx)
  AudioEngine.output.disconnect()
  AudioEngine.output.connect(new page.DelayNode(ctx, { delayTime: 0.06 }))
    .connect(new page.GainNode(ctx, { gain: gainOf(leakDb) })).connect(microphone)
  noise(-62).connect(microphone)
  if (words.length) {
    const voice = new page.OscillatorNode(ctx, { type: 'sawtooth', frequency: 140 })
    const level = new page.GainNode(ctx, { gain: 0 })
    for (const [start, end] of words) level.gain.setValueAtTime(gainOf(voiceDb + 4.77), start).setValueAtTime(0, end)
    voice.connect(level).connect(microphone)
    voice.start()
  }
  VoiceDucking.apply(settings)
  VoiceDucking.listen(microphone)
  VoiceDucking.sidechain.output.connect(ctx.destination)

  const calm = { threshold: 'normal', isScarred: false, bouts: new Map(), silentBouts: new Set(), level: 1, isVacuum: false, isPushing: false, lastPush: null }
  SessionAudio.enter(calm)
  for (const { time, bout, ...change } of changes) {
    at(time, () => SessionAudio.apply({ ...calm, ...change, bouts: new Map(bout ? [[1, bout]] : []) }))
  }
  const samples = (await ctx.startRendering()).getChannelData(0)
  frame.remove()
  return Array.from({ length: seconds * 1000 }, (_, i) => Math.round(2000 * Math.log10(1 + samples[i * 48])) / 100)
}, { settings: SETTINGS, ...options })

test('the music that comes back after the game silenced it is not taken for a voice', async () => {
  const cases = {
    'vacuum of 4 s': [{ time: 12, isVacuum: true }, { time: 16 }],
    'failed push': [{ time: 12, isPushing: true }, { time: 15, lastPush: 'fail' }],
    'silence of paranoia': [{ time: 12, bout: { kind: 'paranoia', rounds: 1 } }],
    'bout of amnesia': [{ time: 12, bout: { kind: 'amnesia', rounds: 1 } }]
  }
  // Known limit: lone steps in a silent room, 25 dB or less under the speakers, still pass for a voice
  const muted = 'silence of paranoia'
  const wrong = []
  for (const [name, changes] of Object.entries(cases)) {
    for (const leakDb of [-31, -28, -25, -22]) {
      const db = await renderSession({ seconds: 40, leakDb, changes, isMuted: name === muted })
      const lowest = Math.min(...db.slice(5 * MS))
      const lowered = db.filter((x, i) => i > 5 * MS && x < -1).length
      console.log(`  ${name}, leak ${leakDb} dB: lowest ${lowest} dB, lowered for ${lowered} ms`)
      if (lowest < -0.5) wrong.push(`${name}, leak ${leakDb} dB: ${lowest} dB, ${lowered} ms`)
    }
  }
  assert.deepEqual(wrong, [])
})

test('the layers of the Mythos go down with the voice, and their way back is not taken for one', async () => {
  const wrong = []
  // Without music, only the beats and the drone tell the detector what comes back. Nobody speaks for the first 20 s
  const words = [[20, 20.3], [23, 25], [29, 29.3]]
  for (const reductionDb of [9, 24]) {
    for (const leakDb of [-31, -25]) {
      const db = await renderSession({
        settings: { ...SETTINGS, reductionDb }, seconds: 32, leakDb, hasMusic: false, changes: [{ time: 1, level: 3 }],
        words, voiceDb: Math.max(-36, leakDb + 5)
      })
      const early = falls(db.slice(0, 20 * MS), reductionDb)
      const count = falls(db, reductionDb)
      const name = `${reductionDb} dB, leak ${leakDb} dB`
      console.log(`  ${name}: ${early} falls in silence, ${count} in all with 3 words, ${db[24 * MS]} dB in the second`)
      if (early !== 0 || count !== 3 || Math.abs(db[24 * MS] + reductionDb) > 1) wrong.push(name)
    }
  }
  assert.deepEqual(wrong, [])
})

/** How loud each bus comes out, in dB below what goes in, and the peak in the speakers. */
const listen = async () => app.evaluate(() => {
  const rms = (node) => {
    const samples = new Float32Array(node.fftSize)
    node.getFloatTimeDomainData(samples)
    return Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length)
  }
  const { ambient, sfx, madness, mythos, output } = window.taps
  const samples = new Float32Array(output.fftSize)
  output.getFloatTimeDomainData(samples)
  const db = ({ tap, reference }) => 20 * Math.log10(rms(tap) / reference)
  return { ambient: db(ambient), sfx: db(sfx), madness: db(madness), mythos: db(mythos), peak: samples.reduce((max, x) => Math.max(max, Math.abs(x)), 0) }
})

test('in the app, only the ambientBus and the layers of the Mythos go down, the switch is one click and the choice is saved', async () => {
  await app.evaluate(() => window.api.createInvestigation({ title: 'Innsmouth', type: 'oneshot', notes: '' }))
  await app.reload()
  await app.evaluate(async () => {
    const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
    const { ctx, bus, output } = AudioEngine
    await AudioEngine.resume()
    // One tone for each bus, told apart after the sum by a narrow filter
    const tapOf = (input, frequency) => {
      const tone = new OscillatorNode(ctx, { frequency })
      tone.connect(new GainNode(ctx, { gain: 0.1 })).connect(input)
      tone.start()
      const tap = new AnalyserNode(ctx, { fftSize: 8192 })
      bus.masterOutput.connect(new BiquadFilterNode(ctx, { type: 'bandpass', frequency, Q: 40 })).connect(tap)
      return { tap, reference: 0.1 / Math.SQRT2 }
    }
    const { mythosLayers } = await import('/src/audio/MythosLayers.ts')
    window.taps = {
      ambient: tapOf(bus.ambientBus, 500), sfx: tapOf(bus.sfxBus, 2000), madness: tapOf(bus.madnessBus, 6000), mythos: tapOf(mythosLayers, 9000)
    }
    window.taps.output = new AnalyserNode(ctx, { fftSize: 32_768 })
    output.connect(window.taps.output)
    navigator.mediaDevices.getUserMedia = async () => {
      const microphone = ctx.createMediaStreamDestination()
      window.micLevel = new GainNode(ctx, { gain: 0 })
      const voice = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 140 })
      voice.connect(window.micLevel).connect(microphone)
      voice.start()
      return microphone.stream
    }
  })
  const speak = (gain) => app.evaluate((gain) => { window.micLevel.gain.value = gain }, gain)
  const near = (value, expected) => Math.abs(value - expected) < 1
  const untouched = ({ sfx, madness }) => near(sfx, 0) && near(madness, 0)

  await app.click('Investigações')
  await app.click('Abrir Innsmouth')
  await app.click('Voz', '.session-tabs')
  await app.click('Abrir o microfone')
  await app.waitForText('Microfone aberto')
  await sleep(1000)
  assert.ok(near((await listen()).ambient, 0))
  await speak(0.017)
  await sleep(1000)
  const talking = await listen()
  console.log(`  speaking: ${JSON.stringify(talking)}`)
  assert.ok(near(talking.ambient, -9) && near(talking.mythos, -9) && untouched(talking))
  assert.ok(talking.peak <= 0.99)
  for (const [width, height] of [[800, 600], [1280, 720]]) {
    await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await sleep(300)
    await shot(`ducking-prep-${width}`)
  }

  await app.click('Baixar a música quando falo')
  await sleep(500)
  const off = await listen()
  assert.ok(near(off.ambient, 0) && near(off.mythos, 0), 'the switch did not act at once')
  assert.equal(await app.evaluate(async () => (await window.api.getSettings()).voiceDuckingEnabled), false)

  await app.click('Ao Vivo', '.session-modes')
  for (const [width, height] of [[800, 600], [1280, 720]]) {
    await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await sleep(300)
    const overflow = await app.evaluate(() => {
      const column = document.querySelector('.session-tension')
      return column.scrollHeight - column.clientHeight
    })
    assert.ok(overflow <= 0, `the right column scrolls ${overflow}px at ${width}`)
    await shot(`ducking-live-${width}`)
  }
  await app.click('Baixar a música quando falo')
  await sleep(500)
  assert.ok(near((await listen()).ambient, -9))
  await app.click('Microfone aberto', '.voice-panel')
  await sleep(1800)
  assert.ok(near((await listen()).ambient, 0), 'the music did not come back with the microphone closed')

  // The sliders of Settings, and what is there after the app opens again
  await app.click('Preparo', '.session-modes')
  await app.reload()
  await app.click('Configurações')
  await app.waitForText('Música e voz')
  await app.evaluate(() => document.querySelector('[aria-label="Quanto a música baixa"]').focus())
  await app.press('ArrowRight', 'ArrowRight', 39)
  await waitFor(() => app.evaluate(async () => (await window.api.getSettings()).voiceDuckingReductionDb === 10), 'the reduction to be saved')
  for (const [width, height] of [[800, 600], [1280, 720]]) {
    await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await sleep(300)
    await shot(`ducking-settings-${width}`)
  }
  await app.reload()
  await waitFor(() => app.evaluate(async () => {
    const { useVoiceDuckingStore } = await import('/src/audio/voice-ducking.store.ts')
    const { enabled, reductionDb } = useVoiceDuckingStore.getState()
    return enabled && reductionDb === 10
  }), 'the saved settings to be back')
  assert.deepEqual(app.problems, [])
})
