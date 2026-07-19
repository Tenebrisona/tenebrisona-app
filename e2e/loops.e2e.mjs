/** Listens to the joints of the loops, sample by sample, and weighs what each start leaves in memory. */
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { closeSync, openSync, renameSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { LOUD, QUIET, writeVbrMp3 } from './audio-files.mjs'
import { createDataDir, launchApp, removeDir, startVite, waitFor } from './driver.mjs'

const RATE = 48_000
const FREQUENCY = 440
const LONG = 620 // over the limit of what is decoded
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0

let dir, vite, app
before(async () => {
  dir = createDataDir()
  vite = await startVite()
  app = await launchApp(join(dir, 'data'))
  await app.evaluate(async (dir) => {
    const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
    const { startSource } = await import('/src/audio/AssetSource.ts')
    await AudioEngine.resume()
    const { ctx } = AudioEngine
    const recorder = `registerProcessor('test-recorder', class extends AudioWorkletProcessor {
      constructor({ processorOptions: { length, skip } }) { super(); this.samples = new Float32Array(length); this.at = 0; this.skip = skip }
      process([[input]]) {
        if (this.skip > 0) return (this.skip -= 128, true)
        if (this.at >= this.samples.length) return false
        if (input) this.samples.set(input.subarray(0, this.samples.length - this.at), this.at)
        this.at += 128
        if (this.at >= this.samples.length) this.port.postMessage(this.samples)
        return true
      }
    })`
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([recorder], { type: 'text/javascript' })))
    window.importTest = async (name, cut = {}, type = 'ambience') => {
      const { asset } = await window.api.importAsset({ title: `${name} ${Math.random()}`, type, file_path: `${dir}/${name}` })
      return { ...asset, ...cut }
    }
    window.listen = async (name, { cut, from, seconds, skip = 0 }) => {
      const asset = await window.importTest(name, cut)
      const abort = new AbortController()
      const node = new AudioWorkletNode(ctx, 'test-recorder', { processorOptions: { length: seconds * ctx.sampleRate, skip: skip * ctx.sampleRate } })
      const recorded = new Promise((resolve) => { node.port.onmessage = ({ data }) => resolve(data) })
      node.connect(ctx.destination)
      const askedAt = performance.now()
      await startSource(asset, node, { signal: abort.signal, from, onError: () => console.error('source failed') })
      const startedIn = performance.now() - askedAt
      const samples = await recorded
      abort.abort()
      node.disconnect()
      return { samples, startedIn }
    }
    /** The same for the editor, whose sound goes to the ambient bus. */
    window.listenPreview = async (name, { cut, from, seconds }) => {
      const { AssetPreview } = await import('/src/audio/AssetPreview.ts')
      const asset = await window.importTest(name, cut)
      await AssetPreview.open(asset, () => {})
      const node = new AudioWorkletNode(ctx, 'test-recorder', { processorOptions: { length: seconds * ctx.sampleRate, skip: 0 } })
      const recorded = new Promise((resolve) => { node.port.onmessage = ({ data }) => resolve(data) })
      AudioEngine.bus.ambientBus.connect(node)
      node.connect(ctx.destination)
      await AssetPreview.play(asset, from)
      const samples = await recorded
      AudioEngine.bus.ambientBus.disconnect(node)
      node.disconnect()
      AssetPreview.close()
      return { samples }
    }
    /** The largest step that a sine cannot make, and the deepest hole of 5 ms, after the first 0.1 s of sound. */
    window.measure = (all, frequency) => {
      const offset = all.findIndex((sample) => sample !== 0) + 0.1 * ctx.sampleRate
      const samples = all.subarray(offset)
      const turn = 2 * Math.cos((2 * Math.PI * (frequency ?? 0)) / ctx.sampleRate)
      const window = 0.005 * ctx.sampleRate
      const levels = []
      let [step, stepAt, peak] = [0, 0, 0]
      for (let i = 2; i < samples.length; i++) {
        const jump = frequency
          ? Math.abs(samples[i] - turn * samples[i - 1] + samples[i - 2])
          : Math.abs(samples[i] - samples[i - 1])
        if (jump > step) [step, stepAt] = [jump, i]
        peak = Math.max(peak, Math.abs(samples[i]))
      }
      for (let i = 0; i + window <= samples.length; i += 24) {
        let power = 0
        for (let k = i; k < i + window; k++) power += samples[k] ** 2
        levels.push(Math.sqrt(power / window))
      }
      const typical = [...levels].sort((a, b) => a - b)[levels.length >> 1]
      const low = levels.reduce((min, level) => Math.min(min, level), Infinity)
      return { step: step / peak, stepAt: (offset + stepAt) / ctx.sampleRate, dip: 20 * Math.log10(Math.max(low / typical, 1e-6)), dipAt: (offset + levels.indexOf(low) * 24) / ctx.sampleRate }
    }
  }, dir.replaceAll('\\', '/'))
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

/** A 16-bit mono WAV, written in parts because the long ones do not fit well in one piece. */
function writeWav(path, seconds, sampleAt) {
  const frames = Math.round(seconds * RATE)
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + frames * 2, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(RATE, 24)
  header.writeUInt32LE(RATE * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(frames * 2, 40)
  const file = openSync(path, 'w')
  writeSync(file, header)
  for (let from = 0; from < frames; from += RATE * 10) {
    const part = Int16Array.from({ length: Math.min(RATE * 10, frames - from) }, (_, i) => sampleAt(from + i) * 32_767)
    writeSync(file, Buffer.from(part.buffer))
  }
  closeSync(file)
}
const sine = (i) => 0.5 * Math.sin((2 * Math.PI * FREQUENCY * i) / RATE)
const createNoise = () => {
  let seed = 7
  return () => {
    seed = (seed * 48_271) % 2_147_483_647
    return (seed / 2_147_483_647 - 0.5) * 0.8
  }
}
/** Each format of a signal that has no joint of its own when it goes around. */
function writeFormats(name, seconds, sampleAt) {
  writeWav(join(dir, `${name}.wav`), seconds, sampleAt)
  if (!hasFfmpeg) return [`${name}.wav`]
  const encode = (extension, ...codec) => {
    execFileSync('ffmpeg', ['-v', 'error', '-i', join(dir, `${name}.wav`), ...codec, join(dir, `${name}.${extension}`)])
    return `${name}.${extension}`
  }
  return [`${name}.wav`, encode('mp3', '-b:a', '192k'), encode('ogg', '-c:a', 'libvorbis', '-q:a', '6')]
}

for (const [length, seconds] of [['short', 4], ['long', LONG]]) {
  for (const signal of ['sine', 'noise']) {
    test(`a ${length} loop of ${signal} has no joint`, async (t) => {
      const files = writeFormats(`${signal}-${length}`, seconds, signal === 'sine' ? sine : createNoise())
      const isLong = length === 'long'
      // The long cut lasts a whole number of periods
      const cases = files.flatMap((name) => [
        { name, listen: isLong ? { from: seconds - 3, seconds: 7 } : { seconds: 14 } },
        ...(isLong
          ? [{ name, listen: { cut: { start_ms: 1000, end_ms: 606_000 }, from: 603, seconds: 7 } },
            { name, listen: { cut: { start_ms: 300_000, end_ms: 301_000 }, seconds: 4 } }]
          : [{ name, listen: { cut: { start_ms: 1000, end_ms: 3000 }, seconds: 7 } }])
      ])
      const bad = []
      for (const { name, listen } of cases) {
        const { step, stepAt, dip, dipAt, startedIn } = await app.evaluate(async (name, listen, frequency) => {
          const { samples, startedIn } = await window.listen(name, listen)
          return { ...window.measure(samples, frequency), startedIn }
        }, name, listen, signal === 'sine' ? FREQUENCY : null)
        const cut = listen.cut ? ` cut ${listen.cut.start_ms}-${listen.cut.end_ms}` : ''
        const line = `${name}${cut}: step ${step.toFixed(4)} at ${stepAt.toFixed(2)} s, dip ${dip.toFixed(1)} dB at ${dipAt.toFixed(2)} s, started in ${startedIn.toFixed(0)} ms`
        t.diagnostic(line)
        // The limit of a sine is under the step of its own wave; two samples of noise may be anywhere
        if (dip < -3 || (signal === 'sine' && step > 0.05)) bad.push(line)
      }
      assert.deepEqual(bad, [])
    })
  }
}

test('the editor plays a long loop without a joint, as the session does', async (t) => {
  const bad = []
  for (const [signal, sampleAt] of [['sine', sine], ['noise', createNoise()]]) {
    const files = writeFormats(`${signal}-editor`, LONG, sampleAt)
    if (hasFfmpeg) {
      execFileSync('ffmpeg', ['-v', 'error', '-i', join(dir, files[0]), '-c:a', 'libopus', '-b:a', '160k', join(dir, `${signal}-editor.opus`)])
      files.push(`${signal}-editor.opus`)
    }
    for (const name of files) {
      for (const listen of [
        { from: LONG - 2, seconds: 4 },
        { cut: { start_ms: 1000, end_ms: 606_000 }, from: 604, seconds: 4 },
        // Short enough to go around many times
        { cut: { start_ms: 300_000, end_ms: 300_500 }, seconds: 4 }
      ]) {
        const { step, stepAt, dip, dipAt } = await app.evaluate(async (name, listen, frequency) =>
          window.measure((await window.listenPreview(name, listen)).samples, frequency), name, listen, signal === 'sine' ? FREQUENCY : null)
        const line = `${name}${listen.cut ? ` cut ${listen.cut.start_ms}-${listen.cut.end_ms}` : ''}: step ${step.toFixed(4)} at ${stepAt.toFixed(2)} s, dip ${dip.toFixed(1)} dB at ${dipAt.toFixed(2)} s`
        t.diagnostic(line)
        if (dip < -3 || (signal === 'sine' && step > 0.05)) bad.push(line)
      }
    }
  }
  assert.deepEqual(bad, [])
})

/** Loud or quiet by chance in each tenth of a second, so that a few seconds tell where in the file they are. */
const CODE_SECONDS = (4 * 1152) / 44_100
const isLoudAt = (() => {
  const noise = createNoise()
  const code = Array.from({ length: Math.ceil((LONG + 60) / CODE_SECONDS) }, () => noise() > 0)
  return (seconds) => code[Math.floor(seconds / CODE_SECONDS + 1e-6)]
})()

/** Where in the file the first sample heard is, from the loudness of each 5 ms. */
function findPlace(levels) {
  const typical = levels.reduce((sum, level) => sum + level, 0) / levels.length
  const heard = levels.map((level) => (level > typical / 2 ? 1 : -1))
  let [best, place] = [-Infinity, 0]
  for (let at = 0; at < LONG; at += 0.005) {
    let score = 0
    for (let i = 0; i < heard.length; i++) score += isLoudAt(at + i * 0.005) ? heard[i] : -heard[i]
    if (score > best) [best, place] = [score, at]
  }
  return place
}

test('the session starts the cut of a long MP3 where the editor does', async (t) => {
  // The first bitrates make it look much longer than it is, so it is not decoded whole
  writeVbrMp3(join(dir, 'vbr-no-header.mp3'), {
    seconds: LONG, gainAt: (at) => (isLoudAt(at) ? LOUD : QUIET), bitrateAt: (i) => (i < 100 ? 32 : i % 3 ? 128 : 192)
  })
  const files = ['vbr-no-header.mp3']
  if (hasFfmpeg) {
    const noise = createNoise()
    // Noise and a tone by turns, for the bitrate to change
    writeWav(join(dir, 'code.wav'), LONG, (i) => (i % (120 * RATE) < 60 * RATE ? noise() : sine(i)) * (isLoudAt(i / RATE) ? 1 : 0.01))
    for (const [name, ...codec] of [['vbr', '-q:a', '4'], ['cbr', '-b:a', '128k']]) {
      execFileSync('ffmpeg', ['-v', 'error', '-i', join(dir, 'code.wav'), ...codec, join(dir, `${name}.mp3`)])
      files.push(`${name}.mp3`)
    }
  }
  const bad = []
  for (const name of files) {
    for (const start of [100.25, 431.5]) {
      const [session, editor] = (await app.evaluate(async (name, listen) => {
        const { AudioEngine: { ctx } } = await import('/src/audio/AudioEngine.ts')
        const levels = ({ samples }) => {
          const heard = samples.subarray(samples.findIndex((sample) => sample !== 0))
          const window = 0.005 * ctx.sampleRate
          return Array.from({ length: Math.floor(heard.length / window) }, (_, i) =>
            Math.sqrt(heard.subarray(i * window, (i + 1) * window).reduce((sum, sample) => sum + sample ** 2, 0)))
        }
        return [levels(await window.listen(name, listen)), levels(await window.listenPreview(name, listen))]
      }, name, { cut: { start_ms: start * 1000, end_ms: start * 1000 + 20_000 }, seconds: 5 })).map(findPlace)
      const line = `${name} cut at ${start} s: the session starts at ${session.toFixed(3)} s, the editor at ${editor.toFixed(3)} s`
      t.diagnostic(line)
      if (Math.abs(session - editor) > 0.1 || Math.abs(session - start) > 0.1) bad.push(line)
    }
  }
  assert.deepEqual(bad, [])
})

// The tests above start near the end; this one waits for it. It takes 11 minutes: run it with LOOPS_FULL=1.
test('a long loop has no joint after a whole pass', { skip: !process.env.LOOPS_FULL }, async (t) => {
  const cases = [['sine', FREQUENCY], ['noise', null]].flatMap(([signal, frequency]) =>
    writeFormats(`${signal}-full`, LONG, frequency ? sine : createNoise()).flatMap((name) => [
      { name, frequency, listen: { skip: LONG - 2, seconds: 5 } },
      { name, frequency, listen: { cut: { start_ms: 1000, end_ms: 606_000 }, skip: 603, seconds: 5 } }
    ]))
  const results = await app.evaluate((cases) => Promise.all(cases.map(async ({ name, frequency, listen }) => {
    const { samples } = await window.listen(name, listen)
    return { name, listen, frequency, ...window.measure(samples, frequency) }
  })), cases)
  const bad = []
  for (const { name, listen, frequency, step, dip, stepAt, dipAt } of results) {
    const line = `${name}${listen.cut ? ' cut' : ''}: step ${step.toFixed(4)} at ${stepAt.toFixed(2)} s, dip ${dip.toFixed(1)} dB at ${dipAt.toFixed(2)} s`
    t.diagnostic(line)
    if (dip < -3 || (frequency && step > 0.05)) bad.push(line)
  }
  assert.deepEqual(bad, [])
})

test('a loop of drums keeps the beat and the attack', async () => {
  const BEAT = RATE / 2
  const noise = createNoise()
  writeWav(join(dir, 'drums.wav'), 4, (i) => (i % BEAT === 0 ? 0.9 : noise() * 2 * Math.exp(-(i % BEAT) / 1500)))
  for (const listen of [{ seconds: 42 }, { cut: { start_ms: 1000, end_ms: 3000 }, seconds: 8 }]) {
    const hits = await app.evaluate(async (listen) => {
      const { samples } = await window.listen('drums.wav', listen)
      const hits = []
      for (let i = 1; i < samples.length; i++) {
        if (Math.abs(samples[i]) < 0.85) continue
        hits.push([i, samples[i]])
        i += 1000
      }
      return hits
    }, listen)
    assert.ok(hits.length >= 14, `${hits.length} hits`)
    for (const [i, [at, level]] of hits.entries()) {
      if (i > 0) assert.equal(at - hits[i - 1][0], BEAT, `beat ${i}`)
      assert.ok(Math.abs(level - 0.9) < 0.001, `the attack of beat ${i} is ${level}`)
    }
  }
})

test('the position goes to the end of each pass', async () => {
  writeWav(join(dir, 'position.wav'), 4, sine)
  const positions = await app.evaluate(async () => {
    const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
    const { startSource } = await import('/src/audio/AssetSource.ts')
    const asset = await window.importTest('position.wav')
    const abort = new AbortController()
    const output = new GainNode(AudioEngine.ctx)
    output.connect(AudioEngine.ctx.destination)
    const read = await startSource(asset, output, { signal: abort.signal, onError: () => {} })
    const positions = []
    for (const until = AudioEngine.currentTime + 13; AudioEngine.currentTime < until;) {
      positions.push(read())
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    abort.abort()
    output.disconnect()
    return positions
  })
  const turns = positions.slice(1).map((now, i) => [positions[i], now]).filter(([last, now]) => now < last - 1)
  assert.equal(turns.length, 3)
  for (const [last, now] of turns) assert.ok(last > 3.6 && now < 0.4, `${last} to ${now}`)
})

test('300 starts of a loop leave nothing in memory', async (t) => {
  writeWav(join(dir, 'rain.wav'), 4, createNoise())
  const cycle = (count) => app.evaluate(async (count) => {
    const { AssetPlayer } = await import('/src/audio/AssetPlayer.ts')
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    window.rain ??= await window.importTest('rain.wav')
    if (!window.created) {
      window.created = { count: 0 }
      const original = AudioContext.prototype.createMediaElementSource
      AudioContext.prototype.createMediaElementSource = function (element) {
        window.created.count++
        return original.call(this, element)
      }
    }
    for (let i = 0; i < count; i++) {
      await AssetPlayer.startLoop(window.rain)
      await wait(60)
      AssetPlayer.stopLoop(window.rain.id)
      await wait(60)
    }
    await wait(1500)
    return window.created.count
  }, count)
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      await app.send('HeapProfiler.collectGarbage')
      await sleep(300)
    }
    return process.platform === 'win32' ? rendererMegabytes() : null
  }

  let created = await cycle(60) // fills the caches of Chromium
  const memory = [await settle()]
  for (let i = 0; i < 2; i++) {
    const now = await cycle(300)
    memory.push(await settle())
    t.diagnostic(`300 starts: ${now - created} new media nodes, ${memory.at(-1) === null ? 'memory not measured' : `${(memory.at(-1) - memory.at(-2)).toFixed(1)} MB`}`)
    // Chromium never frees one, so the starts must share them. A busy computer may need one more slot.
    assert.ok(now - created <= 4, `${now - created} new media nodes`)
    created = now
  }
  // The second round, because the first still has some warming up
  if (memory[0] !== null) assert.ok(memory[2] - memory[1] < 5, `${memory.map((mb) => mb.toFixed(1))} MB`)
})

test('a loop whose file goes away plays to its end, and Ao Vivo says why it stopped', async () => {
  writeWav(join(dir, 'moved.wav'), 14, sine)
  await app.evaluate(async (dir) => {
    await window.api.importAsset({ title: 'Goteira', type: 'ambience', file_path: `${dir}/moved.wav` })
    await window.api.createInvestigation({ title: 'Casa', type: 'oneshot', notes: '' })
  }, dir.replaceAll('\\', '/'))
  await app.reload()
  await app.click('Investigações')
  await app.click('Abrir Casa')
  await app.click('Ao Vivo', '.session-modes')
  const state = () => app.evaluate(() => ({
    isOn: [...document.querySelectorAll('.loop-button')].find((button) => button.title === 'Goteira')?.getAttribute('aria-pressed') === 'true',
    notices: document.querySelector('.session-notices')?.innerText ?? ''
  }))
  await waitFor(() => app.evaluate(() => {
    const button = [...document.querySelectorAll('.loop-button')].find(({ title }) => title === 'Goteira')
    button?.click()
    return button !== undefined
  }), 'the loop button')
  await waitFor(async () => (await state()).isOn, 'the loop to start')
  const startedAt = Date.now()
  // It is on from the click: this gives the first pass time to read the whole file
  await sleep(2000)
  // Windows may hold the file while a part of it is read
  await waitFor(async () => (renameSync(join(dir, 'moved.wav'), join(dir, 'away.wav')), true), 'the file to move')
  // Chromium shares what it read of this small file with the next element. A long one is not there anymore
  await app.evaluate(() => {
    const { set, ...rest } = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src')
    Object.defineProperty(HTMLMediaElement.prototype, 'src', { ...rest, set(url) { set.call(this, url.replace(/\d+$/, '999999')) } })
  })
  await waitFor(async () => !(await state()).isOn, 'the loop to stop', 30_000)
  const seconds = (Date.now() - startedAt) / 1000
  assert.ok(seconds > 13, `stopped after ${seconds} s of 14`)
  await waitFor(async () => (await state()).notices.includes('Arquivo não encontrado: "Goteira"'), 'the notice')
  // Preparo opens on the investigators, where no list of sounds would tell it
  await app.click('Preparo', '.session-modes')
  assert.ok((await state()).notices.includes('Arquivo não encontrado: "Goteira"'))
  await app.click('Ao Vivo', '.session-modes')
  if (process.env.E2E_SHOTS) {
    for (const [width, height] of [[800, 600], [1280, 720]]) {
      await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
      await sleep(400)
      await app.screenshot(join(process.env.E2E_SHOTS, `loop-gone-${width}.png`))
    }
  }
})

/** Private memory of the page's process, which holds the audio of Chromium too. */
function rendererMegabytes() {
  const command = `Get-CimInstance Win32_Process -Filter "Name='electron.exe'" |
    Where-Object { $_.CommandLine -match '--type=renderer' -and $_.CommandLine.Contains('${join(dir, 'data')}') } |
    ForEach-Object { (Get-Process -Id $_.ProcessId).PrivateMemorySize64 }`
  const bytes = execFileSync('powershell', ['-NoProfile', '-Command', command]).toString().trim().split(/\s+/).map(Number)
  assert.ok(bytes.length === 1 && bytes[0] > 0, `renderer not found: ${bytes}`)
  return bytes[0] / 2 ** 20
}
