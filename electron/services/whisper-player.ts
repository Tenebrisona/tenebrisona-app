/**
 * What plays the cues in the browser of a player: the page of the phone, and the module of Foundry VTT.
 * Both receive the source of this function, so it uses nothing from outside itself but the browser, and
 * says nothing about the sounds: a comment here is read by a player.
 *
 * Order of the sound: cues, compressor, a curve that never passes the ceiling, the destination.
 */
import type { createAcoustics as CreateAcoustics } from '../../src/shared/acoustics.js'
import type { FromPhone, PhoneFile } from './whisper-protocol.js'
import type { createSynth as CreateSynth } from './whisper-synth.js'

export interface PlayerCue {
  id: string
  /** What takes the place of a file that cannot be read, when there is one. */
  code?: string
  seconds?: number
  file?: PhoneFile
}

export interface WhisperPlayer {
  /** Says `ack` when it starts, and then `ended`; or `failed`. */
  play: (cue: PlayerCue) => void
  stop: (id: string) => void
  stopAll: () => void
}

interface PlayerOptions {
  say: (message: Extract<FromPhone, { id: string }>) => void
  /** The bytes of the file. Rejects when they do not come. */
  load: (file: PhoneFile, signal: AbortSignal) => Promise<ArrayBuffer>
  timeoutMs: number
}

export function createWhisperPlayer(
  context: AudioContext, destination: AudioNode,
  { createSynth, createAcoustics }: { createSynth: typeof CreateSynth; createAcoustics: typeof CreateAcoustics },
  { say, load, timeoutMs }: PlayerOptions
): WhisperPlayer {
  const FADE_S = 0.04
  const EDGE_S = 0.005
  const SEGMENT_S = 12
  /** Timers of a page that nobody sees may run a second late. */
  const AHEAD_S = 2.5

  const acoustics = createAcoustics()
  const synth = createSynth(context)
  const playing = new Map<string, () => void>()

  const output = context.createGain()
  const compressor = context.createDynamicsCompressor()
  compressor.threshold.value = -14
  compressor.ratio.value = 12
  compressor.attack.value = 0.002
  compressor.release.value = 0.15
  const ceiling = context.createWaveShaper()
  ceiling.curve = Float32Array.from({ length: 2049 }, (_, i) => 0.8 * Math.tanh((i / 1024 - 1) * 1.2))
  output.connect(compressor).connect(ceiling).connect(destination)

  const track = (id: string, gain: GainNode, seconds: number, halt: (at: number) => void, close?: () => void) => {
    const release = () => {
      playing.delete(id)
      clearTimeout(timer)
    }
    const timer = setTimeout(() => {
      release()
      gain.disconnect()
      close?.()
      say({ type: 'ended', id })
    }, seconds * 1000 + 60)
    playing.set(id, () => {
      release()
      const now = context.currentTime
      gain.gain.cancelScheduledValues(now)
      gain.gain.setValueAtTime(gain.gain.value, now)
      gain.gain.linearRampToValueAtTime(0, now + FADE_S)
      halt(now + FADE_S)
      setTimeout(() => {
        gain.disconnect()
        close?.()
      }, FADE_S * 1000 + 100)
    })
    say({ type: 'ack', id })
  }

  const playCode = (id: string, code: string, seconds?: number) => {
    const gain = context.createGain()
    const first = synth(code, gain, context.currentTime + 0.02, seconds && Math.min(seconds, SEGMENT_S))
    if (!first) return say({ type: 'failed', id })
    gain.connect(output)
    let last = first
    let next: ReturnType<typeof setTimeout> | undefined
    const start = context.currentTime + 0.02
    const extend = (from: number) => {
      const left = (seconds ?? 0) - from
      if (left < 1) return
      next = setTimeout(() => {
        last = synth(code, gain, Math.max(context.currentTime, start + from), Math.min(left, SEGMENT_S)) ?? last
        extend(from + SEGMENT_S)
      }, (start + from - context.currentTime - AHEAD_S) * 1000)
    }
    extend(SEGMENT_S)
    track(id, gain, Math.max(first.duration, seconds ?? 0), (at) => {
      clearTimeout(next)
      last.stop(at)
    })
  }

  /** From the file to the output, with only the parts that it uses. */
  const shape = (file: PhoneFile, to: AudioNode) => {
    const input = context.createGain()
    input.gain.value = file.volume
    const set = (param: AudioParam, value: number) => { param.value = value }
    const machine = file.vintage > 0 ? acoustics.createMachine(context) : null
    const room = file.room > 0 ? acoustics.createRoom(context) : null
    machine?.set(file.vintage, set)
    room?.set(file.room, set)
    const single = (node: AudioNode) => ({ input: node, output: node })
    const filters = file.filterType === 'off' ? [] : file.filterQs.map((q) => {
      const filter = context.createBiquadFilter()
      filter.type = file.filterType as BiquadFilterType
      filter.frequency.value = file.filterHz
      filter.Q.value = q
      return single(filter)
    })
    const parts = [single(input), ...(machine ? [machine] : []), ...filters, ...(room ? [room] : [])]
    if (file.pan !== 0) {
      const panner = context.createStereoPanner()
      panner.channelCount = 2
      panner.channelCountMode = 'explicit'
      panner.pan.value = file.pan
      parts.push(single(panner))
    }
    parts.reduce((last, part) => {
      last.output.connect(part.input)
      return part
    }).output.connect(to)
    return {
      input,
      tail: room ? acoustics.ROOM_SECONDS : 0,
      close: () => {
        machine?.close()
        room?.close()
      }
    }
  }

  /** Up from silence and down to it. Fades longer than the sound meet in the middle. */
  const fade = ({ gain }: GainNode, at: number, seconds: number, file: PhoneFile, tail: number) => {
    const rise = Math.max(file.fadeInMs / 1000, file.startMs > 0 ? EDGE_S : 0)
    const fall = Math.max(file.fadeOutMs / 1000, Math.min(1, tail / 2), file.endMs === null ? 0 : EDGE_S)
    const scale = Math.min(1, seconds / (rise + fall || 1))
    if (rise > 0) {
      gain.setValueAtTime(0, at)
      gain.linearRampToValueAtTime(1, at + rise * scale)
    }
    if (fall > 0) {
      gain.setValueAtTime(1, at + seconds - fall * scale)
      gain.linearRampToValueAtTime(0, at + seconds)
    }
  }

  const playFile = async (id: string, file: PhoneFile, code?: string, codeSeconds?: number) => {
    const { startMs, endMs, playbackRate } = file
    const request = new AbortController()
    const timer = setTimeout(() => request.abort(), timeoutMs)
    playing.set(id, () => {
      playing.delete(id)
      request.abort()
    })
    try {
      const audio = await context.decodeAudioData(await load(file, request.signal))
      if (request.signal.aborted) throw new Error('late')
      const from = Math.min(startMs / 1000, audio.duration)
      const seconds = Math.min(endMs === null ? audio.duration : endMs / 1000, audio.duration) - from
      if (seconds <= 0) throw new Error('empty')
      const source = context.createBufferSource()
      source.buffer = audio
      source.playbackRate.value = playbackRate
      const gain = context.createGain()
      const envelope = context.createGain()
      const { input, tail, close } = shape(file, envelope)
      source.connect(input)
      envelope.connect(gain).connect(output)
      const heard = seconds / playbackRate + tail
      const at = context.currentTime + 0.02
      fade(envelope, at, heard, file, tail)
      source.start(at, from, seconds)
      track(id, gain, heard + 0.02, (at) => source.stop(at), close)
    } catch {
      // Stopped meanwhile: nothing takes its place
      const isWanted = playing.delete(id)
      if (isWanted && code) playCode(id, code, codeSeconds)
      else say({ type: 'failed', id })
    } finally {
      clearTimeout(timer)
    }
  }

  return {
    play: ({ id, code, seconds, file }) => {
      if (file) void playFile(id, file, code, seconds)
      else playCode(id, code ?? '', seconds)
    },
    stop: (id) => playing.get(id)?.(),
    stopAll: () => {
      for (const stop of [...playing.values()]) stop()
    }
  }
}
