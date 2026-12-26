/** What the suites of the loops share: files without a joint of their own, and a recorder that listens to the app. */
import { execFileSync, spawnSync } from 'node:child_process'
import { closeSync, openSync, writeSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Samples a second of the files. `prepareRecorder` changes it to what the app plays at (44,100 on many computers):
 * a signal that is not resampled has nothing of its own at a joint.
 */
export let RATE = 48_000
export const FREQUENCY = 440
export const LONG = 620 // over the limit of what is decoded
export const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0

/** Puts in the page `importTest`, `listen`, `listenPreview` and `measure`. Call it before the files are written. */
export async function prepareRecorder(app, dir) {
  RATE = await app.evaluate(async (dir) => {
    const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
    const { startSource } = await import('/src/audio/AssetSource.ts')
    await AudioEngine.resume()
    const { ctx } = AudioEngine
    const recorder = `registerProcessor('test-recorder', class extends AudioWorkletProcessor {
      constructor({ processorOptions: { length, skip } }) { super(); this.samples = new Float32Array(length); this.at = 0; this.skip = skip }
      process([[input]]) {
        // From the first sound: a slow start must not push the joint out of the recording
        this.isOn ||= input?.some((sample) => sample !== 0) ?? false
        if (!this.isOn) return true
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
    /** The same for the editor, whose sound goes to the ambient bus. It reads the file once for all the listens. */
    window.listenPreview = async (name, listens) => {
      const { AssetPreview } = await import('/src/audio/AssetPreview.ts')
      const asset = await window.importTest(name)
      await AssetPreview.open(asset, () => {})
      const heard = []
      for (const { cut, from, seconds } of listens) {
        const node = new AudioWorkletNode(ctx, 'test-recorder', { processorOptions: { length: seconds * ctx.sampleRate, skip: 0 } })
        const recorded = new Promise((resolve) => { node.port.onmessage = ({ data }) => resolve(data) })
        AudioEngine.bus.ambientBus.connect(node)
        node.connect(ctx.destination)
        await AssetPreview.play({ ...asset, ...cut }, from)
        heard.push(await recorded)
        AssetPreview.stop()
        // Its last fade must not be in the next one
        await new Promise((resolve) => setTimeout(resolve, 200))
        AudioEngine.bus.ambientBus.disconnect(node)
        node.disconnect()
      }
      AssetPreview.close()
      return heard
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
    return ctx.sampleRate
  }, dir.replaceAll('\\', '/'))
}

/** A 16-bit mono WAV, written in parts because the long ones do not fit well in one piece. */
export function writeWav(path, seconds, sampleAt, rate = RATE) {
  const frames = Math.round(seconds * rate)
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + frames * 2, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(rate, 24)
  header.writeUInt32LE(rate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(frames * 2, 40)
  const file = openSync(path, 'w')
  writeSync(file, header)
  for (let from = 0; from < frames; from += rate * 10) {
    const part = Int16Array.from({ length: Math.min(rate * 10, frames - from) }, (_, i) => sampleAt(from + i) * 32_767)
    writeSync(file, Buffer.from(part.buffer))
  }
  closeSync(file)
}
export const sineAt = (rate) => (i) => 0.5 * Math.sin((2 * Math.PI * FREQUENCY * i) / rate)
export const sine = (i) => sineAt(RATE)(i)
export const createNoise = () => {
  let seed = 7
  return () => {
    seed = (seed * 48_271) % 2_147_483_647
    return (seed / 2_147_483_647 - 0.5) * 0.8
  }
}
/** Each format of a signal that has no joint of its own when it goes around. */
export function writeFormats(dir, name, seconds, sampleAt, rate = RATE) {
  writeWav(join(dir, `${name}.wav`), seconds, sampleAt, rate)
  if (!hasFfmpeg) return [`${name}.wav`]
  const encode = (extension, ...codec) => {
    execFileSync('ffmpeg', ['-v', 'error', '-i', join(dir, `${name}.wav`), ...codec, join(dir, `${name}.${extension}`)])
    return `${name}.${extension}`
  }
  return [`${name}.wav`, encode('mp3', '-b:a', '192k'), encode('ogg', '-c:a', 'libvorbis', '-q:a', '6')]
}

/** The limit of a sine is under the step of its own wave; two samples of noise may be anywhere. */
export const hasJoint = ({ step, dip }, signal, limit = 0.05) => dip < -3 || (signal === 'sine' && step > limit)
export const describeJoint = ({ step, stepAt, dip, dipAt }) =>
  `step ${step.toFixed(4)} at ${stepAt.toFixed(2)} s, dip ${dip.toFixed(1)} dB at ${dipAt.toFixed(2)} s`
