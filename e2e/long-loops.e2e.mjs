/** Loops of files too long to be decoded: their joints, sample by sample, and where in the file a cut starts. */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readdirSync, statSync, utimesSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { LOUD, QUIET, writeVbrMp3 } from './audio-files.mjs'
import { createDataDir, launchApp, removeDir, startVite } from './driver.mjs'
import { FREQUENCY, LONG, RATE, createNoise, describeJoint, hasFfmpeg, hasJoint, prepareRecorder, sine, sineAt, writeFormats, writeWav } from './loop-recorder.mjs'

const SIGNALS = { sine: { sampleAt: sine, frequency: FREQUENCY }, noise: { sampleAt: createNoise(), frequency: null } }
/** The long cut lasts a whole number of periods, and the short one goes around many times. */
const LONG_CUT = { start_ms: 1000, end_ms: 606_000 }
const nameOf = (name, { cut }) => `${name}${cut ? ` cut ${cut.start_ms}-${cut.end_ms}` : ''}`

let dir, vite, app
/** The files of each signal. */
const files = {}
before(async () => {
  dir = createDataDir()
  vite = await startVite()
  app = await launchApp(join(dir, 'data'))
  await prepareRecorder(app, dir)
  for (const [signal, { sampleAt }] of Object.entries(SIGNALS)) {
    files[signal] = writeFormats(dir, signal, LONG, sampleAt)
    if (!hasFfmpeg) continue
    execFileSync('ffmpeg', ['-v', 'error', '-i', join(dir, `${signal}.wav`), '-c:a', 'libopus', '-b:a', '160k', join(dir, `${signal}.opus`)])
  }
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

for (const [signal, { frequency }] of Object.entries(SIGNALS)) {
  test(`a long loop of ${signal} has no joint, also when it starts in the middle`, async (t) => {
    const bad = []
    for (const listen of [{ from: LONG - 3, seconds: 7 }, { cut: LONG_CUT, from: 603, seconds: 7 }, { cut: { start_ms: 300_000, end_ms: 301_000 }, seconds: 4 }]) {
      const results = await app.evaluate((names, listen, frequency) => Promise.all(names.map(async (name) => {
        const { samples, startedIn } = await window.listen(name, listen)
        return { name, startedIn, ...window.measure(samples, frequency) }
      })), files[signal], listen, frequency)
      for (const found of results) {
        const line = `${nameOf(found.name, listen)}: ${describeJoint(found)}, started in ${found.startedIn.toFixed(0)} ms`
        t.diagnostic(line)
        if (hasJoint(found, signal)) bad.push(line)
      }
    }
    assert.deepEqual(bad, [])
  })

  test(`the editor plays a long loop of ${signal} without a joint, as the session does`, async (t) => {
    const bad = []
    const listens = [{ from: LONG - 2, seconds: 4 }, { cut: LONG_CUT, from: 604, seconds: 4 }, { cut: { start_ms: 300_000, end_ms: 300_500 }, seconds: 4 }]
    for (const name of [...files[signal], ...(hasFfmpeg ? [`${signal}.opus`] : [])]) {
      const results = await app.evaluate(async (name, listens, frequency) =>
        (await window.listenPreview(name, listens)).map((samples) => window.measure(samples, frequency)), name, listens, frequency)
      for (const [i, found] of results.entries()) {
        const line = `${nameOf(name, listens[i])}: ${describeJoint(found)}`
        t.diagnostic(line)
        if (hasJoint(found, signal)) bad.push(line)
      }
    }
    assert.deepEqual(bad, [])
  })
}

/** The app joins the passes of a resampled file within a sample and a half of its own wave (NATURAL_STEP). */
const resampledLimit = () => (1.5 * 2 * Math.PI * FREQUENCY) / RATE

test('a long file of another sample rate has no click, in the session and in the editor', async (t) => {
  const other = RATE === 48_000 ? 44_100 : 48_000
  const bad = []
  for (const name of writeFormats(dir, 'other-rate', LONG, sineAt(other), other)) {
    const [session, ...editor] = await app.evaluate(async (name, from, cut, frequency) => {
      const { samples } = await window.listen(name, { from, seconds: 7 })
      const heard = await window.listenPreview(name, [{ from: from + 1, seconds: 4 }, { cut, from: 600, seconds: 8 }])
      return [samples, ...heard].map((all) => window.measure(all, frequency))
    }, name, LONG - 3, LONG_CUT, FREQUENCY)
    for (const [where, found] of [['session', session], ['editor', editor[0]], ['editor, cut', editor[1]]]) {
      const line = `${name} at ${other} Hz, ${where}: ${describeJoint(found)}`
      t.diagnostic(line)
      if (hasJoint(found, 'sine', resampledLimit())) bad.push(line)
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
/** How far from the point of the editor a cut may be heard. The place is found in steps of 5 ms. */
const PLACE_ERROR = 0.02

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

/** Where each cut starts to be heard, in the session or in the editor. */
const placesOf = async (listener, name, starts, seconds = 4) => (await app.evaluate(async (listener, name, listens) => {
  const { AudioEngine: { ctx } } = await import('/src/audio/AudioEngine.ts')
  const length = 0.005 * ctx.sampleRate
  const levels = (samples) => {
    const heard = samples.subarray(samples.findIndex((sample) => sample !== 0))
    return Array.from({ length: Math.floor(heard.length / length) }, (_, i) =>
      Math.sqrt(heard.subarray(i * length, (i + 1) * length).reduce((sum, sample) => sum + sample ** 2, 0)))
  }
  if (listener === 'editor') return (await window.listenPreview(name, listens)).map(levels)
  const all = []
  for (const listen of listens) all.push(levels((await window.listen(name, listen)).samples))
  return all
}, listener, name, starts.map((start) => ({ cut: { start_ms: start * 1000, end_ms: start * 1000 + 20_000 }, seconds })))).map(findPlace)

/** Without a Xing header. The first bitrates make it look much longer than it is, so it is not decoded whole. */
const writeCode = () => writeVbrMp3(join(dir, 'vbr-no-header.mp3'), {
  seconds: LONG, gainAt: (at) => (isLoudAt(at) ? LOUD : QUIET), bitrateAt: (i) => (i < 100 ? 32 : i % 3 ? 128 : 192)
})

test('the session starts the cut of a long MP3 where the editor does', async (t) => {
  writeCode()
  const names = ['vbr-no-header.mp3']
  if (hasFfmpeg) {
    const noise = createNoise()
    // Noise and a tone by turns, for the bitrate to change
    writeWav(join(dir, 'code.wav'), LONG, (i) => (i % (120 * RATE) < 60 * RATE ? noise() : sine(i)) * (isLoudAt(i / RATE) ? 1 : 0.01))
    for (const [name, ...codec] of [['vbr', '-q:a', '4'], ['cbr', '-b:a', '128k']]) {
      execFileSync('ffmpeg', ['-v', 'error', '-i', join(dir, 'code.wav'), ...codec, join(dir, `${name}.mp3`)])
      names.push(`${name}.mp3`)
    }
  }
  const bad = []
  for (const name of names) {
    const starts = [100.25, 431.5]
    const inEditor = await placesOf('editor', name, starts)
    const inSession = await placesOf('session', name, starts)
    for (const [i, start] of starts.entries()) {
      const [session, editor] = [inSession[i], inEditor[i]]
      const line = `${name} cut at ${start} s: the session starts at ${session.toFixed(3)} s, the editor at ${editor.toFixed(3)} s`
      t.diagnostic(line)
      if (Math.abs(session - editor) > PLACE_ERROR || Math.abs(session - start) > PLACE_ERROR) bad.push(line)
    }
  }
  assert.deepEqual(bad, [])
})

test('a long MP3 with a cut starts at once from the second time on, and is read again when it changes', async (t) => {
  // Three hours: the first time, all of it has to be read
  const path = join(dir, 'three-hours.mp3')
  writeVbrMp3(path, { seconds: 3 * 3600 })
  // Without a graphics card, each frame of the menu keeps the page busy for longer than what is measured
  await app.evaluate(() => { document.documentElement.style.display = 'none' })
  t.after(() => app.evaluate(() => { document.documentElement.style.display = '' }))
  const open = (times) => app.evaluate(async (times) => {
    const { FileScan } = await import('/src/audio/peaks/FileScan.ts')
    const { id } = await window.importTest('three-hours.mp3')
    const openings = []
    for (let i = 0; i < times; i++) {
      const scan = new FileScan()
      let reports = 0
      // Without a file, only to have the worker loaded: what is measured is the file
      await scan.open(999_999).catch(() => {})
      const askedAt = performance.now()
      await scan.open(id, () => reports++)
      openings.push({ ms: performance.now() - askedAt, wasRead: reports > 0 })
      scan.close()
      // The table is saved after the answer
      await new Promise((resolve) => setTimeout(resolve, 150))
    }
    return openings
  }, times)
  const [first] = await open(1)
  const again = await open(11)
  const median = again.map(({ ms }) => ms).sort((a, b) => a - b)[5]
  t.diagnostic(`the first opening took ${first.ms.toFixed(0)} ms, and the next ones ${median.toFixed(1)} ms`)
  assert.ok(first.wasRead)
  assert.ok(again.every(({ wasRead }) => !wasRead))
  assert.ok(median < 20, `the next openings take less than 20 ms, and not ${median.toFixed(1)}`)

  const folder = join(dir, 'data', 'seek-indexes')
  const table = Math.max(...readdirSync(folder).map((name) => statSync(join(folder, name)).size))
  assert.ok(table <= 33 * 1024, `the table has ${table} bytes`)
  utimesSync(path, new Date(), new Date(Date.now() + 5000))
  assert.ok((await open(1))[0].wasRead, 'another date is another file')
})

/**
 * The end of the reader of an MP3 keeps the computer busy just when the next loop starts. An element that is late
 * to decode then gave some silence before it was heard, and the joint lost as much sound: in about one start in ten.
 */
test('12 times in a row, a long Ogg after a long MP3 loses nothing, and both start and go around right', { skip: !hasFfmpeg }, async (t) => {
  writeCode()
  const bad = []
  const check = (line, isBad) => {
    t.diagnostic(line)
    if (isBad) bad.push(line)
  }
  for (let cycle = 1; cycle <= 12; cycle++) {
    const start = 37.5 + cycle * 41.3
    const [[place], mp3] = await Promise.all([
      placesOf('session', 'vbr-no-header.mp3', [start], 3),
      app.evaluate(async (from, frequency) =>
        window.measure((await window.listen('sine.mp3', { from, seconds: 6 })).samples, frequency), LONG - 3 - cycle / 10, FREQUENCY)
    ])
    check(`${cycle}: the cut at ${start.toFixed(3)} s starts at ${place.toFixed(3)} s`, Math.abs(place - start) > PLACE_ERROR)
    check(`${cycle}: MP3 from the middle: ${describeJoint(mp3)}`, hasJoint(mp3, 'sine'))
    const loops = await app.evaluate((from, frequency) => Promise.all([0, 1, 2].map(async () =>
      window.measure((await window.listen('sine.ogg', { from, seconds: 5 })).samples, frequency))), LONG - 3, FREQUENCY)
    for (const ogg of loops) check(`${cycle}: Ogg after it: ${describeJoint(ogg)}`, hasJoint(ogg, 'sine'))
  }
  assert.deepEqual(bad, [])
})

// The tests above start near the end; this one waits for it. It takes 11 minutes: run it with LOOPS_FULL=1.
test('a long loop has no joint after a whole pass', { skip: !process.env.LOOPS_FULL, timeout: 900_000 }, async (t) => {
  const cases = Object.entries(SIGNALS).flatMap(([signal, { frequency }]) => files[signal].flatMap((name) => [
    { signal, name, frequency, listen: { skip: LONG - 2, seconds: 5 } },
    { signal, name, frequency, listen: { cut: LONG_CUT, skip: 603, seconds: 5 } }
  ]))
  const results = await app.evaluate((cases) => Promise.all(cases.map(async (one) => {
    const { samples } = await window.listen(one.name, one.listen)
    return { ...one, ...window.measure(samples, one.frequency) }
  })), cases)
  const bad = []
  for (const found of results) {
    const line = `${nameOf(found.name, found.listen)}: ${describeJoint(found)}`
    t.diagnostic(line)
    if (hasJoint(found, found.signal)) bad.push(line)
  }
  assert.deepEqual(bad, [])
})
