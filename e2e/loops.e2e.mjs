/** Listens to the joints of the loops, sample by sample, and weighs what each start leaves in memory. */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { renameSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createDataDir, launchApp, removeDir, startVite, waitFor } from './driver.mjs'
import { RATE, createNoise, describeJoint, hasJoint, prepareRecorder, sine, writeFormats, writeWav, FREQUENCY } from './loop-recorder.mjs'

let dir, vite, app
before(async () => {
  dir = createDataDir()
  vite = await startVite()
  app = await launchApp(join(dir, 'data'))
  await prepareRecorder(app, dir)
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

for (const signal of ['sine', 'noise']) {
  test(`a short loop of ${signal} has no joint`, async (t) => {
    const bad = []
    for (const name of writeFormats(dir, `${signal}-short`, 4, signal === 'sine' ? sine : createNoise())) {
      for (const listen of [{ seconds: 14 }, { cut: { start_ms: 1000, end_ms: 3000 }, seconds: 7 }]) {
        const found = await app.evaluate(async (name, listen, frequency) =>
          window.measure((await window.listen(name, listen)).samples, frequency), name, listen, signal === 'sine' ? FREQUENCY : null)
        const line = `${name}${listen.cut ? ' cut' : ''}: ${describeJoint(found)}`
        t.diagnostic(line)
        if (hasJoint(found, signal)) bad.push(line)
      }
    }
    assert.deepEqual(bad, [])
  })
}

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

test('600 starts of a loop leave nothing in memory', async (t) => {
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
  for (let i = 0; i < 6; i++) {
    const now = await cycle(100)
    memory.push(await settle())
    t.diagnostic(`100 starts: ${now - created} new media nodes, ${memory.at(-1) === null ? 'memory not measured' : `${(memory.at(-1) - memory.at(-2)).toFixed(1)} MB`}`)
    // Chromium never frees one, so the starts must share them. A busy computer may need one more slot.
    assert.ok(now - created <= 4, `${now - created} new media nodes`)
    created = now
  }
  // One reading goes up and down by more than the limit; the lowest of three, 300 starts apart, does not
  const lowest = (from) => Math.min(...memory.slice(from, from + 3))
  if (memory[0] !== null) assert.ok(lowest(4) - lowest(1) < 5, `${memory.map((mb) => mb.toFixed(1))} MB`)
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
