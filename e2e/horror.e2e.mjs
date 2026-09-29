/** What the session screen makes the speakers do. It measures; how it feels needs ears. */
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { createDataDir, launchApp, removeDir, startVite } from './driver.mjs'

let dir, vite, app
before(async () => {
  dir = createDataDir()
  vite = await startVite()
  app = await launchApp(join(dir, 'data'))
  await app.evaluate(async () => {
    const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
    const { SessionAudio } = await import('/src/audio/SessionAudio.ts')
    await AudioEngine.resume()
    const calm = {
      threshold: 'normal', isScarred: false, bouts: new Map(), silentBouts: new Set(), level: 1, isVacuum: false, isPushing: false, lastPush: null
    }
    const { ctx, bus, output } = AudioEngine
    const analyser = new AnalyserNode(ctx, { fftSize: 32768, smoothingTimeConstant: 0 })
    output.connect(analyser)
    const madness = new AnalyserNode(ctx, { fftSize: 32768 })
    bus.madnessBus.connect(madness)
    // One meter for each layer, after its volume
    const { layers } = (await import('/src/audio/MythosScheduler.ts')).MythosScheduler
    const layerMeters = Object.entries(layers).map(([id, layer]) => {
      const meter = new AnalyserNode(ctx, { fftSize: 32768 })
      layer.gain.connect(meter)
      return [id, meter]
    })
    const samples = new Float32Array(analyser.fftSize)
    const music = new OscillatorNode(ctx, { frequency: 440 })
    const musicGain = new GainNode(ctx, { gain: 0 })
    music.connect(musicGain).connect(bus.ambientBus)
    music.start()
    window.lab = {
      set: (change) => {
        const { bouts, ...rest } = change
        window.lab.state = { ...window.lab.state, ...rest, ...(bouts && { bouts: new Map(bouts) }) }
        SessionAudio.apply(window.lab.state)
      },
      enter: () => SessionAudio.enter((window.lab.state = { ...calm })),
      leave: () => SessionAudio.leave(),
      /** Waits by the clock of the sound, which falls behind on a busy computer. */
      wait: async (seconds) => {
        const end = ctx.currentTime + seconds
        const deadline = performance.now() + seconds * 10_000 + 10_000
        while (ctx.currentTime < end) {
          if (performance.now() > deadline) throw new Error(`The sound stopped (${ctx.state}) at ${ctx.currentTime}`)
          await new Promise((resolve) => setTimeout(resolve, 20))
        }
      },
      music: (gain) => (musicGain.gain.value = gain),
      /** Loudest sample and mean power of the last 0.7 s, and the loudest of the bouts alone. */
      level: () => {
        madness.getFloatTimeDomainData(samples)
        const bout = samples.reduce((max, x) => Math.max(max, Math.abs(x)), 0)
        analyser.getFloatTimeDomainData(samples)
        return {
          bout,
          peak: samples.reduce((max, x) => Math.max(max, Math.abs(x)), 0),
          rms: Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length)
        }
      },
      /** The loudest sample of the last 0.7 s in each layer of the Mythos Meter. */
      layers: () => Object.fromEntries(layerMeters.map(([id, meter]) => {
        meter.getFloatTimeDomainData(samples)
        return [id, samples.reduce((max, x) => Math.max(max, Math.abs(x)), 0)]
      }))
    }
  })
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

const lab = (method, ...args) => app.evaluate((method, args) => window.lab[method](...args), method, args)
const sleep = (ms) => lab('wait', ms / 1000)
/** The loudest moment over some seconds. */
async function listen(seconds) {
  const result = { peak: 0, rms: 0, bout: 0 }
  for (let i = 0; i < seconds * 2; i++) {
    await sleep(500)
    const { peak, rms, bout } = await lab('level')
    result.bout = Math.max(result.bout, bout)
    result.peak = Math.max(result.peak, peak)
    result.rms = Math.max(result.rms, rms)
  }
  return result
}
/** The same for each layer, as pairs of name and peak. */
async function listenToLayers(seconds) {
  const peaks = {}
  for (let i = 0; i < seconds * 2; i++) {
    await sleep(500)
    for (const [id, peak] of Object.entries(await lab('layers'))) peaks[id] = Math.max(peaks[id] ?? 0, peak)
  }
  return Object.entries(peaks)
}
async function assertSilent(seconds, limit = 0.001) {
  await sleep(seconds * 1000)
  const { peak } = await listen(1)
  assert.ok(peak < limit, `still sounding at ${peak}`)
}

/**
 * Renders what the slots play together, out of the speakers, at their default volumes. In dB:
 * the peak, the RMS of the loudest 0.4 s, the same in the first second, and the first second over 800 Hz.
 * `file` puts a file normalized to 0 dBFS in each slot: 'tone' never rests, 'hits' die out.
 * `elapsed` is how long ago the sounds began, for the tension that rises.
 */
const mix = (ids, { file = null, seconds = 24, from = 0, elapsed = 0 } = {}) => app.evaluate(async (ids, file, seconds, from, elapsed) => {
  const { NATIVE_SYNTHS } = await import('/src/audio/native-synths.ts')
  const { NativeSounds } = await import('/src/audio/NativeSounds.ts')
  const { defaultNativeSound, NATIVE_SOUND_RULES } = await import('/src/shared/native-sounds.ts')
  const { playClip } = await import('/src/audio/sounds/index.ts')
  const { DEFAULT_ASSET_SOUND } = await import('/src/shared/asset-sound.ts')
  const RATE = 48_000
  const ctx = new OfflineAudioContext(2, seconds * RATE, RATE)
  const sides = new ChannelMergerNode(ctx, { numberOfInputs: 2 })
  const sum = new GainNode(ctx, { channelCount: 1, channelCountMode: 'explicit' })
  sum.connect(sides, 0, 0)
  sum.connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 800 })).connect(sides, 0, 1)
  sides.connect(ctx.destination)
  const defaults = ids.map((id) => defaultNativeSound(id))
  ids.forEach((id, i) => {
    const { volume, dsp_params } = defaults[i]
    const { start_volume = 1, rise_seconds = 1 } = dsp_params
    const level = new GainNode(ctx)
    level.connect(sum)
    let gain = volume
    if (file) {
      const clip = new AudioBuffer({ length: 7 * RATE, sampleRate: RATE })
      clip.getChannelData(0).forEach((_, n, samples) => {
        const time = n / RATE
        samples[n] = file === 'tone' ? Math.sin(2 * Math.PI * 110 * time) : Math.cos(2 * Math.PI * 110 * time) * Math.exp(-(time % 0.7) * 12)
      })
      // As if it had been read from the library
      const asset = { ...DEFAULT_ASSET_SOUND, id: 9000 + i, file_path: `${file}.wav`, volume: 1, start_ms: 0, end_ms: null, missing_flag: 0 }
      const { isLoop } = NATIVE_SOUND_RULES[id]
      NativeSounds.clips[isLoop ? 'loop' : 'once'].set(asset.id, asset, clip)
      NativeSounds.configure([{ ...defaults[i], mode: 'custom', custom_asset_id: asset.id, enabled: false }], [asset])
      gain *= NativeSounds.clipOf(id).gain
      playClip(ctx, level, { clip, loop: isLoop })
    } else {
      NATIVE_SYNTHS[id](ctx, level, { param: (name) => dsp_params[name], seconds: 10, elapsed, onEnded() {} })
    }
    const volumeAt = (time) => gain * (start_volume + (1 - start_volume) * Math.min(1, (elapsed + time) / rise_seconds))
    level.gain.setValueAtTime(volumeAt(0), 0)
    level.gain.linearRampToValueAtTime(volumeAt(seconds), Math.max(0.01, Math.min(seconds, rise_seconds - elapsed)))
  })
  const buffer = await ctx.startRendering()
  NativeSounds.configure(defaults, [])
  const [all, high] = [buffer.getChannelData(0), buffer.getChannelData(1)]
  const db = (level) => Math.round(200 * Math.log10(level + 1e-9)) / 10
  const loudest = (samples, start, end) => {
    let power = 0
    for (let i = start * RATE; i + 0.4 * RATE <= end * RATE; i += 0.1 * RATE) {
      power = Math.max(power, samples.subarray(i, i + 0.4 * RATE).reduce((sum, x) => sum + x * x, 0) / (0.4 * RATE))
    }
    return db(Math.sqrt(power))
  }
  return {
    peak: db(all.reduce((max, x) => Math.max(max, Math.abs(x)), 0)),
    loud: loudest(all, from, seconds), first: loudest(all, 0, 1), firstHigh: loudest(high, 0, 1)
  }
}, ids, file, seconds, from, elapsed)
const show = (name, level) => console.log(`  ${name}: ${Object.entries(level).map(([key, db]) => `${key} ${db}`).join(', ')} dB`)
/** Where the limiter starts to work. */
const LIMITER_DB = -3

test('a pushed roll is full from the first second, and its endings are level with the top of the tension', async () => {
  for (const file of [null, 'tone', 'hits']) {
    const name = file ? `file, ${file}` : 'synthesizer'
    const start = await mix(['push.tension_loop'], { file, seconds: 3 })
    const top = await mix(['push.tension_loop'], { file, seconds: 10, elapsed: 13 })
    show(`${name}, tension at the start`, start)
    show(`${name}, tension at the top`, top)
    assert.ok(top.loud - start.first < 4.5, `${name}: the first second is ${top.loud - start.first} dB under the top`)
    if (!file) assert.ok(start.firstHigh > -40, `the panting is at ${start.firstHigh} dB in the first second`)
    for (const id of ['push.success_chord', 'push.fail_impact']) {
      const ending = await mix([id], { file, seconds: 7 })
      show(`${name}, ${id}`, ending)
      assert.ok(Math.abs(ending.loud - top.loud) < 2.5, `${name}: ${id} at ${ending.loud} dB, the tension at ${top.loud} dB`)
      assert.ok(ending.peak < LIMITER_DB, `${name}: ${id} peaks at ${ending.peak} dB`)
    }
    assert.ok(top.peak < LIMITER_DB, `${name}: the tension peaks at ${top.peak} dB`)
  }
})

test('the levels of the Mythos go up by steps, with room before the limiter', async () => {
  const [bed, drone, ambience, heartbeat] = ['level1_bed', 'level2_drone', 'level3_ambience', 'level3_heartbeat'].map((id) => `mythos.${id}`)
  for (const file of [null, 'tone', 'hits']) {
    const name = file ? `file, ${file}` : 'synthesizer'
    const levels = []
    for (const ids of [[bed], [drone], [ambience, heartbeat]]) levels.push(await mix(ids, { file, from: 2 }))
    levels.forEach((level, i) => show(`${name}, level ${i + 1}`, level))
    assert.ok(levels[1].loud - levels[0].loud > 3, `${name}: level 2 is not over level 1`)
    assert.ok(levels[2].loud - levels[1].loud > 1.5, `${name}: level 3 is not over level 2`)
    assert.ok(levels[2].peak < LIMITER_DB, `${name}: level 3 peaks at ${levels[2].peak} dB`)
  }
})

test('each level adds its layer, and the vacuum leaves only a hum', async () => {
  await lab('enter')
  await assertSilent(1)
  await lab('set', { level: 2 })
  await sleep(2500)
  const drone = await listen(2)
  await lab('set', { level: 3 })
  await sleep(2000)
  const encounter = await listen(4)
  assert.ok(drone.peak > 0.05, `drone: ${drone.peak}`)
  assert.ok(encounter.peak > 0.05, `encounter: ${encounter.peak}`)
  const layers = await listenToLayers(4)
  // The drone gave its place to the ambience, and the bed belongs to level 1
  for (const [id, peak] of layers) assert.ok(LAYERS[3].includes(id) ? peak > 0.05 : peak === 0, JSON.stringify(layers))

  await lab('set', { isVacuum: true })
  await sleep(1500)
  const hum = await listen(1)
  assert.ok(hum.peak > 0.001 && hum.peak < 0.03, `hum: ${hum.peak}`)
  await lab('set', { isVacuum: false })
  await sleep(2500)
  const restored = await listen(4)
  assert.ok(restored.peak > 0.05, `restored: ${restored.peak}`)
})

/** Which layers belong to each level. The others must give exact silence. */
const LAYERS = { 1: [], 2: ['drone'], 3: ['ambience', 'heartbeat'], vacuum: [] }
const go = (step) => lab('set', step === 'vacuum' ? { isVacuum: true } : { level: step, isVacuum: false })

test('no sound of a level is left after it, in any order and however fast', async () => {
  const expectLevel = async (step, path) => {
    // The echo takes 3 s, and the meters hear the last 0.7 s
    await sleep(4000)
    const layers = await listenToLayers(4)
    const { peak } = await lab('level')
    console.log(`  ${path}: ${layers.map(([id, level]) => `${id} ${level.toFixed(4)}`).join(', ')}, output ${peak.toFixed(4)}`)
    for (const [id, level] of layers) {
      if (LAYERS[step].includes(id)) assert.ok(level > 0.05, `${path}: ${id} is missing (${level})`)
      else assert.equal(level, 0, `${path}: ${id} is still there`)
    }
    if (step === 1) assert.equal(peak, 0, path)
    if (step === 'vacuum') assert.ok(peak > 0.001 && peak < 0.03, `${path}: hum at ${peak}`)
  }
  for (const step of [1, 2, 3, 2, 1, 3, 'vacuum', 1, 2, 1]) {
    await go(step)
    await expectLevel(step, `then ${step}`)
  }
  for (const path of [[3, 2, 3, 2], [3, 1, 3, 1], [3, 'vacuum', 3, 1], [1, 3, 'vacuum', 2], [2, 1, 2, 3]]) {
    for (const step of path) {
      await go(step)
      await sleep(80)
    }
    await expectLevel(path.at(-1), `fast ${path.join(' > ')}`)
  }
})

test('leaving is quick', async () => {
  await lab('leave')
  await assertSilent(2)
})

test('every bout has a sound, and gives the music back when it ends', async () => {
  await lab('music', 0.2)
  await lab('enter')
  await sleep(1500)
  const music = await listen(1)
  const { BOUT_KINDS } = await app.evaluate(async () => ({ ...(await import('/src/shared/types/sanity.types.ts')) }))
  for (const kind of BOUT_KINDS) {
    await lab('set', { bouts: [[1, { kind, rounds: 1 }]] })
    // The meter looks 0.7 s back, to before the bout
    await sleep(1000)
    const during = await listen(3)
    assert.ok(during.peak > 0.005 && during.peak <= 1, `${kind}: ${during.peak}`)
    // Not by the total: a bout lowers the music, and its own sound can bring it back to the same loudness
    assert.ok(during.bout > 0.005, `${kind} is not heard: ${during.bout}`)
    await lab('set', { bouts: [] })
    await sleep(4000)
    const back = await listen(1)
    assert.equal(back.bout, 0, `${kind} is still there`)
    assert.ok(Math.abs(back.rms - music.rms) < music.rms * 0.1, `${kind}: ${back.rms} after, ${music.rms} before`)
  }
})

test('a bout lasts until the Keeper ends it, but its blow does not', async () => {
  await lab('music', 0.2)
  const music = await listen(1)
  await lab('set', { bouts: [[1, { kind: 'amnesia', rounds: 1 }]] })
  assert.ok((await listen(3)).bout > 0.005)
  // The blow takes 8 s, the next sting comes from 12 s on, and the meter looks 0.7 s back
  await sleep(6000)
  const between = await listen(1)
  assert.equal(between.bout, 0)
  assert.ok(between.rms < music.rms * 0.3, `the music is not held down: ${between.rms} of ${music.rms}`)
  await lab('set', { bouts: [] })
  await lab('music', 0)
  await assertSilent(4)
})

test('a pushed roll lowers the music, and each result ends its own way', async () => {
  await lab('music', 0.2)
  await sleep(500)
  const music = await listen(1)
  await lab('set', { isPushing: true })
  await sleep(1000)
  assert.ok((await listen(2)).peak > 0.05)
  await lab('set', { isPushing: false, lastPush: 'success' })
  await sleep(6000)
  await lab('set', { isPushing: true, lastPush: null })
  await sleep(1500)
  await lab('set', { isPushing: false, lastPush: 'fail' })
  const strike = await listen(4)
  assert.ok(strike.peak > 0.25, `strike: ${strike.peak}`)
  await sleep(14000)
  const back = await listen(1)
  assert.ok(Math.abs(back.rms - music.rms) < music.rms * 0.1, `${back.rms} after, ${music.rms} before`)
})

test('each threshold is heard, the scar is at 1%, and leaving cleans everything', async () => {
  await lab('music', 0)
  await lab('leave')
  await lab('enter')
  await sleep(6000)
  await lab('set', { isScarred: true })
  const scar = await listen(5)
  assert.ok(scar.peak > 0.0003 && scar.peak < 0.012, `scar: ${scar.peak}`)
  await lab('set', { threshold: 'abyss' })
  const whispers = await listen(6)
  assert.ok(whispers.peak > 0.05, `whispers: ${whispers.peak}`)
  await lab('leave')
  await assertSilent(4)
  assert.deepEqual(app.problems, [])
})
