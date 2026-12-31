/**
 * What runs in the phone. The page receives the source of this function, so it uses nothing
 * from outside itself but the browser, and says nothing about the sounds: a comment here is read by a player.
 *
 * Order of the sound: the player of the cues, the volume of the phone.
 */
import type { createAcoustics as CreateAcoustics } from '../../src/shared/acoustics.js'
import type { createOmens as CreateOmens, Outlines } from './whisper-omens.js'
import type { BookArt, createBook as CreateBook } from './whisper-book.js'
import type { TomeTexts, createTomePage as CreateTomePage } from './whisper-tome.js'
import type { createWhisperPlayer as CreateWhisperPlayer, WhisperPlayer } from './whisper-player.js'
import type { ToPhone } from './whisper-protocol.js'
import type { createSynth as CreateSynth } from './whisper-synth.js'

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
  tome: TomeTexts
  /** Close code of a link that is over. */
  revokedCode: number
  /** The picture of each bout, for `createOmens`. */
  omens: readonly string[]
  /** The outlines that some of them use. */
  figures: Outlines
  /** What the closed book is made of. */
  book: BookArt
}

export function runWhisperClient(
  config: WhisperClientConfig, createPlayer: typeof CreateWhisperPlayer, createSynth: typeof CreateSynth, createAcoustics: typeof CreateAcoustics,
  createTomePage: typeof CreateTomePage,
  createOmens: typeof CreateOmens,
  createBook: typeof CreateBook
): void {
  const VOLUME_KEY = 'tenebrisona.volume'
  const FILE_TIMEOUT_MS = 3800
  const CHECK_MS = 3000
  const SILENCE_MS = 8000
  const MAX_WAIT_MS = 5000

  type State = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'blocked' | 'unsupported' | 'revoked'

  const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
  const root = document.documentElement
  const button = byId<HTMLButtonElement>('connect')
  const stateText = byId('state')
  const slider = byId<HTMLInputElement>('volume')
  const volumeText = byId('volume-value')
  const token = location.pathname.split('/')[2]

  let context: AudioContext | null = null
  let volumeGain: GainNode
  let player: WhisperPlayer | null = null
  let keeper: HTMLAudioElement | null = null
  let socket: WebSocket | null = null
  let isReady = false
  let isOver = false
  /** The player, or the phone in a call or without its headphones, paused the sound. */
  let isPaused = false
  let attempts = 0
  let retryTimer = 0
  let lastHeard = 0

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
    if (socket?.readyState !== WebSocket.OPEN) return false
    socket.send(JSON.stringify(message))
    return true
  }
  const tome = createTomePage(config.tome, say, createOmens, config.omens, config.figures, createBook(config.book))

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
    volumeGain = created.createGain()
    volumeGain.gain.value = (Number(slider.value) / 100) ** 2
    volumeGain.connect(created.destination)
    const awake = created.createConstantSource()
    awake.offset.value = 0.00001
    awake.connect(created.destination)
    awake.start()
    player = createPlayer(created, volumeGain, { createSynth, createAcoustics }, {
      say, timeoutMs: FILE_TIMEOUT_MS,
      load: async ({ ticket }, signal) => {
        const response = await fetch('/whisper-media/' + ticket, { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', signal })
        if (!response.ok) throw new Error(String(response.status))
        return response.arrayBuffer()
      }
    })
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
      if (!isLoud) player?.stopAll()
      say({ type: isLoud ? 'ready' : 'suspended' })
    }
    if (isLinked) tome.open()
    if (context && !isLoud) show('blocked')
    else if (isLinked) show('connected')
    else show(attempts > 0 ? 'reconnecting' : 'connecting')
  }

  const finish = () => {
    isOver = true
    clearTimeout(retryTimer)
    player?.stopAll()
    keeper?.pause()
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = null
    // The phone may rest now. The fades end first
    setTimeout(() => void context?.close().catch(() => {}), 200)
    show('revoked')
    tome.close()
  }

  const receive = (message: ToPhone) => {
    if (message.type === 'name') {
      for (const name of [byId('name'), byId('plate')]) name.textContent = message.name
      document.title = message.name
      if (context) label()
    } else if (message.type === 'sheet') tome.showSheet(message.sheet)
    else if (message.type === 'letter') tome.showLetter(message.id, message.text)
    else if (message.type === 'answer') tome.answer(message.id, message.isAccepted)
    else if (message.type === 'ping') say({ type: 'pong' })
    else if (message.type === 'stop') player?.stop(message.id)
    else if (message.type === 'cue') {
      if (isReady && player) player.play(message)
      else say({ type: 'failed', id: message.id })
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
      receive(JSON.parse(data as string) as ToPhone)
    }
    opened.onclose = ({ code }) => {
      if (socket !== opened) return
      socket = null
      isReady = false
      player?.stopAll()
      tome.drop()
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
    tome.drop()
    player?.stopAll()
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
