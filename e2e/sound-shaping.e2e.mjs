/** What the app does to a sound while it plays, measured sample by sample where the sound comes out. */
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'

const FREQUENCY = 440
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0

let dir, vite, app
before(async () => {
  dir = createDataDir()
  vite = await startVite()
  app = await launchApp(join(dir, 'data'))
  writeTone(join(dir, 'loop.wav'), { seconds: 6, frequency: FREQUENCY })
  writeTone(join(dir, 'shot.wav'), { seconds: 2, frequency: FREQUENCY })
  writeTone(join(dir, 'low.wav'), { seconds: 2, frequency: 100 })
  writeTone(join(dir, 'middle.wav'), { seconds: 2, frequency: 1000 })
  writeTone(join(dir, 'high.wav'), { seconds: 2, frequency: 8000 })
  writeNoise(join(dir, 'noise.wav'), 3)
  await app.evaluate(setUpLab, dir.replaceAll('\\', '/'))
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

/** Runs in the page, and again after it is loaded again. */
async function setUpLab(dir) {
  const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
  const { AssetPlayer } = await import('/src/audio/AssetPlayer.ts')
  await AudioEngine.resume()
  const { ctx, bus } = AudioEngine
  const recorder = `registerProcessor('shape-recorder', class extends AudioWorkletProcessor {
    constructor({ processorOptions: { length } }) { super(); this.sides = [new Float32Array(length), new Float32Array(length)]; this.at = 0 }
    process([input]) {
      const length = this.sides[0].length
      for (const [i, side] of this.sides.entries()) {
        const samples = input[i] ?? input[0]
        if (samples) side.set(samples.subarray(0, length - this.at), this.at)
      }
      this.at += 128
      if (this.at < length) return true
      this.port.postMessage(this.sides)
      return false
    }
  })`
  await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([recorder], { type: 'text/javascript' })))
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const imported = new Map()
  /** The asset with other settings, without saving them. */
  const draft = async (name, type, changes = {}) => {
    const key = name
    if (!imported.has(key)) {
      // The same file cannot be in the library twice
      imported.set(key, (async () => {
        const known = (await window.api.getAllAssets()).find(({ title }) => title === name)
        return known ?? (await window.api.importAsset({ title: name, type, file_path: `${dir}/${name}` })).asset
      })())
    }
    return { ...(await imported.get(key)), type, ...changes }
  }
  /** Both sides of a node, from now on. */
  const record = (node, seconds) => {
    const recorder = new AudioWorkletNode(ctx, 'shape-recorder', { channelCount: 2, channelCountMode: 'explicit', processorOptions: { length: Math.round(seconds * ctx.sampleRate) } })
    const done = new Promise((resolve) => { recorder.port.onmessage = ({ data }) => resolve(data) })
    node.connect(recorder).connect(new GainNode(ctx, { gain: 0 })).connect(ctx.destination)
    return done.finally(() => node.disconnect(recorder))
  }
  const rms = (samples, from = 0, to = Infinity) => {
    const part = samples.subarray(Math.round(from * ctx.sampleRate), Math.min(samples.length, Math.round(to * ctx.sampleRate)))
    return Math.sqrt(part.reduce((sum, sample) => sum + sample ** 2, 0) / part.length)
  }
  /** Seconds from the first sound to the last. */
  const span = (samples) => {
    const first = samples.findIndex((sample) => Math.abs(sample) > 1e-4)
    const last = samples.findLastIndex((sample) => Math.abs(sample) > 1e-4)
    return { first: first / ctx.sampleRate, last: last / ctx.sampleRate, seconds: (last - first) / ctx.sampleRate }
  }
  /** From the times that the wave goes up through zero. */
  const pitch = (samples) => {
    const ups = []
    for (let i = 1; i < samples.length; i++) {
      if (samples[i - 1] < 0 && samples[i] >= 0) ups.push(i - samples[i] / (samples[i] - samples[i - 1]))
    }
    return ((ups.length - 1) * ctx.sampleRate) / (ups.at(-1) - ups[0])
  }
  /** The largest step that a sine of this frequency cannot make, next to its peak. */
  const step = (samples, frequency) => {
    const turn = 2 * Math.cos((2 * Math.PI * frequency) / ctx.sampleRate)
    let [largest, largestAt, peak] = [0, 0, 0]
    for (let i = 2; i < samples.length; i++) {
      const jump = Math.abs(samples[i] - turn * samples[i - 1] + samples[i - 2])
      if (jump > largest) [largest, largestAt] = [jump, i]
      peak = Math.max(peak, Math.abs(samples[i]))
    }
    return { size: largest / peak, at: largestAt / ctx.sampleRate }
  }
  /** The quietest 5 ms next to the typical ones, in dB. */
  const dip = (samples) => {
    const levels = []
    for (let at = 0; at + 0.005 < samples.length / ctx.sampleRate; at += 0.0025) levels.push(rms(samples, at, at + 0.005))
    levels.sort((a, b) => a - b)
    return 20 * Math.log10(Math.max(levels[0] / levels[levels.length >> 1], 1e-6))
  }
  /** What one shot sounds like on its bus. */
  const shoot = async (name, changes, seconds, options) => {
    const asset = await draft(name, 'sfx', changes)
    await AssetPlayer.warm(asset)
    const recording = record(bus.sfxBus, seconds)
    await AssetPlayer.fire(asset, options)
    const [left, right] = await recording
    AssetPlayer.stopAll()
    await wait(60)
    return { left, right }
  }
  window.lab = { AudioEngine, AssetPlayer, ctx, bus, wait, draft, record, rms, span, pitch, step, dip, shoot }
}
const isNear = (value, expected, tolerance, what) =>
  assert.ok(Math.abs(value - expected) <= tolerance, `${what}: ${value}, expected ${expected}`)

test('a loop at another speed has the right pitch and no joint, read as it plays or from memory', async (t) => {
  const files = ['loop.wav']
  if (hasFfmpeg) {
    for (const [extension, codec] of [['mp3', ['-b:a', '192k']], ['ogg', ['-c:a', 'libvorbis', '-q:a', '6']]]) {
      execFileSync('ffmpeg', ['-v', 'error', '-i', join(dir, 'loop.wav'), ...codec, join(dir, `loop.${extension}`)])
      files.push(`loop.${extension}`)
    }
  }
  const cases = files.flatMap((name) => (name.endsWith('.wav') ? [7, -12] : [7, -5]).map((pitch_semitones) => ({ name, pitch_semitones })))
  cases.push({ name: 'loop.wav', pitch_semitones: 7, start_ms: 1000, end_ms: 3000 })
  const results = await app.evaluate(async (cases) => {
    const { startSource } = await import('/src/audio/AssetSource.ts')
    const { ctx, draft, record, pitch, step, dip } = window.lab
    return Promise.all(cases.map(async ({ name, ...changes }) => {
      const abort = new AbortController()
      const output = new GainNode(ctx)
      const asset = await draft(name, 'ambience', changes)
      const speed = 2 ** (changes.pitch_semitones / 12)
      const read = await startSource(asset, output, { signal: abort.signal, onError: () => {} })
      // Past the first joint, or the second when it is fast
      const [left] = await record(output, (speed > 1 ? 12 : 6) / speed + 1.5)
      const at = [read(), ctx.currentTime]
      await window.lab.wait(300)
      const measured = (read() - at[0]) / (ctx.currentTime - at[1])
      abort.abort()
      const samples = left.subarray(ctx.sampleRate / 2)
      return { name, ...changes, speed, measured, pitch: pitch(samples), step: step(samples, 440 * speed), dip: dip(samples) }
    }))
  }, cases)
  const bad = []
  for (const { name, pitch_semitones, start_ms, speed, measured, pitch, step, dip } of results) {
    const line = `${name} ${pitch_semitones} st${start_ms ? ' cut' : ''}: ${pitch.toFixed(2)} Hz of ${(FREQUENCY * speed).toFixed(2)}, step ${step.size.toFixed(4)} at ${(step.at + 0.5).toFixed(2)} s, dip ${dip.toFixed(1)} dB, position at ${measured.toFixed(3)}x`
    t.diagnostic(line)
    // About the step that the wave makes in one sample of the file: a joint may miss by that much
    if (Math.abs(pitch / (FREQUENCY * speed) - 1) > 0.002 || step.size > 0.06 * Math.max(1, speed) || dip < -3) bad.push(line)
  }
  assert.deepEqual(bad, [])
})

test('an effect fades in and out inside its own length, which its speed changes', async () => {
  const { seconds, levels, together } = await app.evaluate(async () => {
    const { shoot, span, rms } = window.lab
    const { left } = await shoot('shot.wav', { pitch_semitones: -12, fade_in_ms: 1000, fade_out_ms: 2000 }, 4.6)
    const { first, seconds } = span(left)
    const at = (samples, from, time) => rms(samples, from + time - 0.05, from + time + 0.05)
    // Much longer than the sound: they meet in the middle
    const long = await shoot('shot.wav', { fade_in_ms: 30_000, fade_out_ms: 30_000 }, 2.6)
    const start = span(long.left).first
    return {
      seconds,
      levels: [0.5, 1.5, 3, 3.5].map((time) => at(left, first, time)),
      together: [0.5, 1, 1.5].map((time) => at(long.left, start, time))
    }
  })
  const full = 0.5 / Math.SQRT2
  isNear(seconds, 4, 0.05, 'length at half the speed')
  for (const [i, part] of [0.5, 1, 0.5, 0.25].entries()) isNear(levels[i] / full, part, 0.06, `level ${i}`)
  for (const [i, part] of [0.5, 0.97, 0.5].entries()) isNear(together[i] / full, part, 0.06, `level ${i} of the long fades`)
})

test('each filter takes away what its name says', async (t) => {
  const gains = await app.evaluate(async () => {
    const { shoot, rms, span } = window.lab
    const gains = {}
    for (const [filter_type, filter_hz] of [['off', 1000], ['lowpass', 800], ['bandpass', 1000], ['highpass', 1500]]) {
      gains[filter_type] = []
      for (const name of ['low.wav', 'middle.wav', 'high.wav']) {
        const { left } = await shoot(name, { filter_type, filter_hz, volume: 0.4 }, 0.8)
        const { first } = span(left)
        gains[filter_type].push(20 * Math.log10(rms(left, first + 0.2, first + 0.5) / (0.2 / Math.SQRT2)))
      }
    }
    return gains
  })
  for (const [type, levels] of Object.entries(gains)) t.diagnostic(`${type}: ${levels.map((db) => db.toFixed(1)).join(', ')} dB at 100, 1000 and 8000 Hz`)
  const { off, lowpass, bandpass, highpass } = gains
  for (const db of off) isNear(db, 0, 0.1, 'without a filter')
  assert.ok(Math.abs(lowpass[0]) < 0.5 && lowpass[2] < -35, 'muffled')
  assert.ok(highpass[0] < -40 && Math.abs(highpass[2]) < 0.5, 'thin')
  isNear(bandpass[1], 6, 0.3, 'the center of the radio')
  assert.ok(bandpass[0] < -20 && bandpass[2] < -20, 'narrow')
})

test('a panned sound goes to its side and keeps its level, and the center is untouched', async () => {
  const sides = await app.evaluate(async () => {
    const { shoot, rms, span } = window.lab
    const sides = []
    for (const pan of [0, -1, 1, 0.5]) {
      const { left, right } = await shoot('shot.wav', { pan }, 0.8)
      const { first } = span(pan > 0 ? right : left)
      sides.push([left, right].map((side) => rms(side, first + 0.2, first + 0.5)))
    }
    return sides
  })
  const [center, left, right, half] = sides
  isNear(center[0], 0.5 / Math.SQRT2, 0.005, 'center')
  isNear(center[1], center[0], 1e-4, 'both sides of the center')
  assert.ok(left[1] < 1e-3 && right[0] < 1e-3, `the other side: ${left[1]} and ${right[0]}`)
  assert.ok(half[1] > half[0] && half[0] > 0.1, `half way: ${half}`)
  const powerOf = ([a, b]) => 10 * Math.log10((a ** 2 + b ** 2) / (center[0] ** 2 + center[1] ** 2))
  for (const side of [left, right, half]) isNear(powerOf(side), 0.75, 0.9, 'power next to the center, in dB')
})

test('the stone answers after the sound and dies out, and the old machine is only heard with it', async (t) => {
  const { room, machine, plain } = await app.evaluate(async () => {
    const { shoot, rms, span, ctx } = window.lab
    const levels = ({ left, right }) => {
      const { first } = span(left)
      const db = (from, to) => 20 * Math.log10(rms(left, first + from, first + to) + 1e-9)
      const part = (side, from, to) => side.subarray(Math.round((first + from) * ctx.sampleRate), Math.round((first + to) * ctx.sampleRate))
      const [a, b] = [part(left, 2.1, 2.3), part(right, 2.1, 2.3)]
      return {
        during: db(0.5, 1.5), echo: db(2.05, 2.15), late: db(3, 3.2), after: db(4.2, 4.5),
        // 1 when both sides are the same
        likeness: a.reduce((sum, x, i) => sum + x * b[i], 0) / Math.sqrt(a.reduce((sum, x) => sum + x * x, 0) * b.reduce((sum, x) => sum + x * x, 0) + 1e-12),
        // An even harmonic, which only a lopsided valve makes, and the part between the harmonics, which is the record
        ...Object.fromEntries([['tone', 440], ['even', 880], ['noise', 3000]].map(([name, hz]) => {
          let [re, im] = [0, 0]
          const samples = part(left, 0.5, 1.5)
          samples.forEach((x, i) => {
            const window = Math.sin((Math.PI * i) / samples.length) ** 2
            re += x * window * Math.cos((2 * Math.PI * hz * i) / ctx.sampleRate)
            im += x * window * Math.sin((2 * Math.PI * hz * i) / ctx.sampleRate)
          })
          return [name, 20 * Math.log10(Math.hypot(re, im) * 4 / samples.length + 1e-9)]
        }))
      }
    }
    return {
      plain: levels(await shoot('shot.wav', {}, 4.7)),
      room: levels(await shoot('shot.wav', { room_mix: 0.6 }, 4.7)),
      machine: levels(await shoot('shot.wav', { vintage: 0.8 }, 4.7))
    }
  })
  for (const [name, levels] of Object.entries({ plain, room, machine })) {
    t.diagnostic(`${name}: ${Object.entries(levels).map(([key, value]) => `${key} ${value.toFixed(1)}`).join(', ')}`)
  }
  assert.ok(plain.echo < -90 && plain.even < -70)
  assert.ok(room.echo > -50 && room.late < room.echo - 15 && room.after < -90, 'the echo of the stone')
  assert.ok(room.likeness < 0.95, 'the echo is not wide')
  // One tone may meet its own echo upside down: acoustic-dsp.test.ts measures the level of many
  isNear(machine.during, plain.during, 2, 'the level of the machine')
  assert.ok(machine.even > machine.tone - 40, 'the valve')
  assert.ok(machine.noise > plain.noise + 20 && machine.noise < machine.tone - 25, 'the record')
  assert.ok(machine.late < -90, `the record goes on alone: ${machine.late} dB`)
})

/** Noise with every frequency, which the ears need to tell the front from the back. Always the same. */
function writeNoise(path, seconds) {
  const rate = 48_000
  const data = Buffer.alloc(seconds * rate * 2)
  let seed = 1
  for (let i = 0; i < data.length; i += 2) {
    seed = (seed * 48_271) % 2_147_483_647
    data.writeInt16LE(Math.round((seed / 2_147_483_647 - 0.5) * 0.3 * 32_767), i)
  }
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + data.length, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(rate, 24)
  header.writeUInt32LE(rate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(data.length, 40)
  writeFileSync(path, Buffer.concat([header, data]))
}

test('a sound moves around the head: each ear hears another thing, which changes on the way', async (t) => {
  const { still, passing, stalking, orbiting } = await app.evaluate(async () => {
    const { AssetPlayer, bus, ctx, draft, record, shoot, rms, span, wait } = window.lab
    const Ears = window.PannerNode
    let made = 0
    window.PannerNode = class extends Ears {
      constructor(...options) {
        super(...options)
        made++
      }
    }
    const db = (value) => 20 * Math.log10(value + 1e-9)
    /** In each tenth: the level of the right ear over the left one, of both, and of the highs next to everything, in the nearest ear. */
    const follow = ({ left, right }, seconds, start = Math.min(span(left).first, span(right).first)) => Array.from({ length: 10 }, (_, i) => {
      const [from, to] = [start + (i / 10) * seconds, start + ((i + 1) / 10) * seconds]
      const [l, r] = [rms(left, from, to), rms(right, from, to)]
      const near = r > l ? right : left
      const highs = near.map((sample, at) => sample - (near[at - 1] ?? 0))
      return { side: db(r) - db(l), level: db(Math.hypot(l, r)), highs: db(rms(highs, from, to)) - db(Math.max(l, r)) }
    })
    try {
      const still = await shoot('noise.wav', {}, 1.5)
      const stillMade = made
      const likeness = Math.max(...still.left.map((sample, i) => Math.abs(sample - still.right[i])))
      const passing = follow(await shoot('noise.wav', { spatial_path: 'pass_behind', pan: 1 }, 3.3), 3)
      const stalking = follow(await shoot('noise.wav', { spatial_path: 'stalk_nape', spatial_depth: 1, pan: 1 }, 3.3), 3)
      const loop = await draft('noise.wav', 'ambience', { spatial_path: 'orbit', spatial_speed: 2.5 })
      await AssetPlayer.startLoop(loop)
      await wait(700)
      const [left, right] = await record(bus.ambientBus, 8)
      AssetPlayer.stopAll()
      return { still: { made: stillMade, likeness }, passing, stalking, orbiting: follow({ left, right }, 8 - 128 / ctx.sampleRate, 0) }
    } finally {
      window.PannerNode = Ears
    }
  })
  const line = (name, parts) => t.diagnostic(`${name}: ${parts.map(({ side, level, highs }) => `${side.toFixed(1)}/${level.toFixed(1)}/${highs.toFixed(1)}`).join('  ')}`)
  line('behind the back, side/level/highs in dB', passing)
  line('up to the nape', stalking)
  line('around', orbiting)

  assert.deepEqual(still, { made: 0, likeness: 0 }, 'a sound that does not move has no ears')
  // From the right to the left, louder in the middle, right behind
  assert.ok(passing[0].side > 5 && passing[9].side < -5, 'one side, then the other')
  assert.equal(passing.filter(({ side }, i) => i > 0 && Math.sign(side) !== Math.sign(passing[i - 1].side)).length, 1, 'it crosses once')
  assert.ok(Math.max(...passing.slice(2, 8).map(({ level }) => level)) > Math.max(passing[0].level, passing[9].level) + 2, 'closer in the middle')
  // From far, where the air takes the highs, to the ear
  assert.ok(stalking[9].level > stalking[0].level + 6, 'it comes closer')
  assert.ok(stalking[9].highs > stalking[0].highs + 6, 'the air opens')
  assert.ok(stalking.slice(3).some(({ side }) => Math.abs(side) > 1), 'the ears are not the same')
  assert.ok(Math.max(...orbiting.map(({ side }) => side)) > 5 && Math.min(...orbiting.map(({ side }) => side)) < -5, 'a loop goes around')
})

test('shots vary by the draw, inside the limits', async () => {
  const shots = await app.evaluate(async () => {
    const { shoot, rms, span, pitch } = window.lab
    const shots = []
    for (const drawn of [0, 0.5, 1]) {
      const { left } = await shoot('shot.wav', { volume: 0.7, pitch_jitter_cents: 200, volume_jitter_db: 6 }, 0.9, { random: () => drawn })
      const { first } = span(left)
      const part = left.subarray(Math.round((first + 0.1) * 48_000), Math.round((first + 0.6) * 48_000))
      shots.push([pitch(part), rms(part) / (0.5 / Math.SQRT2)])
    }
    return shots
  })
  for (const [i, [hz, level]] of [[FREQUENCY * 2 ** (-2 / 12), 0.351], [FREQUENCY, 0.7], [FREQUENCY * 2 ** (2 / 12), 1]].entries()) {
    isNear(shots[i][0], hz, 1, `pitch of shot ${i}`)
    isNear(shots[i][1], level, 0.01, `volume of shot ${i}`)
  }
})

test('a second shot stops, or starts again, and nothing is left after 30 ms', async () => {
  const { toggled, isOn, restarted } = await app.evaluate(async () => {
    const { AssetPlayer, bus, draft, record, span, rms, wait } = window.lab
    const toggle = await draft('shot.wav', 'sfx', { retrigger_mode: 'toggle' })
    let recording = record(bus.sfxBus, 1.5)
    await AssetPlayer.fire(toggle)
    await wait(500)
    const second = await AssetPlayer.fire(toggle)
    const isOn = [second, AssetPlayer.getPlayingIds().size]
    const toggled = span((await recording)[0]).seconds

    const restart = { ...toggle, retrigger_mode: 'restart' }
    recording = record(bus.sfxBus, 3.2)
    await AssetPlayer.fire(restart)
    await wait(500)
    await AssetPlayer.fire(restart)
    const [left] = await recording
    const { first, seconds } = span(left)
    // Two copies at once would be up to twice as loud, or nothing
    return { toggled, isOn, restarted: { seconds, level: rms(left, first + 1, first + 1.5) } }
  })
  assert.deepEqual(isOn, [false, 0])
  assert.ok(toggled > 0.45 && toggled < 0.8, `on for ${toggled} s`)
  assert.ok(restarted.seconds > 2.45 && restarted.seconds < 2.8, `${restarted.seconds} s`)
  isNear(restarted.level, 0.5 / Math.SQRT2, 0.005, 'one copy')
})

test('the music goes down only for the effects that ask for it, and a long fade does not hold "Parar tudo"', async () => {
  const levels = await app.evaluate(async () => {
    const { AssetPlayer, AudioEngine, bus, draft, record, rms, wait } = window.lab
    const music = await draft('loop.wav', 'music', { start_ms: 1000, end_ms: 5000, fade_out_ms: 30_000 })
    // The effect plays on another bus: here there is only the music
    const heard = async (seconds) => rms((await record(AudioEngine.bus.masterOutput, seconds))[0])
    await AssetPlayer.startLoop(music)
    await wait(900)
    const silent = { volume: 0, retrigger_mode: 'overlap' }
    const before = await heard(0.3)
    await AssetPlayer.fire(await draft('shot.wav', 'sfx', { ...silent, duck_ambient: 0 }))
    await wait(300)
    const untouched = await heard(0.3)
    await AssetPlayer.fire(await draft('shot.wav', 'sfx', silent))
    await wait(300)
    const ducked = await heard(0.3)
    AssetPlayer.stopLoop(music.id)
    await wait(300)
    AssetPlayer.stopAll()
    await wait(1000)
    return { before, untouched, ducked, stopped: await heard(0.3), bus: bus.ambientBus.gain.value }
  })
  isNear(levels.untouched / levels.before, 1, 0.01, 'without ducking')
  isNear(levels.ducked / levels.before, 0.15, 0.02, 'with ducking')
  assert.ok(levels.stopped < 1e-4, `still heard: ${levels.stopped}`)
})

test('what is saved reaches a loop that plays, without a hole', async (t) => {
  const results = await app.evaluate(async () => {
    const { AssetPlayer, bus, draft, record, pitch, dip, rms, step, wait } = window.lab
    const results = []
    for (const [kind, cut] of [['memory', { start_ms: 1000, end_ms: 5000 }], ['stream', {}]]) {
      const loop = await draft('loop.wav', 'ambience', cut)
      await AssetPlayer.startLoop(loop)
      await wait(900)
      let recording = record(bus.ambientBus, 1)
      await wait(300)
      AssetPlayer.applySound({ ...loop, filter_type: 'lowpass', filter_hz: 440 })
      const [filtered] = await recording
      recording = record(bus.ambientBus, 3)
      AssetPlayer.applySound({ ...loop, filter_type: 'lowpass', filter_hz: 16_000, pitch_semitones: 12 })
      const [faster] = await recording
      results.push({
        kind, dip: dip(filtered.subarray(0, 40_000)), step: step(filtered, 440).size, level: rms(filtered, 0.8) / rms(filtered, 0, 0.2),
        // 5 ms of a wave that goes away under another: a hole would be far lower
        crossfade: Math.min(...Array.from({ length: 100 }, (_, i) => rms(faster, i * 0.025, i * 0.025 + 0.025))),
        pitch: pitch(faster.subarray(2 * 48_000))
      })
      AssetPlayer.stopLoop(loop.id)
      await wait(1000)
    }
    return results
  })
  for (const { kind, step, level, crossfade, pitch } of results) {
    t.diagnostic(`${kind}: step ${step.toFixed(4)}, filtered to ${level.toFixed(2)}, lowest ${crossfade.toFixed(3)}, then ${pitch.toFixed(1)} Hz`)
    assert.ok(step < 0.05, `${kind}: a click`)
    // The cut itself is 3 dB down
    isNear(level, Math.SQRT1_2, 0.02, `${kind} after the filter`)
    assert.ok(crossfade > 0.05, `${kind}: a hole`)
    isNear(pitch, 880, 1, `${kind} pitch`)
  }
})

const slide = (name, value) => app.evaluate((name, value) => {
  const input = document.querySelector(`dialog[open] [data-sound="${name}"]`)
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}, name, value)
const saved = (title) => app.evaluate(async (title) => (await window.api.getAllAssets()).find((asset) => asset.title === title), title)
const isClosed = () => app.evaluate(() => !document.querySelector('dialog[open]'))
const previewed = () => app.evaluate(async () => {
  const { bus, record, pitch, rms } = window.lab
  const [left, right] = await record(bus.sfxBus, 0.4)
  return { pitch: pitch(left), left: rms(left), right: rms(right) }
})

test('the editor plays the draft as it changes, saves it, and gives it up', async () => {
  await app.evaluate(async (dir) => {
    await window.api.importAsset({ title: 'Sino', type: 'sfx', file_path: `${dir}/bell.wav` })
  }, (writeTone(join(dir, 'bell.wav'), { seconds: 30, frequency: FREQUENCY }), dir.replaceAll('\\', '/')))
  await app.reload()
  await app.evaluate(setUpLab, dir.replaceAll('\\', '/'))
  await app.click('Liber Azathoth')
  await app.click('Editar Sino')
  await app.waitForText('Arquivo: 0:30')
  await app.click('Ouvir')
  await waitFor(async () => (await previewed()).left > 0.1, 'the preview')
  assert.equal(await app.evaluate(() => document.querySelector('.sound-shaping').open), false)
  await app.evaluate(() => document.querySelector('.sound-shaping summary').click())

  await slide('pitch_semitones', 12)
  await slide('pan', 1)
  await sleep(200)
  const changed = await previewed()
  isNear(changed.pitch || 880, 880, 2, 'live pitch')
  assert.ok(changed.left < 1e-3 && changed.right > 0.3, `live pan: ${changed.left}, ${changed.right}`)
  await app.click('Rádio 1920')
  await app.click('Desligar')

  for (const [width, height] of [[800, 600], [1280, 720]]) {
    await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await sleep(300)
    const fits = await app.evaluate(() => {
      const modal = document.querySelector('dialog[open]')
      const page = document.scrollingElement
      return modal.scrollWidth <= modal.clientWidth && page.scrollHeight <= page.clientHeight && page.scrollWidth <= page.clientWidth
    })
    assert.ok(fits, `at ${width}x${height} something is wider than the editor, or the page scrolls`)
    if (process.env.E2E_SHOTS) {
      for (const [name, selector, block] of [['top', '.library-cut', 'start'], ['sound', '.sound-shaping', 'start'], ['end', '.sound-shaping-actions button', 'end']]) {
        await app.evaluate((selector, block) => document.querySelector(`dialog[open] ${selector}`).scrollIntoView({ block }), selector, block)
        await sleep(150)
        await app.screenshot(join(process.env.E2E_SHOTS, `sound-${name}-${width}.png`))
      }
    }
  }

  await app.click('Salvar')
  await waitFor(isClosed, 'the editor to close')
  const { pitch_semitones, pan, filter_type, filter_hz, retrigger_mode } = await saved('Sino')
  assert.deepEqual({ pitch_semitones, pan, filter_type, filter_hz, retrigger_mode },
    { pitch_semitones: 12, pan: 1, filter_type: 'bandpass', filter_hz: 1200, retrigger_mode: 'toggle' })

  // Customized, so the section opens by itself. Giving up leaves what was saved
  await app.click('Editar Sino')
  await app.waitForText('Personalizado')
  await app.click('Voltar ao original')
  await app.waitForText('Original')
  await app.click('Cancelar')
  await app.click('Descartar')
  await waitFor(isClosed, 'the editor to close')
  assert.equal((await saved('Sino')).filter_type, 'bandpass')
  assert.deepEqual(app.problems, [])
})
