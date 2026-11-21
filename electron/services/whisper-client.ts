/**
 * What runs in the phone. The page receives the source of this function, so it uses nothing
 * from outside itself but the browser, and says nothing about the sounds: a comment here is read by a player.
 *
 * Order of the sound: cues, compressor, a curve that never passes the ceiling, the volume of the phone.
 */
import type { createAcoustics as CreateAcoustics } from '../../src/shared/acoustics.js'
import type { PhoneFile } from './whisper-protocol.js'
import type { Synth } from './whisper-synth.js'

export interface WhisperClientTexts {
  title: string
  connect: string
  resume: string
  idle: string
  connecting: string
  connected: string
  reconnecting: string
  blocked: string
  unsupported: string
  revoked: string
}

export interface WhisperClientConfig {
  texts: WhisperClientTexts
  /** Close code of a link that is over. */
  revokedCode: number
}

export function runWhisperClient(
  config: WhisperClientConfig, createSynth: (context: BaseAudioContext) => Synth, createAcoustics: typeof CreateAcoustics
): void {
  const VOLUME_KEY = 'tenebrisona.volume'
  const FADE_S = 0.04
  const FILE_TIMEOUT_MS = 3800
  const EDGE_S = 0.005
  const CHECK_MS = 3000
  const SILENCE_MS = 8000
  const MAX_WAIT_MS = 5000
  const SEGMENT_S = 12
  /** Timers of a page that nobody sees may run a second late. */
  const AHEAD_S = 2.5

  type State = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'blocked' | 'unsupported' | 'revoked'
  type Message =
    | { type: 'name'; name: string }
    | { type: 'ping' }
    | { type: 'cue'; id: string; code?: string; seconds?: number; file?: PhoneFile }
    | { type: 'stop'; id: string }

  const acoustics = createAcoustics()
  const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
  const root = document.documentElement
  const button = byId<HTMLButtonElement>('connect')
  const stateText = byId('state')
  const slider = byId<HTMLInputElement>('volume')
  const volumeText = byId('volume-value')
  const token = location.pathname.split('/')[2]

  let context: AudioContext | null = null
  let output: GainNode
  let volumeGain: GainNode
  let synth: Synth
  let keeper: HTMLAudioElement | null = null
  let socket: WebSocket | null = null
  let isReady = false
  let isOver = false
  /** The player, or the phone in a call or without its headphones, paused the sound. */
  let isPaused = false
  let attempts = 0
  let retryTimer = 0
  let lastHeard = 0
  const playing = new Map<string, () => void>()

  const show = (state: State) => {
    if (root.dataset.state === state) return
    root.dataset.state = state
    stateText.textContent = config.texts[state]
    const asks = state === 'idle' || state === 'blocked'
    if (!asks && document.activeElement === button) stateText.focus()
    button.hidden = !asks
    button.textContent = state === 'blocked' ? config.texts.resume : config.texts.connect
  }
  const say = (message: object) => {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
  }

  const readVolume = () => {
    try {
      const saved = localStorage.getItem(VOLUME_KEY)
      const value = Number(saved)
      return saved !== null && value >= 0 && value <= 100 ? value : 60
    } catch {
      return 60
    }
  }
  const applyVolume = () => {
    const value = Number(slider.value)
    volumeText.textContent = value + '%'
    slider.style.setProperty('--fill', value + '%')
    if (context) volumeGain.gain.setTargetAtTime((value / 100) ** 2, context.currentTime, 0.02)
  }

  /**
   * Too low and too quiet to be heard, but not silent. A phone with the screen off only lets a page go on
   * while an audio element of some length plays something: pure silence, or a short loop, does not count.
   */
  const hum = () => {
    const rate = 8000
    const samples = rate * 10
    const size = samples * 2
    const bytes = new Uint8Array(44 + size)
    const view = new DataView(bytes.buffer)
    const text = (offset: number, value: string) => [...value].forEach((char, i) => view.setUint8(offset + i, char.charCodeAt(0)))
    text(0, 'RIFF')
    view.setUint32(4, 36 + size, true)
    text(8, 'WAVEfmt ')
    view.setUint32(16, 16, true)
    view.setUint16(20, 1, true)
    view.setUint16(22, 1, true)
    view.setUint32(24, rate, true)
    view.setUint32(28, rate * 2, true)
    view.setUint16(32, 2, true)
    view.setUint16(34, 16, true)
    text(36, 'data')
    view.setUint32(40, size, true)
    for (let i = 0; i < samples; i++) view.setInt16(44 + i * 2, Math.round(24 * Math.sin((2 * Math.PI * 20 * i) / rate)), true)
    let binary = ''
    for (const byte of bytes) binary += String.fromCharCode(byte)
    return 'data:audio/wav;base64,' + btoa(binary)
  }

  /** What the lock screen shows: only the name, as in the page. */
  const label = () => {
    if (!('mediaSession' in navigator) || !('MediaMetadata' in window)) return
    navigator.mediaSession.metadata = new MediaMetadata({ title: document.title, artist: config.texts.title })
  }

  const createOutput = () => {
    // Without it, an iPhone stops the sound with the screen, and with its silent switch
    const { audioSession } = navigator as Navigator & { audioSession?: { type: string } }
    if (audioSession) audioSession.type = 'playback'
    const created = new AudioContext({ latencyHint: 'balanced' })
    output = created.createGain()
    const compressor = created.createDynamicsCompressor()
    compressor.threshold.value = -14
    compressor.ratio.value = 12
    compressor.attack.value = 0.002
    compressor.release.value = 0.15
    const ceiling = created.createWaveShaper()
    ceiling.curve = Float32Array.from({ length: 2049 }, (_, i) => 0.8 * Math.tanh((i / 1024 - 1) * 1.2))
    volumeGain = created.createGain()
    volumeGain.gain.value = (Number(slider.value) / 100) ** 2
    output.connect(compressor).connect(ceiling).connect(volumeGain).connect(created.destination)
    const awake = created.createConstantSource()
    awake.offset.value = 0.00001
    awake.connect(created.destination)
    awake.start()
    synth = createSynth(created)
    keeper = new Audio(hum())
    keeper.loop = true
    keeper.setAttribute('playsinline', '')
    keeper.addEventListener('pause', pause)
    keeper.addEventListener('play', () => {
      if (isPaused) void start()
    })
    label()
    if ('mediaSession' in navigator) {
      navigator.mediaSession.setActionHandler('play', () => void start())
      navigator.mediaSession.setActionHandler('pause', () => keeper?.pause())
    }
    created.addEventListener('statechange', update)
    return created
  }

  const pause = () => {
    if (isOver) return
    isPaused = true
    void context?.suspend().catch(() => {})
    update()
  }

  const update = () => {
    if (isOver) return
    const isLoud = context?.state === 'running' && !isPaused
    const isLinked = socket?.readyState === WebSocket.OPEN
    if (isLinked && isLoud !== isReady) {
      isReady = isLoud
      if (!isLoud) for (const stop of [...playing.values()]) stop()
      say({ type: isLoud ? 'ready' : 'suspended' })
    }
    if (context && !isLoud) show('blocked')
    else if (isLinked) show('connected')
    else show(attempts > 0 ? 'reconnecting' : 'connecting')
  }

  const finish = () => {
    isOver = true
    clearTimeout(retryTimer)
    for (const stop of [...playing.values()]) stop()
    keeper?.pause()
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = null
    // The phone may rest now. The fades end first
    setTimeout(() => void context?.close().catch(() => {}), 200)
    show('revoked')
  }

  const track = (id: string, gain: GainNode, seconds: number, halt: (at: number) => void, close?: () => void) => {
    const active = context!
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
      const now = active.currentTime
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
    const active = context!
    const gain = active.createGain()
    const first = synth(code, gain, active.currentTime + 0.02, seconds && Math.min(seconds, SEGMENT_S))
    if (!first) return say({ type: 'failed', id })
    gain.connect(output)
    let last = first
    let next = 0
    const start = active.currentTime + 0.02
    const extend = (from: number) => {
      const left = (seconds ?? 0) - from
      if (left < 1) return
      next = window.setTimeout(() => {
        last = synth(code, gain, Math.max(active.currentTime, start + from), Math.min(left, SEGMENT_S)) ?? last
        extend(from + SEGMENT_S)
      }, (start + from - active.currentTime - AHEAD_S) * 1000)
    }
    extend(SEGMENT_S)
    track(id, gain, Math.max(first.duration, seconds ?? 0), (at) => {
      clearTimeout(next)
      last.stop(at)
    })
  }

  /** From the file to the output, with only the parts that it uses. */
  const shape = (active: AudioContext, file: PhoneFile, to: AudioNode) => {
    const input = active.createGain()
    input.gain.value = file.volume
    const set = (param: AudioParam, value: number) => { param.value = value }
    const machine = file.vintage > 0 ? acoustics.createMachine(active) : null
    const room = file.room > 0 ? acoustics.createRoom(active) : null
    machine?.set(file.vintage, set)
    room?.set(file.room, set)
    const single = (node: AudioNode) => ({ input: node, output: node })
    const filters = file.filterType === 'off' ? [] : file.filterQs.map((q) => {
      const filter = active.createBiquadFilter()
      filter.type = file.filterType as BiquadFilterType
      filter.frequency.value = file.filterHz
      filter.Q.value = q
      return single(filter)
    })
    const parts = [single(input), ...(machine ? [machine] : []), ...filters, ...(room ? [room] : [])]
    if (file.pan !== 0) {
      const panner = active.createStereoPanner()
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
    const { ticket, startMs, endMs, playbackRate } = file
    const active = context!
    const request = new AbortController()
    const timer = setTimeout(() => request.abort(), FILE_TIMEOUT_MS)
    playing.set(id, () => {
      playing.delete(id)
      request.abort()
    })
    try {
      const response = await fetch('/whisper-media/' + ticket, {
        headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', signal: request.signal
      })
      if (!response.ok) throw new Error(String(response.status))
      const audio = await active.decodeAudioData(await response.arrayBuffer())
      if (request.signal.aborted) throw new Error('late')
      const from = Math.min(startMs / 1000, audio.duration)
      const seconds = Math.min(endMs === null ? audio.duration : endMs / 1000, audio.duration) - from
      if (seconds <= 0) throw new Error('empty')
      const source = active.createBufferSource()
      source.buffer = audio
      source.playbackRate.value = playbackRate
      const gain = active.createGain()
      const envelope = active.createGain()
      const { input, tail, close } = shape(active, file, envelope)
      source.connect(input)
      envelope.connect(gain).connect(output)
      const heard = seconds / playbackRate + tail
      const at = active.currentTime + 0.02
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

  const receive = (message: Message) => {
    if (message.type === 'name') {
      byId('name').textContent = message.name
      document.title = message.name
      if (context) label()
    } else if (message.type === 'ping') say({ type: 'pong' })
    else if (message.type === 'stop') playing.get(message.id)?.()
    else if (message.type === 'cue') {
      if (!isReady) say({ type: 'failed', id: message.id })
      else if (message.file) void playFile(message.id, message.file, message.code, message.seconds)
      else playCode(message.id, message.code ?? '', message.seconds)
    }
  }

  const link = () => {
    clearTimeout(retryTimer)
    if (isOver || (socket && socket.readyState <= WebSocket.OPEN)) return
    const opened = new WebSocket('ws://' + location.host + location.pathname + '/ws')
    socket = opened
    isReady = false
    lastHeard = Date.now()
    opened.onopen = () => {
      attempts = 0
      lastHeard = Date.now()
      update()
    }
    opened.onmessage = ({ data }) => {
      lastHeard = Date.now()
      receive(JSON.parse(data as string) as Message)
    }
    opened.onclose = ({ code }) => {
      if (socket !== opened) return
      socket = null
      isReady = false
      for (const stop of [...playing.values()]) stop()
      if (code === config.revokedCode) finish()
      else void retry()
    }
    update()
  }

  const retry = async () => {
    attempts++
    update()
    const wait = Math.min(MAX_WAIT_MS, 500 * 2 ** (attempts - 1)) * (0.8 + Math.random() * 0.4)
    try {
      const page = await fetch(location.pathname, { cache: 'no-store', signal: AbortSignal.timeout(3000) })
      if (page.status === 404) return finish()
    } catch {
      // The network is away: the link may still be good
    }
    if (isOver || socket) return
    clearTimeout(retryTimer)
    retryTimer = window.setTimeout(link, wait)
  }

  const start = async () => {
    if (isOver) return
    context ??= createOutput()
    isPaused = false
    void keeper?.play().catch(() => {})
    // Some browsers never answer when they refuse
    await Promise.race([context.resume().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 400))])
    link()
    update()
  }

  setInterval(() => {
    if (isOver || !context) return
    // Such as after a call, when nobody touched pause
    if (context.state !== 'running' && !isPaused) void context.resume().catch(() => {})
    if (socket?.readyState !== WebSocket.OPEN || Date.now() - lastHeard <= SILENCE_MS) return
    const dead = socket
    socket = null
    isReady = false
    dead.close()
    for (const stop of [...playing.values()]) stop()
    void retry()
  }, CHECK_MS)

  const wake = () => {
    if (context && !isPaused) void start()
    else if (context) link()
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') wake()
  })
  document.addEventListener('resume', wake)
  window.addEventListener('online', () => {
    if (context) link()
  })

  button.addEventListener('click', () => void start())
  slider.value = String(readVolume())
  slider.addEventListener('input', () => {
    applyVolume()
    try {
      localStorage.setItem(VOLUME_KEY, slider.value)
    } catch {
      // Private browsing may refuse it
    }
  })
  applyVolume()
  if ('AudioContext' in window && 'WebSocket' in window) show('idle')
  else show('unsupported')
}
