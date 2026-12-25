import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createDataDir, launchApp, removeDir, startVite, waitFor } from './driver.mjs'

const SAMPLE_RATE = 48_000
const TONE = 440

let dir, vite, app, presets
const shot = (name) => process.env.E2E_SHOTS && app.screenshot(join(process.env.E2E_SHOTS, `${name}.png`))
const ratio = (semitones) => 2 ** (semitones / 12)
const peak = (samples) => samples.reduce((max, x) => Math.max(max, Math.abs(x)), 0)
/** The jumps of the delay lines move the peak by up to one sweep. */
const tolerance = (semitones) => Math.abs(1 - ratio(semitones)) / 0.05 + 3
/** The largest step between two samples: a click is far above that of the tone. */
const steepest = (samples) => samples.reduce((max, x, i) => (i ? Math.max(max, Math.abs(x - samples[i - 1])) : 0), 0)

function level(samples, frequency) {
  let re = 0
  let im = 0
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i] * Math.sin((Math.PI * i) / samples.length) ** 2
    const angle = (2 * Math.PI * frequency * i) / SAMPLE_RATE
    re += x * Math.cos(angle)
    im += x * Math.sin(angle)
  }
  return Math.hypot(re, im)
}

function strongest(samples, from = 150, to = 1000) {
  let best = { frequency: 0, value: 0 }
  for (let frequency = from; frequency <= to; frequency += 2) {
    const value = level(samples, frequency)
    if (value > best.value) best = { frequency, value }
  }
  return best.frequency
}

/** Renders the real chain, out of the speakers. `changes` are applied while it plays. */
const render = (options) => app.evaluate(async ({ params, seconds = 1, amplitude = 0.25, frequency = 440, from = 0, until, changes = [], closeAt }) => {
  const { createVoiceChain } = await import('/src/audio/voice-chain.ts')
  const ctx = new OfflineAudioContext(2, seconds * 48_000, 48_000)
  const chain = createVoiceChain(ctx, params)
  if (amplitude > 0) {
    const tone = new OscillatorNode(ctx, { frequency })
    const gain = new GainNode(ctx, { gain: amplitude })
    tone.connect(gain).connect(chain.input)
    tone.start(from)
    if (until) tone.stop(until)
  }
  chain.output.connect(ctx.destination)
  const at = (time, action) => ctx.suspend(time).then(() => {
    action()
    return ctx.resume()
  })
  for (const change of changes) at(change.at, () => chain.apply(change.params))
  if (closeAt) at(closeAt, chain.close)
  const buffer = await ctx.startRendering()
  return [0, 1].map((channel) => Array.from(buffer.getChannelData(channel), (x) => Math.round(x * 1e6) / 1e6))
}, options)

const clean = (change) => ({ pitchShift: 0, reverbAmount: 0, distortion: 0, echoDelay: 0.1, ...change })

before(async () => {
  dir = createDataDir()
  vite = await startVite()
  app = await launchApp(join(dir, 'data'))
  presets = await app.evaluate(async () => (await import('/src/audio/voice-presets.ts')).VOICE_PRESETS)
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

test('a 440 Hz tone comes out at the pitch of each preset', async () => {
  const cases = [...presets, ...[0, 5, 12].map((pitchShift) => ({ name: `${pitchShift}`, params: clean({ pitchShift }) }))]
  for (const { name, params } of cases) {
    const [left] = await render({ params })
    const found = strongest(left.slice(SAMPLE_RATE / 2))
    const expected = TONE * ratio(params.pitchShift)
    console.log(`  ${name}: ${found} Hz, expected ${expected.toFixed(1)} Hz`)
    assert.ok(Math.abs(found - expected) <= tolerance(params.pitchShift), `${name} came out at ${found} Hz`)
  }
})

/** Syllables of a sawtooth, at the level of speech in a microphone without the processing of calls. */
const speak = (params, db, volume) => app.evaluate(async ({ params, db, volume }) => {
  const { createVoiceChain } = await import('/src/audio/voice-chain.ts')
  const ctx = new OfflineAudioContext(2, 4 * 48_000, 48_000)
  const chain = createVoiceChain(ctx, params, volume)
  const voice = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 140 })
  // A sawtooth is 4.8 dB under its peak, and the syllables take about 4 dB more
  const gain = new GainNode(ctx, { gain: 0 })
  for (let time = 0; time < 4; time += 0.25) gain.gain.setTargetAtTime(10 ** ((db + 8.8) / 20), time, 0.02).setTargetAtTime(0, time + 0.15, 0.02)
  voice.connect(gain).connect(chain.input)
  voice.start()
  chain.output.connect(ctx.destination)
  const samples = (await ctx.startRendering()).getChannelData(0).slice(48_000)
  // JSON has no -Infinity
  return Math.max(-200, 10 * Math.log10(samples.reduce((sum, x) => sum + x * x, 0) / samples.length))
}, { params, db, volume })

test('speech from a weak microphone comes out loud, and about the same in every voice', async () => {
  const levels = []
  for (const { name, params } of presets) {
    const [low, normal, loud] = [await speak(params, -50), await speak(params, -40), await speak(params, -25)]
    console.log(`  ${name}: ${low.toFixed(1)}, ${normal.toFixed(1)} and ${loud.toFixed(1)} dB for speech at -50, -40 and -25 dB`)
    assert.ok(normal > -24, `${name} comes out at ${normal} dB`)
    assert.ok(loud - low < 14, `${name}: ${loud - low} dB between a low and a loud voice`)
    levels.push(normal)
  }
  assert.ok(Math.max(...levels) - Math.min(...levels) < 5, `from ${Math.min(...levels)} to ${Math.max(...levels)} dB`)
})

test('the hiss of the pauses is not raised with the voice', async () => {
  for (const { name, params } of presets) {
    const hiss = await speak(params, -66)
    assert.ok(hiss < -50, `${name}: ${hiss} dB`)
  }
})

test('the volume of the voice goes from silence to 400%', async () => {
  const { params } = presets[0]
  const normal = await speak(params, -40, 1)
  assert.ok(Math.abs((await speak(params, -40, 4)) - normal - 12) < 0.5)
  assert.equal(await speak(params, -40, 0), -200)
})

test('silence comes out silent in every preset', async () => {
  for (const { name, params } of presets) {
    const [left, right] = await render({ params, amplitude: 0 })
    assert.ok(peak(left) < 0.001 && peak(right) < 0.001, `${name}: ${peak(left)}, ${peak(right)}`)
  }
})

test('the voice arrives in less than 50 ms', async () => {
  for (const { name, params } of presets) {
    const [left] = await render({ params: { ...params, reverbAmount: 0 } })
    const first = left.findIndex((x) => Math.abs(x) > 0.02) / SAMPLE_RATE
    console.log(`  ${name}: ${(first * 1000).toFixed(1)} ms`)
    assert.ok(first >= 0 && first < 0.05, `${name}: ${first} s`)
  }
})

test('the echoes of Nyarlathotep cross from side to side, and those of the others do not', async () => {
  const echoes = async (id) => {
    const { params } = presets.find((preset) => preset.id === id)
    const [left, right] = await render({ params, seconds: 2, until: 0.1 })
    return [1, 2, 3, 4].map((n) => {
      const start = Math.round(params.echoDelay * n * SAMPLE_RATE)
      const part = (samples) => peak(samples.slice(start + 2400, start + 4800))
      return { left: part(left), right: part(right) }
    })
  }
  const crossing = await echoes('nyarlathotep')
  crossing.forEach(({ left, right }, i) => {
    const [loud, quiet] = i % 2 ? [right, left] : [left, right]
    assert.ok(loud > 0.005 && quiet < loud / 10, `echo ${i + 1}: left ${left}, right ${right}`)
    if (i) assert.ok(loud < Math.max(crossing[i - 1].left, crossing[i - 1].right), `echo ${i + 1} grows`)
  })
  for (const { left, right } of await echoes('shoggoth')) assert.ok(Math.abs(left - right) < 0.001)
})

test('the bubbles follow their speed', async () => {
  for (const bubbleRate of [2, 4, 8]) {
    const [left] = await render({ params: clean({ bubbleRate }), seconds: 3 })
    // Loudness every 10 ms, and the speed at which it changes the most
    const loudness = Array.from({ length: 200 }, (_, i) => {
      const part = left.slice((i + 100) * 480, (i + 101) * 480)
      return Math.sqrt(part.reduce((sum, x) => sum + x * x, 0) / part.length)
    })
    const mean = loudness.reduce((sum, x) => sum + x, 0) / loudness.length
    const swing = (rate) => Math.hypot(...[Math.cos, Math.sin].map((wave) =>
      loudness.reduce((sum, x, i) => sum + (x - mean) * wave(2 * Math.PI * rate * i * 0.01), 0))) / (loudness.length * mean)
    const others = [0.6, 1.3, 2.5].map((factor) => swing(bubbleRate * factor))
    assert.ok(swing(bubbleRate) > 0.05 && swing(bubbleRate) > Math.max(...others), `${bubbleRate}/s: ${swing(bubbleRate)}, others ${others}`)
  }
})

test('presets, knobs and the end of the voice do not click', async () => {
  const dry = (params) => ({ ...params, reverbAmount: 0 })
  for (const from of presets) {
    for (const to of presets.filter((preset) => preset !== from)) {
      const [left] = await render({ params: dry(from.params), changes: [{ at: 0.5, params: dry(to.params) }] })
      const steady = Math.max(steepest(left.slice(9600, 24_000)), steepest(left.slice(38_400)))
      const during = steepest(left.slice(24_000, 38_400))
      // Without the ramps, most of these changes reach from 2.4 to 11 times
      assert.ok(during < steady * 2.2, `${from.name} → ${to.name}: step of ${during}, steady ${steady}`)
    }
    const [left] = await render({ params: from.params, closeAt: 0.5 })
    assert.ok(steepest(left.slice(24_000)) < steepest(left.slice(9600, 24_000)) * 1.5, `${from.name} clicks at the end`)
    assert.equal(peak(left.slice(28_800)), 0)
  }
})

test('the parameters changed in silence are there when the voice comes back', async () => {
  const { params } = presets[0]
  const [left] = await render({ params, from: 0.8, seconds: 1.6, changes: [{ at: 0.3, params: clean({ pitchShift: 5 }) }] })
  assert.ok(peak(left.slice(0, 0.8 * SAMPLE_RATE)) < 0.001)
  const voice = left.slice(0.9 * SAMPLE_RATE)
  const found = strongest(voice)
  assert.ok(Math.abs(found - TONE * ratio(5)) <= tolerance(5), `${found} Hz`)
  assert.ok(Math.abs(peak(voice) - 0.25) < 0.05, `the level is ${peak(voice)}`)
})

test('the microphone goes through the panel, the knobs and its own input', async () => {
  await app.evaluate(async () => {
    await window.api.createInvestigation({ title: 'Innsmouth', type: 'oneshot', notes: '' })
  })
  await app.reload()
  // A tone in the place of the microphone
  await app.evaluate(async () => {
    const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
    const { ctx } = AudioEngine
    window.voiceTap = new AnalyserNode(ctx, { fftSize: 32_768, smoothingTimeConstant: 0 })
    AudioEngine.liveVoiceInput.connect(window.voiceTap)
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      window.constraints = constraints
      const microphone = ctx.createMediaStreamDestination()
      const tone = new OscillatorNode(ctx, { frequency: 440 })
      tone.connect(new GainNode(ctx, { gain: 0.25 })).connect(microphone)
      tone.start()
      return microphone.stream
    }
  })
  const listen = async () => {
    await sleep(1000)
    return app.evaluate(() => {
      const { voiceTap } = window
      const samples = new Float32Array(voiceTap.fftSize)
      const bins = new Float32Array(voiceTap.frequencyBinCount)
      voiceTap.getFloatTimeDomainData(samples)
      voiceTap.getFloatFrequencyData(bins)
      return {
        peak: samples.reduce((max, x) => Math.max(max, Math.abs(x)), 0),
        frequency: (bins.indexOf(Math.max(...bins)) * voiceTap.context.sampleRate) / voiceTap.fftSize
      }
    })
  }
  const knobs = () => app.evaluate(() => [...document.querySelectorAll('.voice-knob input')].map((input) => input.ariaLabel))
  const tone = async () => app.evaluate(() => Number(document.querySelector('.voice-knob input').value))

  await app.click('Investigações')
  await app.click('Abrir Innsmouth')
  await app.click('Voz', '.session-tabs')
  await app.click('Abrir o microfone')
  await app.waitForText('Microfone aberto')
  assert.deepEqual(await app.evaluate(() => window.constraints.audio),
    { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 })
  for (const { name, params } of presets) {
    await app.click(name, '.voice-presets')
    assert.equal((await knobs()).includes('Velocidade do borbulho'), params.bubbleRate !== undefined, name)
    const { frequency } = await listen()
    assert.ok(Math.abs(frequency - TONE * ratio(params.pitchShift)) <= tolerance(params.pitchShift), `${name}: ${frequency} Hz`)
  }

  // One step of the knob is one semitone, and choosing a preset takes it back
  await app.click('Cultista', '.voice-presets')
  await app.evaluate(() => document.querySelector('.voice-knob input').focus())
  for (let i = 0; i < 7; i++) await app.press('ArrowRight', 'ArrowRight', 39)
  assert.equal(await tone(), 5)
  const raised = (await listen()).frequency
  assert.ok(Math.abs(raised - TONE * ratio(5)) <= tolerance(5), `+5 semitones: ${raised} Hz`)
  await shot('voice-knobs')
  await app.click('Cultista', '.voice-presets')
  assert.equal(await tone(), -2)

  await app.click('Ao Vivo', '.session-modes')
  await app.waitForText('Microfone aberto')
  assert.deepEqual(await knobs(), [])
  const overflow = await app.evaluate(() => {
    const column = document.querySelector('.session-tension')
    return column.scrollHeight - column.clientHeight
  })
  assert.ok(overflow <= 0, `the right column scrolls ${overflow}px`)
  await shot('voice-live')

  await app.click('Microfone aberto', '.voice-panel')
  for (const { name } of presets) {
    await app.click(name, '.voice-presets')
    const { peak } = await listen()
    assert.ok(peak < 0.001, `${name} with the microphone closed: ${peak}`)
  }
  await waitFor(() => app.problems.length === 0, `no problems in the page: ${app.problems.join('\n')}`, 500)
})

test('the panel shows what the microphone gives, says when nothing comes, and keeps the volume of the voice', async () => {
  // A microphone at -40 dB that can be cut
  await app.evaluate(async () => {
    const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
    const { VoiceModulator } = await import('/src/audio/VoiceModulator.ts')
    VoiceModulator.stop()
    const { ctx } = AudioEngine
    navigator.mediaDevices.getUserMedia = async () => {
      const microphone = ctx.createMediaStreamDestination()
      window.micLevel = new GainNode(ctx, { gain: 0.014 })
      const tone = new OscillatorNode(ctx, { frequency: 300 })
      tone.connect(window.micLevel).connect(microphone)
      tone.start()
      return microphone.stream
    }
  })
  const bar = () => app.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector('.mic-meter span')).transform).a)
  const isDead = () => app.evaluate(() => document.querySelector('.voice-panel .message.is-warning') !== null)
  if (await app.evaluate(() => document.querySelector('.voice-panel.is-prep') === null)) {
    await app.click('Preparo', '.session-modes')
    await app.click('Voz', '.session-tabs')
  }
  assert.equal(await bar(), 0)
  await app.click('Abrir o microfone')
  await waitFor(async () => Math.abs((await bar()) - 0.45) < 0.05, 'the meter to show -40 dB')
  assert.equal(await isDead(), false)
  for (const [width, height] of [[800, 600], [1280, 720]]) {
    await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await sleep(300)
    await shot(`voice-level-${width}`)
  }

  await app.evaluate(() => { window.micLevel.gain.value = 0 })
  await waitFor(isDead, 'the notice of a microphone without sound')
  await shot('voice-dead')
  await app.evaluate(() => { window.micLevel.gain.value = 0.014 })
  await waitFor(async () => !(await isDead()), 'the notice to leave')

  await app.evaluate(() => document.querySelector('[aria-label="Volume da voz"]').focus())
  await app.press('End', 'End', 35)
  await waitFor(async () => (await app.evaluate(async () => (await window.api.getSettings()).voiceVolume)) === 4, 'the volume to be saved')
  await app.reload()
  assert.equal(await app.evaluate(async () => (await import('/src/state/volume.store.ts')).useVolumeStore.getState().voice), 4)
})
