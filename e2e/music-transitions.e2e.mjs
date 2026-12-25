/** Changes of music in the real app: when the new one comes in, how loud the two are, and what the veil lets through. */
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { createDataDir, launchApp, removeDir, startVite } from './driver.mjs'
import { RATE, writeWav } from './loop-recorder.mjs'

/** Two notes for each music: one that the veil lets through and one that it takes away. */
const OLD = { low: 110, high: 3000 }
const NEW = { low: 165, high: 4000 }
const toneOf = ({ low, high }) => (i) => 0.12 * (Math.sin((2 * Math.PI * low * i) / RATE) + Math.sin((2 * Math.PI * high * i) / RATE))
const BPM = 100
const BEAT = 60 / BPM

let dir, vite, app
before(async () => {
  dir = createDataDir()
  vite = await startVite()
  writeWav(join(dir, 'old.wav'), 60, toneOf(OLD))
  writeWav(join(dir, 'new.wav'), 60, toneOf(NEW))
  writeWav(join(dir, 'short.wav'), 9.6, toneOf(OLD))
  app = await launchApp(join(dir, 'data'))
  await app.evaluate(async (dir) => {
    const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
    await AudioEngine.resume()
    const { ctx } = AudioEngine
    const recorder = `registerProcessor('change-recorder', class extends AudioWorkletProcessor {
      constructor({ processorOptions: { length } }) { super(); this.samples = new Float32Array(length); this.from = currentFrame }
      process([[input]]) {
        const at = currentFrame - this.from
        if (at >= this.samples.length) {
          // It may be asked again before it is gone
          if (!this.isOver) this.port.postMessage({ samples: this.samples, from: this.from / sampleRate })
          this.isOver = true
          return false
        }
        if (input) this.samples.set(input.subarray(0, this.samples.length - at), at)
        return true
      }
    })`
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([recorder], { type: 'text/javascript' })))
    window.importMusic = async (name, change) => {
      const { asset } = await window.api.importAsset({ title: `${name} ${Math.random()}`, type: 'music', file_path: `${dir}/${name}.wav` })
      return { ...asset, bpm: null, key: null, ...change }
    }
    window.sleep = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000))
    /** Records the ambient bus from now on. */
    window.record = (seconds) => {
      const node = new AudioWorkletNode(ctx, 'change-recorder', { processorOptions: { length: seconds * ctx.sampleRate } })
      AudioEngine.bus.ambientBus.connect(node)
      node.connect(ctx.destination)
      return new Promise((resolve) => {
        node.port.onmessage = ({ data }) => {
          AudioEngine.bus.ambientBus.disconnect(node)
          node.disconnect()
          resolve({ ...data, rate: ctx.sampleRate, lost: lostBlock(data.samples) })
        }
      })
    }
    /**
     * A busy test machine sometimes loses one block of the whole bus, also far from any change. It is told by
     * its size and by being exactly zero with sound around it. More than one is a failure.
     */
    const lostBlock = (samples) => {
      const lost = []
      let run = 0
      for (let i = samples.findIndex((sample) => sample !== 0); i > 0 && i < samples.length; i++) {
        if (samples[i] === 0) run++
        else {
          if (run >= 64) lost.push({ from: i - run, to: i })
          run = 0
        }
      }
      if (lost.length > 1 || lost.some(({ from, to }) => to - from > 129)) throw new Error(`holes in the sound: ${JSON.stringify(lost)}`)
      return lost[0] ?? { from: -1, to: -1 }
    }
    /** How loud each note is in each piece of `size` seconds, against its level in the file. */
    window.follow = ({ samples, lost }, notes, size = 0.05) => {
      const length = Math.round(size * ctx.sampleRate)
      const levels = notes.map(() => [])
      for (let at = 0; at + length <= samples.length; at += length) {
        notes.forEach((note, n) => {
          let [re, im, total] = [0, 0, 0]
          for (let i = at; i < at + length; i++) {
            if (i >= lost.from && i < lost.to) continue
            const turn = (2 * Math.PI * note * i) / ctx.sampleRate
            // A window, for one note not to be heard in another
            const weight = 1 - Math.cos((2 * Math.PI * (i - at)) / length)
            total += weight
            re += samples[i] * weight * Math.cos(turn)
            im += samples[i] * weight * Math.sin(turn)
          }
          levels[n].push((2 * Math.hypot(re, im)) / total / 0.12)
        })
      }
      return levels
    }
    /** The largest step from one sample to the next, and its time. */
    window.steepest = ({ samples, lost }) => {
      let at = 1
      for (let i = 2; i < samples.length; i++) if (i !== lost.from && i !== lost.to && Math.abs(samples[i] - samples[i - 1]) > Math.abs(samples[at] - samples[at - 1])) at = i
      return { step: Math.abs(samples[at] - samples[at - 1]), at: at / ctx.sampleRate }
    }
  }, dir.replaceAll('\\', '/'))
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

/** Plays the old music, asks for the new one at `askAt`, and records both. The old one starts with the file. */
const change = (oldChange, newChange, options = {}) => app.evaluate(async (oldChange, newChange, { askAt, fade, seconds, stopAfter }, notes) => {
  const { AssetPlayer } = await import('/src/audio/AssetPlayer.ts')
  const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
  const [old, next] = [await window.importMusic('old', oldChange), await window.importMusic('new', newChange)]
  const recorded = window.record(seconds)
  await AssetPlayer.startLoop(old)
  await window.sleep(askAt)
  const askedAt = AudioEngine.currentTime
  const heard = AssetPlayer.startLoop(next, { fade })
  let stoppedAt = 0
  if (stopAfter !== undefined) {
    await window.sleep(stopAfter)
    stoppedAt = AudioEngine.currentTime
    AssetPlayer.stopAll()
  }
  await heard
  const recording = await recorded
  const levels = window.follow(recording, notes)
  AssetPlayer.stopAll()
  await window.sleep(0.3)
  const first = recording.samples.findIndex((sample) => sample !== 0) / AudioEngine.ctx.sampleRate
  let last = recording.samples.length - 1
  while (last > 0 && Math.abs(recording.samples[last]) < 1e-4) last--
  return {
    levels, steepest: window.steepest(recording), startedAt: first, askedAt: askedAt - recording.from,
    stoppedAt: stoppedAt - recording.from, lastSound: last / AudioEngine.ctx.sampleRate
  }
}, oldChange, newChange, options, [OLD.low, OLD.high, NEW.low, NEW.high])

/** Where the level of a rise begins, from two points of its sine. */
function startOfRise(levels, seconds) {
  const at = levels.findIndex((level) => level > 0.5)
  const progress = (2 / Math.PI) * Math.asin(Math.min(1, levels[at]))
  return (at + 0.5) * 0.05 - progress * seconds
}
/** No sample can step more than the four notes together. */
const LARGEST_STEP = 0.12 * ((2 * Math.PI) / RATE) * (OLD.low + OLD.high + NEW.low + NEW.high) * 1.05

for (const [name, cut] of [['a stream', {}], ['a sound from memory', { start_ms: 0, end_ms: 50_000 }]]) {
  test(`${name} comes in on a beat, with the loudness of one music and no click`, async (t) => {
    const music = { ...cut, bpm: BPM, key: 'Am', time_signature: '4/4' }
    const { levels: [oldLow, oldHigh, newLow, newHigh], steepest, startedAt, askedAt } =
      await change(music, { ...music, key: 'C' }, { askAt: 2.9, fade: 2, seconds: 8 })
    const start = startOfRise(newHigh, 2)
    const beats = (start - startedAt) / BEAT
    t.diagnostic(`asked at ${askedAt.toFixed(2)} s, in at ${start.toFixed(3)} s: beat ${beats.toFixed(3)}`)
    assert.ok(Math.abs(beats - Math.round(beats)) * BEAT < 0.04, `off the beat: ${beats}`)
    assert.ok(start - askedAt <= 1.3, 'waited too long')
    const powers = oldHigh.map((level, i) => level ** 2 + newHigh[i] ** 2).slice(Math.ceil((startedAt + 0.7) / 0.05), -2)
    const lows = oldLow.map((level, i) => level ** 2 + newLow[i] ** 2).slice(Math.ceil((startedAt + 0.7) / 0.05), -2)
    for (const [note, all] of [['high', powers], ['low', lows]]) {
      const range = [Math.min(...all), Math.max(...all)].map((power) => 10 * Math.log10(power))
      t.diagnostic(`${note}: from ${range[0].toFixed(2)} to ${range[1].toFixed(2)} dB`)
      assert.ok(range[0] > -0.4 && range[1] < 0.4, `the loudness of the ${note} notes moves: ${range}`)
    }
    t.diagnostic(`steepest: ${steepest.step.toFixed(4)} of ${LARGEST_STEP.toFixed(4)}, ${(steepest.at - startedAt).toFixed(3)} s after the first sound`)
    assert.ok(steepest.step < LARGEST_STEP, `a click: ${steepest.step}`)
  })
}

test('two keys that clash never have their high notes together, and the room is never silent', async (t) => {
  const { levels: [oldLow, oldHigh, newLow, newHigh], steepest, startedAt } =
    await change({ key: 'Cm' }, { key: 'F#m' }, { askAt: 1.5, fade: 3, seconds: 7 })
  const together = Math.max(...oldHigh.map((level, i) => Math.min(level, newHigh[i])))
  const from = Math.ceil((startedAt + 0.7) / 0.05)
  const quietest = Math.min(...oldLow.slice(from, -2).map((level, i) => level ** 2 + newLow[from + i] ** 2))
  t.diagnostic(`high notes together: ${(20 * Math.log10(together)).toFixed(1)} dB; quietest: ${(10 * Math.log10(quietest)).toFixed(1)} dB`)
  assert.ok(together < 0.05, `both are bright: ${together}`)
  assert.ok(10 * Math.log10(quietest) > -4, `a hole: ${quietest}`)
  // The new one is whole at the end, and nothing is left of the old one
  assert.ok(newHigh.at(-3) > 0.97, `still closed: ${newHigh.at(-3)}`)
  assert.ok(oldHigh.at(-3) < 0.01, `still there: ${oldHigh.at(-3)}`)
  t.diagnostic(`steepest: ${steepest.step.toFixed(4)} of ${LARGEST_STEP.toFixed(4)}, ${(steepest.at - startedAt).toFixed(3)} s after the first sound`)
  assert.ok(steepest.step < LARGEST_STEP, `a click: ${steepest.step}`)
})

for (const [when, stopAfter] of [['while the new one waits for its beat', 0.25], ['in the middle of the change', 1.6]]) {
  test(`"stop everything" is silent in 50 ms ${when}`, async (t) => {
    const { stoppedAt, lastSound } = await change({ bpm: BPM, key: 'Cm' }, { key: 'F#m' }, { askAt: 2.55, seconds: 6, stopAfter })
    t.diagnostic(`silent after ${((lastSound - stoppedAt) * 1000).toFixed(0)} ms`)
    // The clock of the page may be one or two blocks of the device behind
    assert.ok(lastSound - stoppedAt < 0.05 + 0.03)
  })
}

test('a track of a playlist comes in before the one before is over', async (t) => {
  const { levels: [oldLow, , newLow], startedAt, log } = await app.evaluate(async (bpm, notes) => {
    const { PlaylistPlayer } = await import('/src/audio/PlaylistPlayer.ts')
    const assets = [await window.importMusic('short', { bpm, key: 'Am' }), await window.importMusic('new', { bpm, key: 'Am' })]
    const log = []
    const playlist = { id: 1, name: 'Noite', mode: 'oneshot', crossfadeMs: 3000, tracks: assets.map((asset, i) => ({ itemId: i + 1, asset })) }
    const recorded = window.record(13)
    PlaylistPlayer.play({ read: () => playlist, onTrack: ({ id }) => log.push(assets.findIndex((asset) => asset.id === id)) })
    const recording = await recorded
    PlaylistPlayer.stop()
    await window.sleep(0.3)
    return { levels: window.follow(recording, notes), startedAt: recording.samples.findIndex((sample) => sample !== 0) / recording.rate, log }
  }, BPM, [OLD.low, OLD.high, NEW.low, NEW.high])
  assert.deepEqual(log, [0, 1])
  // The file has 4 bars of 2.4 s, and one of them is the closest to 3 s
  const start = startOfRise(newLow, 2.4)
  t.diagnostic(`the second track is in ${(start - startedAt).toFixed(3)} s after the first`)
  assert.ok(Math.abs(start - startedAt - 7.2) < 0.05)
  const powers = oldLow.map((level, i) => level ** 2 + newLow[i] ** 2).slice(Math.ceil((startedAt + 1) / 0.05), -2)
  const lowest = 10 * Math.log10(Math.min(...powers))
  t.diagnostic(`quietest moment: ${lowest.toFixed(2)} dB`)
  assert.ok(lowest > -0.6)
})
