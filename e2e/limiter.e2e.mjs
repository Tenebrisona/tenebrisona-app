import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { createDataDir, launchApp, removeDir, startVite, writeTone } from './driver.mjs'

let dir, vite, app
before(async () => {
  dir = createDataDir()
  vite = await startVite()
  for (const [name, frequency] of [['a', 440], ['b', 660], ['c', 220]]) {
    writeTone(join(dir, `${name}.wav`), { seconds: 4, frequency, amplitude: 0.95 })
  }
  app = await launchApp(join(dir, 'data'))
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

test('the limiter keeps low levels and holds back any peak', async () => {
  const render = (amplitude) => app.evaluate(async (amplitude) => {
    const { createLimiter } = await import('/src/audio/limiter.ts')
    const ctx = new OfflineAudioContext(1, 48_000, 48_000)
    const source = new OscillatorNode(ctx, { frequency: 440 })
    const gain = new GainNode(ctx, { gain: amplitude })
    const limiter = createLimiter(ctx)
    source.connect(gain).connect(limiter.input)
    limiter.output.connect(ctx.destination)
    source.start(0.1)
    const samples = (await ctx.startRendering()).getChannelData(0)
    const peak = (from) => samples.subarray(from).reduce((max, x) => Math.max(max, Math.abs(x)), 0)
    return { attack: peak(0), steady: peak(24_000) }
  }, amplitude)

  for (const level of [0.1, 0.5, 0.65]) {
    const { steady } = await render(level)
    assert.ok(Math.abs(steady / level - 1) < 0.02, `${level} became ${steady}`)
  }
  for (const level of [1, 1.92, 4, 20]) {
    const { attack, steady } = await render(level)
    assert.ok(attack <= 0.991, `attack of ${level} reached ${attack}`)
    assert.ok(steady <= 0.9, `${level} stays distorted at ${steady}`)
  }
})

test('two loud effects over an ambience do not clip', async () => {
  const peaks = await app.evaluate(async (dir) => {
    const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
    const { AssetPlayer } = await import('/src/audio/AssetPlayer.ts')
    const add = async (title, type) =>
      (await window.api.importAsset({ title, type, file_path: `${dir}/${title}.wav` })).asset
    const [a, b, c] = [await add('a', 'sfx'), await add('b', 'sfx'), await add('c', 'ambience')]
    const watch = (node) => {
      const analyser = new AnalyserNode(AudioEngine.ctx, { fftSize: 32_768 })
      node.connect(analyser)
      const samples = new Float32Array(analyser.fftSize)
      return () => {
        analyser.getFloatTimeDomainData(samples)
        return samples.reduce((max, x) => Math.max(max, Math.abs(x)), 0)
      }
    }
    const before = watch(AudioEngine.bus.masterOutput)
    const after = watch(AudioEngine.output)
    await AssetPlayer.startLoop(c)
    await new Promise((resolve) => setTimeout(resolve, 700))
    await AssetPlayer.preload([a, b])
    await Promise.all([AssetPlayer.fire(a), AssetPlayer.fire(b)])
    const peaks = { before: 0, after: 0 }
    for (let i = 0; i < 20; i++) {
      await new Promise((resolve) => setTimeout(resolve, 100))
      peaks.before = Math.max(peaks.before, before())
      peaks.after = Math.max(peaks.after, after())
    }
    AssetPlayer.stopAll()
    return peaks
  }, dir.replaceAll('\\', '/'))
  assert.ok(peaks.before > 1.7, `the sum should be over full scale, got ${peaks.before}`)
  assert.ok(peaks.after <= 0.991, `the output reached ${peaks.after}`)
  console.log(`  sum ${peaks.before.toFixed(2)}, output ${peaks.after.toFixed(2)}`)
})
