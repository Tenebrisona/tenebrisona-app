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
/** The same for each layer, as pairs of name and peak. The industrial hits come every 2.9 s. */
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
  // The bed belongs to level 1, and is off until the Keeper wants it
  for (const [id, peak] of layers) assert.ok(id === 'bed' ? peak === 0 : peak > 0.05, JSON.stringify(layers))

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
const LAYERS = { 1: [], 2: ['drone'], 3: ['drone', 'heartbeat', 'industrial'], vacuum: [] }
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
