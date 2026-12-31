/** The voices that the Keeper creates: what each control does to the sound, and the studio where they are made. */
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createDataDir, launchApp, removeDir, startVite, waitFor } from './driver.mjs'

const RATE = 48_000
const SIZES = [[800, 600], [1280, 720]]

let dir, vite, app
const shot = (name) => process.env.E2E_SHOTS && app.screenshot(join(process.env.E2E_SHOTS, `studio-${name}.png`))
const setSize = async (width, height) => {
  await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  await sleep(300)
}

/**
 * Renders voices through the real chain, out of the speakers. Each voice is a
 * native id, or changes over a new voice; `voices[1]` comes in at `changeAt`.
 */
const render = (options) => app.evaluate(async ({ voices, seconds = 1, frequency = 440, type = 'sine', amplitude = 0.25, until, changeAt, syllables, formants = [] }) => {
  const { createVoiceChain } = await import('/src/audio/voice-chain.ts')
  const { newVoice, toVoice, VOICE_PRESETS } = await import('/src/audio/voice-presets.ts')
  const { levelOf, measureVoice } = await import('/src/audio/voice-loudness.ts')
  const params = await Promise.all(voices.map(async ({ native, leveled, name, ...change }) => {
    const voice = VOICE_PRESETS.find(({ id }) => id === native) ?? toVoice('custom-1', { ...newVoice([]), ...change })
    if (leveled) await measureVoice(voice)
    return { ...voice.params, level: leveled || native ? levelOf(voice) : 1 }
  }))
  const ctx = new OfflineAudioContext(2, seconds * 48_000, 48_000)
  const chain = createVoiceChain(ctx, params[0])
  if (amplitude > 0) {
    const tone = new OscillatorNode(ctx, { frequency, type })
    const gain = new GainNode(ctx, { gain: syllables ? 0 : amplitude })
    for (let time = 0; syllables && time < seconds; time += 0.25) {
      gain.gain.setTargetAtTime(amplitude, time, 0.02).setTargetAtTime(0, time + 0.15, 0.02)
    }
    let sound = tone
    for (const [center, boost] of formants) sound = sound.connect(new BiquadFilterNode(ctx, { type: 'peaking', frequency: center, Q: 2, gain: boost }))
    if (formants.length) sound = sound.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 5000, Q: -3 }))
    sound.connect(gain).connect(chain.input)
    tone.start()
    if (until) tone.stop(until)
  }
  chain.output.connect(ctx.destination)
  if (changeAt) ctx.suspend(changeAt).then(() => {
    chain.apply(params[1])
    return ctx.resume()
  })
  const buffer = await ctx.startRendering()
  return [0, 1].map((channel) => Array.from(buffer.getChannelData(channel), (x) => Math.round(x * 1e6) / 1e6))
}, options)

const peak = (samples) => samples.reduce((max, x) => Math.max(max, Math.abs(x)), 0)
const mean = (samples) => samples.reduce((sum, x) => sum + x, 0) / samples.length
const db = (samples) => 10 * Math.log10(samples.reduce((sum, x) => sum + x * x, 0) / samples.length + 1e-14)
/** The largest step between two samples: a click is far above that of the tone. */
const steepest = (samples) => samples.reduce((max, x, i) => (i ? Math.max(max, Math.abs(x - samples[i - 1])) : 0), 0)
/** Of one frequency, in dB. */
function level(samples, frequency) {
  let re = 0
  let im = 0
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i] * Math.sin((Math.PI * i) / samples.length) ** 2
    const angle = (2 * Math.PI * frequency * i) / RATE
    re += x * Math.cos(angle)
    im += x * Math.sin(angle)
  }
  return 20 * Math.log10((Math.hypot(re, im) * 4) / samples.length + 1e-9)
}
const loudness = (params) => app.evaluate(async (params) => (await import('/src/audio/voice-loudness.ts')).measureLoudness(params), params)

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

test('the native voices are as loud as before this studio, and a copy of one sounds like it', async () => {
  // Measured with the chain that had no studio, whose samples were the same as those of this one. The radio came later
  const before = { 'deep-one': -17.4, nyarlathotep: -16.9, cultist: -17, shoggoth: -16.8, 'radio-1920': -15.1 }
  const voices = await app.evaluate(async () => {
    const { VOICE_PRESETS, copyVoice, toVoice } = await import('/src/audio/voice-presets.ts')
    const { levelOf, measureVoice } = await import('/src/audio/voice-loudness.ts')
    return Promise.all(VOICE_PRESETS.map(async (voice) => {
      const copy = copyVoice(voice, [])
      const own = toVoice('custom-1', copy)
      await measureVoice(own)
      return { level: levelOf(own), id: voice.id, native: voice.params, copy: toVoice('custom-1', copy).params, target: copy.target_lufs }
    }))
  })
  for (const { id, native, copy, target, level } of voices) {
    const [now, copied] = [await loudness(native), await loudness({ ...copy, level })]
    console.log(`  ${id}: ${now.toFixed(2)} LUFS, copy ${copied.toFixed(2)}, target of the copy ${target}`)
    assert.ok(Math.abs(now - before[id]) < 0.3, `${id}: ${now} LUFS, before ${before[id]}`)
    assert.ok(Math.abs(copied - now) < 0.7, `the copy of ${id}: ${copied}, itself ${now}`)
    assert.ok(Math.abs(target - now) < 0.5)
  }
})

test('any voice comes out near its target, also from another kind of speech, and the gain adds to it', async () => {
  const cases = [
    {}, { target_lufs: -30 }, { target_lufs: -10 }, { reverb_mix: 1 }, { eq_low_db: 12, eq_mid_db: 12, eq_high_db: 12 },
    { eq_low_db: -12, eq_mid_db: -12, eq_high_db: -12 }, { formant_shift: 12 }, { formant_shift: -12 },
    { pitch_semitones: 12 }, { pitch_semitones: -12 },
    { bubble_rate: 5, bubble_depth: 1 }, { distortion_drive: 1 }, { echo_delay_ms: 300, echo_feedback: 0.9 }, { radio_mix: 1 }
  ]
  // Two people unlike the reference of the app, and a bare buzz, 7 dB brighter at 4 kHz than any speech
  const speakers = {
    woman: { frequency: 210, formants: [[700, 9], [1200, 6], [2700, 6]] },
    man: { frequency: 105, formants: [[350, 9], [2200, 6], [3000, 5]] },
    buzz: { frequency: 170, formants: [] }
  }
  /** K-weighted, over the last 2.5 s. */
  const lufs = async (voice, speaker = 'woman') => {
    const sides = await render({ voices: [{ ...voice, leveled: true }], seconds: 4, type: 'sawtooth', syllables: true, amplitude: 0.03, ...speakers[speaker] })
    return app.evaluate(async (sides) => {
      const ctx = new OfflineAudioContext(2, sides[0].length, 48_000)
      const buffer = new AudioBuffer({ length: sides[0].length, numberOfChannels: 2, sampleRate: 48_000 })
      sides.forEach((side, i) => buffer.copyToChannel(Float32Array.from(side), i))
      const source = new AudioBufferSourceNode(ctx, { buffer })
      source.connect(new BiquadFilterNode(ctx, { type: 'highshelf', frequency: 1682, gain: 4 }))
        .connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 38, Q: -6.02 })).connect(ctx.destination)
      source.start()
      const heard = await ctx.startRendering()
      const power = [0, 1].map((i) => heard.getChannelData(i).slice(72_000)).map((x) => x.reduce((sum, y) => sum + y * y, 0) / x.length)
      return -0.691 + 10 * Math.log10(power[0] + power[1])
    }, sides)
  }
  const wrong = []
  for (const voice of cases) {
    const target = voice.target_lufs ?? -18
    const off = {}
    for (const speaker of Object.keys(speakers)) off[speaker] = Number(((await lufs(voice, speaker)) - target).toFixed(1))
    console.log(`  ${JSON.stringify(voice)}: off by ${JSON.stringify(off)}`)
    // The buzz is only shown: it is not a voice
    if (Math.max(Math.abs(off.woman), Math.abs(off.man)) >= 3) wrong.push(`${JSON.stringify(voice)}: ${JSON.stringify(off)}`)
  }
  assert.deepEqual(wrong, [])
  assert.ok(Math.abs((await lufs({ output_gain: 2 })) - (await lufs({})) - 6) < 0.3)
})

test('the timbre moves the resonances and not the pitch', async () => {
  const balance = async (formant_shift) => {
    const [left] = await render({ voices: [{ formant_shift }], type: 'sawtooth', frequency: 150, amplitude: 0.03 })
    const steady = left.slice(RATE / 2)
    assert.ok(level(steady, 150) > level(steady, 150 * 2 ** (0.5 / 12)) + 6, `the pitch moved with ${formant_shift}`)
    return level(steady, 3000) - level(steady, 300)
  }
  const [larger, same, smaller] = [await balance(-12), await balance(0), await balance(12)]
  console.log(`  highs against lows: ${larger.toFixed(1)}, ${same.toFixed(1)} and ${smaller.toFixed(1)} dB`)
  assert.ok(larger < same - 5 && smaller > same + 5, `${larger}, ${same}, ${smaller}`)
})

test('each band of the equalizer moves its own part of the voice', async () => {
  const at = async (change, frequency) => level((await render({ voices: [change], frequency, amplitude: 0.05 }))[0].slice(RATE / 2), frequency)
  for (const [band, frequency, other] of [['eq_low_db', 100, 4000], ['eq_mid_db', 1000, 100], ['eq_high_db', 9000, 300]]) {
    for (const gain of [-12, 12]) {
      const near = (await at({ [band]: gain }, frequency)) - (await at({}, frequency))
      const far = (await at({ [band]: gain }, other)) - (await at({}, other))
      console.log(`  ${band} ${gain}: ${near.toFixed(1)} dB at ${frequency} Hz, ${far.toFixed(1)} at ${other} Hz`)
      assert.ok(Math.abs(near - gain) < 2, `${band} ${gain}: ${near} dB at ${frequency} Hz`)
      assert.ok(Math.abs(far) < 2, `${band} ${gain}: ${far} dB at ${other} Hz`)
    }
  }
})

test('the distortion adds odd harmonics, alike on both sides of zero', async () => {
  const [clean] = await render({ voices: [{}] })
  for (const distortion_drive of [0.5, 1]) {
    const steady = (await render({ voices: [{ distortion_drive }] }))[0].slice(RATE / 2)
    const offset = mean(steady)
    console.log(`  ${distortion_drive}: offset ${offset.toExponential(1)}, third harmonic ${level(steady, 1320).toFixed(0)} dB, second ${level(steady, 880).toFixed(0)}`)
    assert.ok(level(steady, 1320) > level(clean.slice(RATE / 2), 1320) + 20)
    assert.ok(level(steady, 880) < level(steady, 1320) - 30, 'an even harmonic: the curve is not symmetrical')
    assert.ok(Math.abs(offset) < 0.0005, `an offset of ${offset}`)
  }
})

test('the radio of 1920 lets a narrow band through, and its noise is only there with the voice', async () => {
  const at = async (voice, frequency) => level((await render({ voices: [voice], frequency, amplitude: 0.05 }))[0].slice(RATE / 2), frequency)
  const response = {}
  for (const frequency of [100, 500, 1000, 2000, 6000]) response[frequency] = (await at({ native: 'radio-1920' }, frequency)) - (await at({}, frequency))
  console.log(`  against a plain voice: ${JSON.stringify(response, (_key, x) => (typeof x === 'number' ? Number(x.toFixed(1)) : x))} dB`)
  const middle = response[1000]
  assert.ok(response[100] < middle - 30 && response[6000] < middle - 24, 'the edges are not cut')
  assert.ok(response[500] > middle - 10 && response[2000] > middle - 10, 'the words are cut')

  // 2700 Hz is not a harmonic of the tone: what is there is the noise
  const noise = async (voice) => {
    const [left] = await render({ voices: [voice], until: 1, seconds: 3 })
    const during = Math.max(...[2600, 2700, 2800].map((frequency) => level(left.slice(RATE / 2, RATE), frequency)))
    return { during, after: db(left.slice(1.5 * RATE)) }
  }
  const [radio, plain] = [await noise({ native: 'radio-1920' }), await noise({})]
  console.log(`  noise with the voice: ${radio.during.toFixed(0)} dB, ${plain.during.toFixed(0)} in a plain one; after it, ${radio.after.toFixed(0)} dB`)
  assert.ok(radio.during > plain.during + 15 && radio.during < -40)
  assert.ok(radio.after < -90, `the noise stays alone: ${radio.after} dB`)
})

test('the room and the echoes go on after the voice, and die out', async () => {
  const tail = async (voice) => {
    const [left] = await render({ voices: [voice], until: 0.2, seconds: 4 })
    return [db(left.slice(0.35 * RATE, 0.6 * RATE)), db(left.slice(3.7 * RATE))]
  }
  const [dry] = await tail({})
  const [room, end] = await tail({ reverb_mix: 1 })
  console.log(`  after the voice: ${dry.toFixed(0)} dB dry, ${room.toFixed(0)} dB in the room, ${end.toFixed(0)} at the end`)
  assert.ok(dry < -90 && room > -45 && end < room - 40)
  const [short] = await render({ voices: [{ echo_delay_ms: 250, echo_feedback: 0.3 }], until: 0.1, seconds: 3 })
  const [long] = await render({ voices: [{ echo_delay_ms: 250, echo_feedback: 0.9 }], until: 0.1, seconds: 3 })
  const echo = (samples, n) => peak(samples.slice((0.25 * n + 0.03) * RATE, (0.25 * n + 0.1) * RATE))
  assert.ok(echo(short, 1) > 0.02 && echo(short, 6) < 0.001, `short: ${echo(short, 1)}, ${echo(short, 6)}`)
  assert.ok(echo(long, 6) > 0.02 && echo(long, 10) < echo(long, 2), `long: ${echo(long, 2)}, ${echo(long, 6)}, ${echo(long, 10)}`)
})

const EXTREMES = [
  { name: 'highest', pitch_semitones: 12, formant_shift: 12, eq_high_db: 12, reverb_mix: 1, distortion_drive: 1 },
  { name: 'lowest', pitch_semitones: -12, formant_shift: -12, eq_low_db: 12, bubble_rate: 12, bubble_depth: 1, echo_delay_ms: 1000, echo_feedback: 0.9, stereo_spread: 1 },
  { name: 'loudest', target_lufs: -10, output_gain: 4, eq_low_db: 12, eq_mid_db: 12, eq_high_db: 12 },
  { name: 'plain' }
]

test('silence stays silent and the voice arrives in less than 50 ms, at the ends of every control', async () => {
  for (const voice of EXTREMES) {
    const [left, right] = await render({ voices: [{ ...voice, leveled: true }], amplitude: 0 })
    const [heard] = await render({ voices: [voice] })
    const first = heard.findIndex((x) => Math.abs(x) > 0.01) / RATE
    console.log(`  ${voice.name}: ${(first * 1000).toFixed(1)} ms, silence at ${Math.max(peak(left), peak(right))}`)
    assert.ok(peak(left) < 0.001 && peak(right) < 0.001, `${voice.name}: ${peak(left)}`)
    assert.ok(first >= 0 && first < 0.05, `${voice.name}: ${first} s`)
  }
})

test('changing between voices, and any control from end to end, does not click', async () => {
  const check = async (from, to, label) => {
    const [left] = await render({ voices: [from, to], changeAt: 0.5 })
    const steady = Math.max(steepest(left.slice(9600, 24_000)), steepest(left.slice(38_400)))
    const ratio = steepest(left.slice(24_000, 38_400)) / steady
    if (ratio >= 2.2) clicks.push(`${label}: ${ratio.toFixed(2)} times the steady step`)
    return ratio
  }
  const clicks = []
  // Without the tails, which would hide a click
  const dry = EXTREMES.map((voice) => ({ ...voice, reverb_mix: 0, echo_delay_ms: 0, distortion_drive: 0, output_gain: 1, leveled: true }))
  const voices = [...dry, { native: 'cultist' }, { native: 'radio-1920' }]
  let worst = 0
  for (const from of voices) {
    for (const to of voices.filter((voice) => voice !== from)) {
      worst = Math.max(worst, await check(from, to, `${from.name ?? from.native} → ${to.name ?? to.native}`))
    }
  }
  const ranges = await app.evaluate(async () => (await import('/src/shared/voice-presets.ts')).VOICE_PARAM_RANGES)
  const base = { bubble_rate: 4, echo_delay_ms: 120, leveled: true }
  for (const [param, { min, max }] of Object.entries(ranges)) {
    if (param === 'output_gain' || param === 'target_lufs') continue
    for (const [a, b] of [[min, max], [max, min]]) {
      worst = Math.max(worst, await check({ ...base, [param]: a }, { ...base, [param]: b }, `${param} ${a} → ${b}`))
    }
  }
  console.log(`  worst: ${worst.toFixed(2)} times the steady step`)
  assert.deepEqual(clicks, [])
})

const openStudio = () => app.click('Criador de Vozes', '.liber-tabs')
const closeStudio = () => app.click('Biblioteca', '.liber-tabs')
const state = () => app.evaluate(async () => {
  const { mic, take, preset } = (await import('/src/audio/VoiceModulator.ts')).VoiceModulator.getState()
  return { mic, take, preset: preset.id, openTracks: window.tracks.filter((track) => track.readyState === 'live').length }
})
const savedVoices = () => app.evaluate(() => window.api.getVoicePresets())
const slide = async (param, key, code, times = 1) => {
  await app.evaluate((param) => document.querySelector(`[data-param="${param}"]`).focus(), param)
  for (let i = 0; i < times; i++) await app.press(key, key, code)
}
/** The voice that goes out now: the microphone, or a take. */
const heard = () => app.evaluate(() => {
  const samples = new Float32Array(window.voiceTap.fftSize)
  const bins = new Float32Array(window.voiceTap.frequencyBinCount)
  window.voiceTap.getFloatTimeDomainData(samples)
  window.voiceTap.getFloatFrequencyData(bins)
  return {
    peak: samples.reduce((max, x) => Math.max(max, Math.abs(x)), 0),
    frequency: (bins.indexOf(Math.max(...bins)) * window.voiceTap.context.sampleRate) / window.voiceTap.fftSize
  }
})
/** How much the ducking took from the music at most, over the last 0.7 s: 0 is nothing. */
const ducked = () => app.evaluate(() => {
  const samples = new Float32Array(window.duckTap.fftSize)
  window.duckTap.getFloatTimeDomainData(samples)
  return Math.min(...samples)
})
const waitForTone = (frequency, within, what) => waitFor(async () => {
  const now = await heard()
  return now.peak > 0.02 && Math.abs(now.frequency - frequency) < within
}, what, 20_000)

/** A tone in the place of the microphone, and ears on the voice and on the ducking. After each load of the page. */
const wire = () => app.evaluate(async () => {
  const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
  const { VoiceDucking } = await import('/src/audio/VoiceDucking.ts')
  const { ctx, bus } = AudioEngine
  window.voiceTap = new AnalyserNode(ctx, { fftSize: 16_384, smoothingTimeConstant: 0 })
  bus.voiceBus.connect(window.voiceTap)
  AudioEngine.liveVoiceInput.connect(window.voiceTap)
  window.duckTap = new AnalyserNode(ctx, { fftSize: 32_768 })
  VoiceDucking.sidechain.output.connect(window.duckTap)
  window.tracks = []
  navigator.mediaDevices.getUserMedia = async () => {
    const microphone = ctx.createMediaStreamDestination()
    const tone = new OscillatorNode(ctx, { frequency: 440 })
    tone.connect(new GainNode(ctx, { gain: 0.1 })).connect(microphone)
    tone.start()
    window.tracks.push(...microphone.stream.getTracks())
    return microphone.stream
  }
})
const openLiber = async () => {
  await app.click('Liber Azathoth')
  await waitFor(() => app.evaluate(() => document.querySelector('.feature-library') !== null), 'the Liber')
  await openStudio()
  await app.waitForText('Suas vozes')
}

/** What does not fit, in the studio. */
const layoutProblems = () => app.evaluate(() => {
  const panel = document.querySelector('.module-panel')
  const out = []
  if (panel.scrollWidth > panel.clientWidth || panel.scrollHeight > panel.clientHeight) out.push('the panel scrolls')
  for (const button of document.querySelectorAll('.feature-library button')) {
    const name = button.ariaLabel ?? button.textContent
    if (button.scrollWidth > button.clientWidth + 1) out.push(`text out of ${name}`)
    if (button.offsetHeight < 40) out.push(`${name} is ${button.offsetHeight} px high`)
  }
  const scroll = document.querySelector('.studio-scroll')
  if (scroll.clientHeight < 140) out.push(`only ${scroll.clientHeight} px for the controls`)
  if (scroll.scrollWidth > scroll.clientWidth) out.push('the controls scroll sideways')
  return out
})
const shootStudio = async (name) => {
  for (const [width, height] of SIZES) {
    await setSize(width, height)
    await shot(`${name}-${width}`)
    assert.deepEqual(await layoutProblems(), [], `${name} in ${width}x${height}`)
  }
}

test('a voice is created, renamed, edited and saved while a recording repeats with the microphone closed', async () => {
  await app.evaluate(() => window.api.createInvestigation({ title: 'Innsmouth', type: 'oneshot', notes: '' }))
  await app.reload()
  await wire()
  await openLiber()
  await shootStudio('empty')
  // Its copy only comes close, and the studio says so
  await app.click('Rádio 1920', '.studio-voices')
  await app.waitForText('uma cópia com o mesmo som')
  await shootStudio('radio')

  await app.click('Nova voz')
  await waitFor(async () => (await savedVoices()).length === 1, 'the new voice to be saved')
  await waitFor(() => app.evaluate(() => document.activeElement.closest('.studio-name') !== null), 'the focus on the name')
  await app.fill('.studio-name input', 'Coisa no poço')
  await waitFor(async () => (await savedVoices())[0].name === 'Coisa no poço', 'the name to be saved')

  await app.click('Gravar 5 segundos')
  await waitFor(async () => (await state()).take === 'recording', 'the recording')
  await shot('recording')
  assert.ok((await heard()).peak < 0.001, 'the microphone is heard while it records')
  await waitFor(async () => (await state()).take === 'playing', 'the recording to repeat by itself', 20_000)
  assert.deepEqual(await state(), { mic: 'off', take: 'playing', preset: 'deep-one', openTracks: 0 })
  const seconds = await app.evaluate(async () => (await import('/src/audio/VoiceModulator.ts')).VoiceModulator.take.duration)
  console.log(`  the recording has ${seconds.toFixed(2)} s`)
  assert.ok(seconds > 4 && seconds <= 5)
  await waitForTone(440, 6, 'the recording at its own pitch')

  // The controls change what repeats
  await slide('pitch_semitones', 'ArrowRight', 39, 12)
  await waitForTone(880, 25, 'the recording an octave up')
  await waitFor(async () => (await savedVoices())[0].pitch_semitones === 12, 'the pitch to be saved')
  await waitFor(() => app.evaluate(() => /-?\d+ LUFS/.test(document.querySelectorAll('.studio-meter')[1].textContent.replace('−', '-'))), 'the output meter')
  // More than one turn of the recording, and longer than the ducking takes to go down
  for (let i = 0; i < 8; i++) {
    assert.ok((await ducked()) > -0.001, `the recording lowers the music by ${await ducked()}`)
    await sleep(700)
  }
  assert.equal((await state()).openTracks, 0)

  // Clean and modulated, in the same turn of the recording
  const playing = () => app.evaluate(async () => {
    const { VoiceModulator } = await import('/src/audio/VoiceModulator.ts')
    window.source ??= VoiceModulator.playback.source
    return { same: VoiceModulator.playback.source === window.source, lufs: VoiceModulator.readOutputLufs() }
  })
  const pressed = () => app.evaluate(() => document.querySelector('.studio-compare [aria-pressed="true"]').textContent)
  /** The loudest reading of a second: the recording has soft ends. */
  const loudest = async () => {
    const readings = []
    for (let i = 0; i < 5; i++) {
      readings.push((await playing()).lufs)
      await sleep(200)
    }
    return Math.max(...readings)
  }
  const pressKey = () => app.press('c', 'KeyC', 67)
  await playing()
  const modulated = await loudest()
  await app.click('Voz limpa')
  await waitForTone(440, 6, 'the clean voice')
  const clean = await loudest()
  console.log(`  modulated ${modulated.toFixed(1)} LUFS, clean ${clean.toFixed(1)}`)
  assert.ok(Math.abs(modulated - clean) < 3, `${modulated} and ${clean} LUFS`)
  await shootStudio('clean')
  for (const [width, height] of SIZES) {
    await setSize(width, height)
    const top = () => app.evaluate(() => document.querySelector('.studio-scroll').getBoundingClientRect().y)
    const before = await top()
    await app.click('Modulada')
    await sleep(100)
    assert.equal(await top(), before, `the choice moves the controls in ${width}x${height}`)
    await app.click('Voz limpa')
  }
  // From the choice, and from a control of the voice, which is where the Keeper is while it changes
  await pressKey()
  await waitForTone(880, 25, 'the modulated voice, by the key')
  assert.equal(await pressed(), 'Modulada')
  await app.evaluate(() => document.querySelector('[data-param="pitch_semitones"]').focus())
  await pressKey()
  await waitFor(async () => (await pressed()) === 'Voz limpa', 'the key on a control of the voice')
  await pressKey()
  await waitFor(async () => (await pressed()) === 'Modulada', 'the key to switch back')
  // In a field it is only a letter
  const name = () => app.evaluate(() => {
    const field = document.querySelector('.studio-scroll input[type="text"]')
    field.focus()
    field.setSelectionRange(field.value.length, field.value.length)
    return field.value
  })
  const before = await name()
  await pressKey()
  assert.equal(await name(), `${before}c`)
  assert.equal(await pressed(), 'Modulada')
  await app.press('Backspace', 'Backspace', 8)
  assert.equal(await name(), before)
  // Turned off in the settings, the letter does nothing and the screen does not show it
  const setMode = (mode) => app.evaluate(async (mode) => (await import('/src/state/shortcuts.store.ts')).useShortcutsStore.getState().setMode(mode), mode)
  const keyHint = () => app.evaluate(() => document.querySelector('.studio-compare-key')?.textContent ?? null)
  assert.equal(await keyHint(), 'C alterna')
  await setMode('off')
  assert.equal(await keyHint(), null)
  await app.evaluate(() => document.querySelector('.studio-compare [aria-pressed="true"]').focus())
  await pressKey()
  await sleep(300)
  assert.equal(await pressed(), 'Modulada')
  await setMode('on')
  assert.equal((await playing()).same, true, 'the recording began again')

  await slide('bubble_rate', 'ArrowRight', 39, 6)
  await slide('echo_delay_ms', 'ArrowRight', 39, 20)
  await waitFor(async () => (await savedVoices())[0].echo_delay_ms === 200, 'the echo to be saved')
  await shootStudio('editing')
  await app.click('Parar gravação')
  await waitFor(async () => (await heard()).peak < 0.001, 'the recording to stop')

  // The live microphone is what the ducking listens to
  await app.click('Falar ao vivo')
  await waitFor(async () => (await state()).mic === 'on', 'the microphone')
  await waitFor(async () => (await ducked()) < -0.3, 'the live voice to lower the music')
  await shootStudio('live')

  // From the live microphone to a recording ended by hand
  await app.click('Gravar 5 segundos')
  await waitFor(async () => (await state()).take === 'recording', 'the second recording')
  // The live one closes after its fade
  await waitFor(async () => (await state()).openTracks === 1, 'only the microphone of the recording to be open')
  await sleep(1000)
  await app.click('Terminar gravação')
  await waitFor(async () => (await state()).take === 'playing', 'it to repeat')
  assert.equal((await state()).openTracks, 0)

  // The quick controls: two at least, three at most
  await app.click('Graves: controle rápido na sessão')
  await app.click('Agudos: controle rápido na sessão')
  await waitFor(async () => (await savedVoices())[0].quick_knobs.join() === 'pitch_semitones,reverb_mix,eq_low_db', 'only three quick controls')
  assert.deepEqual(app.problems, [])
})

test('the buttons that the keyboard presses keep the focus when they go off', async () => {
  const focused = () => app.evaluate(() => {
    const { textContent, ariaDisabled } = document.activeElement
    return `${textContent.trim()}, ${ariaDisabled}`
  })
  const pressOn = async (name) => {
    await app.evaluate((name) => [...document.querySelectorAll('.feature-voice-studio button')].find((node) => node.textContent.trim().startsWith(name)).focus(), name)
    await app.press('Enter', 'Enter', 13)
  }
  // Undoing leaves nothing to undo
  await app.reload()
  await wire()
  await openLiber()
  await app.click('Coisa no poço', '.studio-voices')
  await slide('pitch_semitones', 'ArrowLeft', 37)
  await pressOn('Desfazer ajustes')
  await waitFor(async () => (await focused()) === 'Desfazer ajustes, true', 'the focus on the button, now off')
  await waitFor(async () => (await savedVoices())[0].pitch_semitones === 12, 'the pitch as it was')

  await pressOn('Gravar')
  await waitFor(async () => (await state()).take === 'recording', 'the recording')
  await sleep(1000)
  await pressOn('Terminar gravação')
  await waitFor(async () => (await state()).take === 'playing', 'it to repeat', 20_000)
  assert.equal(await focused(), 'Gravar 5 segundos, false')
  await pressOn('Falar ao vivo')
  await waitFor(async () => (await state()).mic === 'on', 'the microphone')
  assert.equal(await focused(), 'Microfone aberto, false')

  // Three quick controls are chosen: the others say why they cannot be
  const why = () => app.evaluate(() => [...document.querySelectorAll('.studio-control button[aria-disabled=true]')][0]?.title)
  assert.match(await why(), /controle rápido na sessão \(já há 3, o máximo\)$/)
  // As the next test finds the studio: the recording repeats, with the microphone closed
  await pressOn('Microfone aberto')
  await waitFor(async () => (await state()).mic === 'off', 'the microphone to close')
  await pressOn('Ouvir gravação')
  await waitFor(async () => (await state()).take === 'playing', 'the recording again')
  assert.deepEqual(app.problems, [])
})

test('voices are copied, and deleted only after a confirmation', async () => {
  await app.click('Duplicar')
  await waitFor(async () => (await savedVoices()).length === 2, 'the copy')
  const [original, copy] = await savedVoices()
  assert.equal(copy.name, 'Coisa no poço (cópia)')
  for (const param of ['pitch_semitones', 'bubble_rate', 'echo_delay_ms']) assert.equal(copy[param], original[param], param)
  await app.click('Shoggoth')
  await app.click('Duplicar')
  await waitFor(async () => (await savedVoices()).length === 3, 'the copy of a native voice')
  assert.equal((await savedVoices())[2].name, 'Shoggoth (cópia)')

  await app.click('Excluir')
  await app.waitForText('Excluir voz?')
  await shootStudio('delete')
  await app.click('Cancelar')
  assert.equal((await savedVoices()).length, 3)
  await app.click('Excluir')
  await app.click('Excluir voz')
  await waitFor(async () => (await savedVoices()).length === 2, 'the voice to be deleted')
  assert.deepEqual((await savedVoices()).map(({ name }) => name), ['Coisa no poço', 'Coisa no poço (cópia)'])
})

test('leaving the studio stops the recording and closes the microphone', async () => {
  await app.click('Parar gravação')
  await waitFor(async () => (await heard()).peak < 0.001, 'the recording to stop')
  await app.click('Ouvir gravação')
  await waitFor(async () => (await heard()).peak > 0.02, 'it to be heard again')
  await closeStudio()
  assert.deepEqual(await state(), { mic: 'off', take: 'none', preset: 'deep-one', openTracks: 0 })
  await waitFor(async () => (await heard()).peak < 0.001, 'silence after the studio closed')

  for (const [button, isReady] of [['Gravar 5 segundos', ({ take }) => take === 'recording'], ['Falar ao vivo', ({ mic }) => mic === 'on']]) {
    await openStudio()
    await app.click(button)
    await waitFor(async () => isReady(await state()), button)
    await closeStudio()
    await waitFor(async () => (await state()).openTracks === 0, `the microphone to close after ${button}`)
    const { mic, take } = await state()
    assert.deepEqual({ mic, take }, { mic: 'off', take: 'none' })
  }
  await waitFor(async () => (await heard()).peak < 0.001, 'silence after the microphone closed')
  assert.deepEqual(app.problems, [])
})

const openVoiceTab = async () => {
  await app.click('Investigações')
  const isInside = () => app.evaluate(() => document.querySelector('.feature-session') !== null)
  if (!(await isInside())) await app.click('Abrir Innsmouth')
  await app.click('Voz', '.session-tabs')
}
const knobs = () => app.evaluate(() => [...document.querySelectorAll('.voice-knob input')].map((input) => input.ariaLabel))

test('a new voice is in the session at once with its quick controls, and one in use can be deleted', async () => {
  await setSize(1280, 720)
  await openVoiceTab()
  await app.click('Coisa no poço (cópia)', '.voice-cast')
  assert.deepEqual(await knobs(), ['Tom', 'Reverberação', 'Graves'])
  assert.equal((await state()).preset, `custom-${(await savedVoices())[1].id}`)
  await app.click('Abrir o microfone')
  await waitForTone(880, 25, 'the voice in the session')
  await shot('prep-tab')

  await openLiber()
  await app.click('Coisa no poço (cópia)', '.studio-voices')
  await app.click('Excluir')
  await app.click('Excluir voz')
  await waitFor(async () => (await savedVoices()).length === 1, 'the voice in use to be deleted')
  assert.equal((await state()).preset, 'deep-one')
  await closeStudio()
  await openVoiceTab()
  assert.equal(await app.evaluate(() => document.querySelector('.voice-panel [aria-pressed="true"]:is(.voice-presets *, .voice-cast *)').textContent), 'Profundo')
  assert.deepEqual(app.problems, [])
})

test('many voices move nothing in Ao Vivo, and one deleted with the microphone open gives way to a native voice', async () => {
  const places = () => app.evaluate(() => [...document.querySelectorAll('.session-tension :is(button, select)')]
    .filter((node) => node.offsetWidth > 0)
    .map((node) => {
      const { x, y, width, height } = node.getBoundingClientRect()
      return [node.className, x, y, width, height].join(' ')
    }))
  await app.click('Coisa no poço', '.voice-cast')
  await app.click('Ao Vivo', '.session-modes')
  const few = {}
  for (const [width, height] of SIZES) {
    await setSize(width, height)
    few[width] = await places()
  }
  await app.evaluate(async () => {
    const { newVoice } = await import('/src/audio/voice-presets.ts')
    for (let i = 0; i < 40; i++) await window.api.createVoicePreset({ ...newVoice([]), name: `Sacerdote de Dagon com um nome muito comprido, ${i}` })
    await (await import('/src/state/voices.store.ts')).useVoicesStore.getState().load()
  })
  await waitFor(() => app.evaluate(() => document.querySelector('.voice-select').options.length === 46), 'every voice in the list')
  for (const [width, height] of SIZES) {
    await setSize(width, height)
    assert.deepEqual(await places(), few[width], `${width}x${height}`)
    const overflow = await app.evaluate(() => {
      const column = document.querySelector('.session-tension')
      return Math.max(column.scrollHeight - column.clientHeight, column.scrollWidth - column.clientWidth)
    })
    assert.ok(overflow <= 0, `${width}x${height}: the right column scrolls ${overflow}px`)
    await shot(`cockpit-${width}`)
  }

  await app.click('Abrir o microfone', '.voice-panel')
  await waitForTone(880, 25, 'the voice in Ao Vivo')
  await app.evaluate(async () => {
    const { useVoicesStore } = await import('/src/state/voices.store.ts')
    await useVoicesStore.getState().remove(useVoicesStore.getState().voices[0].id)
  })
  const { mic, preset } = await state()
  assert.deepEqual({ mic, preset }, { mic: 'on', preset: 'deep-one' })
  assert.equal(await app.evaluate(() => document.querySelector('.voice-select').value), 'deep-one')
  await waitForTone(440 * 2 ** (-8 / 12), 12, 'the native voice in its place')
  await app.click('Preparo', '.session-modes')
  for (const [width, height] of SIZES) {
    await setSize(width, height)
    await shot(`prep-many-${width}`)
  }
  assert.deepEqual(app.problems, [])
})

test('the voices are still there when the app is opened again', async () => {
  await app.evaluate(async () => {
    const [first] = await window.api.getVoicePresets()
    await window.api.updateVoicePreset(first.id, { name: 'Voz da noite passada' })
  })
  const before = await savedVoices()
  await app.close()
  app = await launchApp(join(dir, 'data'))
  assert.deepEqual(await savedVoices(), before)
  await app.reload()
  await openVoiceTab()
  // Before anyone chooses them, or the first words would come out at the level of another voice
  await waitFor(() => app.evaluate(async () => {
    const { levelOf } = await import('/src/audio/voice-loudness.ts')
    const { toVoice } = await import('/src/audio/voice-presets.ts')
    return (await window.api.getVoicePresets()).every((voice) => levelOf(toVoice(`custom-${voice.id}`, voice)) !== null)
  }), 'every voice to be measured', 30_000)
  await app.click('Voz da noite passada', '.voice-cast')
  await openLiber()
  await app.waitForText('Voz da noite passada')
  await shootStudio('many')
})
