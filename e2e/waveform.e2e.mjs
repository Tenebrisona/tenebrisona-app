import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, afterEach, before, test } from 'node:test'
import { LOUD, QUIET, encode, record, writeFlac, writeOggOpus, writeUnsizedWav, writeVbrMp3 } from './audio-files.mjs'
import { createDataDir, launchApp, removeDir, startVite, waitFor } from './driver.mjs'

/** Over the 10 minutes that are decoded into memory. */
const LONG_SECONDS = 660

let dir, vite, app
const lengths = {}
const shot = (name) => process.env.E2E_SHOTS && app.screenshot(join(process.env.E2E_SHOTS, `${name}.png`))
const pathOf = (file) => join(dir, file)

const editor = () => app.evaluate(() => {
  const dialog = document.querySelector('dialog[open]')
  const canvas = dialog?.querySelector('.library-waveform')
  /** Height of the drawn bar at a fraction of the width, from 0 to 1. */
  const bar = (at) => {
    const { data } = canvas.getContext('2d').getImageData(Math.floor(at * canvas.width), 0, 1, canvas.height)
    return data.filter((value, i) => i % 4 === 3 && value > 0).length / canvas.height
  }
  return {
    text: dialog?.textContent ?? '',
    duration: /Arquivo: (?:(\d+):)?(\d+):(\d+),(\d+)/.exec(dialog?.textContent ?? '')?.slice(1),
    drawing: dialog?.textContent.includes('Desenhando a onda') ?? false,
    bars: canvas ? [bar(0.25), bar(0.75)] : null
  }
})
const seconds = ([hours = 0, minutes, whole, fraction]) => Number(hours) * 3600 + Number(minutes) * 60 + Number(whole) + Number(fraction) / 1000

/** Opens the editor of one sound and waits until it has the whole wave. */
async function openEditor(title, timeout = 30_000) {
  await app.click(`Editar ${title}`)
  return waitFor(async () => {
    const state = await editor()
    // The canvas is painted just after the text appears
    return state.duration && !state.drawing && state.bars?.[0] > 0 ? { ...state, seconds: seconds(state.duration) } : null
  }, `the wave of "${title}"`, timeout)
}
const closeEditor = async () => {
  await app.click('Cancelar')
  await waitFor(() => app.evaluate(() => !document.querySelector('dialog[open]')), 'the editor to close')
}

/** Loudest sample heard on the ambient bus over the next moment. */
const level = () => app.evaluate(async () => {
  const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
  const analyser = AudioEngine.ctx.createAnalyser()
  AudioEngine.bus.ambientBus.connect(analyser)
  const samples = new Float32Array(analyser.fftSize)
  let peak = 0
  for (let i = 0; i < 8; i++) {
    await new Promise((resolve) => setTimeout(resolve, 40))
    analyser.getFloatTimeDomainData(samples)
    peak = Math.max(peak, ...samples.map(Math.abs))
  }
  AudioEngine.bus.ambientBus.disconnect(analyser)
  return peak
})
const position = () => app.evaluate(async () => (await import('/src/audio/AssetPreview.ts')).AssetPreview.position())

/** Clicks the wave at a fraction of its width, which plays from there. */
async function playFrom(fraction) {
  const point = await app.evaluate((fraction) => {
    const { x, y, width, height } = document.querySelector('.library-track').getBoundingClientRect()
    return { x: x + width * fraction, y: y + height / 2 }
  }, fraction)
  await app.clickAt(point)
  await waitFor(async () => (await position()) !== null, 'the preview to start')
}

/** What a file really has. A busy computer records less than it was asked to. */
const decodedLength = (path) => app.evaluate(async (base64) => {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
  return (await new OfflineAudioContext(1, 1, 48_000).decodeAudioData(bytes.buffer)).duration
}, readFileSync(path).toString('base64'))

const writeAac = (file, seconds, ...options) =>
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `sine=frequency=440:sample_rate=48000:duration=${seconds}`, '-c:a', 'aac', ...options, pathOf(file)])

before(async () => {
  dir = createDataDir()
  vite = await startVite()
  app = await launchApp(join(dir, 'data'))

  // Loud in the first half, quiet in the second, to see that the wave and the seek are in the right place
  lengths.Longa = writeVbrMp3(pathOf('longa.mp3'), { seconds: LONG_SECONDS, gainAt: (t) => (t < LONG_SECONDS / 2 ? LOUD : QUIET) })
  lengths.Curta = writeVbrMp3(pathOf('curta.mp3'), { seconds: 30, gainAt: (t) => (t < 15 ? LOUD : QUIET) })
  writeUnsizedWav(pathOf('zero.wav'), { seconds: 20, declared: 0, amplitudeAt: (t) => (t < 10 ? 0.8 : 0.05) })
  writeUnsizedWav(pathOf('maximo.wav'), { seconds: 20, declared: 0xffffffff })
  lengths.Zero = lengths.Maximo = 20
  // The Electron of Linux reads AAC and does not write it
  const writesAac = await app.evaluate(() => MediaRecorder.isTypeSupported('audio/mp4;codecs=mp4a.40.2'))
  if (writesAac) {
    const aac = await encode(app, 'mp4a.40.2', 12, { aac: { format: 'adts' }, bitrate: 96_000 })
    writeFileSync(pathOf('adts.aac'), Buffer.concat(aac.packets))
  } else {
    writeAac('adts.aac', 12, '-b:a', '96k')
  }
  writeOggOpus(pathOf('opus.ogg'), await encode(app, 'opus', 12, { bitrate: 64_000 }))
  lengths.Flac = writeFlac(pathOf('sem-perdas.flac'), { seconds: 12 })
  lengths.Aac = lengths.Ogg = 12
  await record(app, pathOf('gravacao.webm'), 'audio/webm;codecs=opus', 6)
  if (writesAac) await record(app, pathOf('gravacao.m4a'), 'audio/mp4;codecs=mp4a.40.2', 6)
  // In fragments, as a recorder leaves it: the header does not say how long it is
  else writeAac('gravacao.m4a', 6, '-movflags', 'frag_keyframe+empty_moov+default_base_moof')
  lengths.Webm = await decodedLength(pathOf('gravacao.webm'))
  lengths.M4a = await decodedLength(pathOf('gravacao.m4a'))
  assert.ok(lengths.Webm > 1 && lengths.M4a > 1, `recorded ${lengths.Webm} and ${lengths.M4a} s`)
  writeFileSync(pathOf('quebrado.mp3'), Buffer.from('this is not audio '.repeat(2000)))
  writeFileSync(pathOf('vazio.wav'), Buffer.alloc(0))

  await app.evaluate(async (files) => {
    for (const [title, file_path] of files) await window.api.importAsset({ title, type: 'music', file_path })
  }, [
    ['Longa', 'longa.mp3'], ['Curta', 'curta.mp3'], ['Zero', 'zero.wav'], ['Maximo', 'maximo.wav'], ['Aac', 'adts.aac'],
    ['Ogg', 'opus.ogg'], ['Flac', 'sem-perdas.flac'], ['Webm', 'gravacao.webm'], ['M4a', 'gravacao.m4a'],
    ['Quebrado', 'quebrado.mp3'], ['Vazio', 'vazio.wav']
  ].map(([title, file]) => [title, pathOf(file)]))
  await app.reload()
  await app.click('Liber Azathoth')
  await app.waitForText('Importar como')
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

// A failed test must not leave its editor open over the next one
afterEach(async () => {
  if (await app.evaluate(() => Boolean(document.querySelector('dialog[open]')))) await closeEditor()
})

test('files that do not declare their duration open with the right one and a wave', async () => {
  for (const title of ['Curta', 'Zero', 'Maximo', 'Aac', 'Ogg', 'Flac', 'Webm', 'M4a']) {
    const state = await openEditor(title)
    console.log(title, state.seconds, 'expected', lengths[title], state.bars)
    assert.ok(Math.abs(state.seconds - lengths[title]) < 0.2, `${title}: ${state.seconds} s`)
    assert.ok(state.bars[0] > 0.2, `${title}: flat wave`)
    await playFrom(0.1)
    assert.ok((await level()) > 0.01, `${title}: silent preview`)
    await closeEditor()
  }
  await openEditor('Zero')
  const { bars } = await editor()
  assert.ok(bars[0] > bars[1] * 4, `loud then quiet: ${bars}`)
  await closeEditor()
})

test('a file over 10 minutes has a wave and plays from any point, and the cut is only metadata', async () => {
  const original = readFileSync(pathOf('longa.mp3'))
  const state = await openEditor('Longa', 90_000)
  assert.ok(Math.abs(state.seconds - lengths.Longa) < 0.2, `${state.seconds} s`)
  assert.ok(state.bars[0] > state.bars[1] * 4, `loud then quiet: ${state.bars}`)
  await shot('editor-long')
  await app.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 600, deviceScaleFactor: 1, mobile: false })
  await shot('editor-long-800')
  await app.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false })

  for (const [fraction, isLoud] of [[0.8, false], [0.3, true], [0.6, false]]) {
    await playFrom(fraction)
    const at = await position()
    assert.ok(Math.abs(at - fraction * lengths.Longa) < 2, `asked for ${fraction * lengths.Longa} s, playing ${at} s`)
    const heard = await level()
    assert.equal(heard > 0.05, isLoud, `at ${fraction}: peak ${heard}`)
    assert.ok((await position()) > at, 'the position stopped')
  }
  await app.click('Parar')

  await app.fill('dialog input[id$=start]', '1:00')
  await app.press('Enter', 'Enter', 13)
  await app.fill('dialog input[id$=end]', '1:02')
  await app.press('Enter', 'Enter', 13)
  await app.click('Ouvir')
  // A two second loop: after more than one turn it is still inside it
  await new Promise((resolve) => setTimeout(resolve, 3200))
  const inside = await position()
  assert.ok(inside >= 60 && inside <= 62, `outside the cut: ${inside} s`)
  assert.ok((await level()) > 0.05, 'the loop went silent')
  await app.click('Salvar')
  await waitFor(() => app.evaluate(() => !document.querySelector('dialog[open]')), 'the editor to close')
  const saved = await app.evaluate(async () => (await window.api.getAllAssets()).find((asset) => asset.title === 'Longa'))
  assert.deepEqual([saved.start_ms, saved.end_ms], [60_000, 62_000])
  assert.ok(readFileSync(pathOf('longa.mp3')).equals(original), 'the original file changed')
})

test('the preview starts at the last point, however fast the Keeper changes it', async () => {
  await openEditor('Longa', 90_000)
  for (let round = 0; round < 12; round++) {
    // Each playback has pieces of the one before still in the decoder
    const started = await app.evaluate(async (round, length) => {
      const { AssetPreview } = await import('/src/audio/AssetPreview.ts')
      const asset = (await window.api.getAllAssets()).find(({ title }) => title === 'Longa')
      const draft = { ...asset, start_ms: null, end_ms: null }
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
      for (const at of [0.2, 0.5, 0.7]) {
        AssetPreview.play(draft, at * length).catch(() => {})
        await wait(round * 10)
      }
      const last = AssetPreview.play(draft, 0.4 * length).then(() => AssetPreview.position())
      return Promise.race([last, wait(8000).then(() => null)])
    }, round, lengths.Longa)
    assert.ok(started !== null, `round ${round}: the preview never started`)
    assert.ok(Math.abs(started - 0.4 * lengths.Longa) < 2, `round ${round}: started at ${started} s`)
  }
  await app.evaluate(async () => (await import('/src/audio/AssetPreview.ts')).AssetPreview.stop())
  await closeEditor()
})

test('the wave of a 3 hour MP3 is drawn soon, with the page free to answer', async (t) => {
  const HOURS = 3 * 60 * 60
  const length = writeVbrMp3(pathOf('noite.mp3'), { seconds: HOURS, gainAt: (at) => (at < HOURS / 2 ? LOUD : QUIET), bitrateAt: () => 64 })
  const { peaks, seconds, duration, longest } = await app.evaluate(async (file_path) => {
    const { asset } = await window.api.importAsset({ title: 'Noite', type: 'music', file_path })
    const { AssetPreview } = await import('/src/audio/AssetPreview.ts')
    let longest = 0
    let last = performance.now()
    let isOn = true
    const beat = () => {
      longest = Math.max(longest, performance.now() - last)
      last = performance.now()
      if (isOn) setTimeout(beat, 0)
    }
    beat()
    const askedAt = performance.now()
    let file
    await AssetPreview.open(asset, (next) => (file = next))
    const seconds = (performance.now() - askedAt) / 1000
    isOn = false
    AssetPreview.close()
    return { peaks: [...file.peaks], duration: file.duration, seconds, longest }
  }, pathOf('noite.mp3'))
  t.diagnostic(`${seconds.toFixed(1)} s, longest wait of the page ${longest.toFixed(0)} ms`)
  assert.ok(Math.abs(duration - length) < 0.1, `${duration} s`)
  assert.ok(peaks.slice(2, 299).every((peak) => peak > 0.9), 'a hole in the loud half')
  assert.ok(peaks.slice(301).every((peak) => peak > 0 && peak < 0.1), 'the quiet half is wrong')
  // One packet at a time, it took from 100 to 200 s
  assert.ok(seconds < 30, `${seconds} s`)
  assert.ok(longest < 500, `the page stopped for ${longest} ms`)
})

test('a broken or empty file says so', async () => {
  for (const title of ['Quebrado', 'Vazio']) {
    await app.click(`Editar ${title}`)
    await app.waitForText('corrompido', 30_000)
    await shot(`editor-${title}`)
    await closeEditor()
  }
})

test('closing the editor while it reads stops the work', async () => {
  await app.evaluate(() => {
    window.running = new Set()
    const Original = Worker
    window.Worker = class extends Original {
      constructor(url, options) {
        super(url, options)
        window.running.add(this)
      }
      terminate() {
        window.running.delete(this)
        super.terminate()
      }
    }
  })
  await app.click('Editar Longa')
  await waitFor(() => app.evaluate(() => window.running.size > 0), 'the worker to start')
  await closeEditor()
  assert.equal(await app.evaluate(() => window.running.size), 0)
  assert.equal(await position(), null)
  // The other problems are the broken files of the test above, which the app logs
  assert.deepEqual(app.problems.filter((problem) => !/AssetPreview|Library|404|quebrado|vazio/i.test(problem)), [])
})
