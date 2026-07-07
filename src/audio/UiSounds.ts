import { AudioEngine } from './AudioEngine'
import { between, pick } from './sounds'

export type UiSound = 'press' | 'hover'

interface Click {
  seconds: number
  /** Peak in dB below full scale, from the softest to the loudest variation. */
  peakDb: readonly [number, number]
  /** How much of each material, before the peak is set. */
  paper: number
  brass: number
  body: number
}

const CLICKS: Record<UiSound, Click> = {
  press: { seconds: 0.04, peakDb: [-25.5, -22.5], paper: 0.7, brass: 0.5, body: 0.6 },
  hover: { seconds: 0.02, peakDb: [-38, -35], paper: 0.8, brass: 0.25, body: 0 }
}
// Frequency in Hz, level and decay in seconds. Uneven ratios are what makes it metal.
const BRASS: readonly [number, number, number][] = [
  [2130, 1, 0.006],
  [3470, 0.6, 0.0045],
  [5390, 0.35, 0.003]
]
const BODY_HZ = 310
const BODY_DECAY = 0.006
const PAPER_DECAY = 0.0035
const ATTACK = 0.0004
const VARIATIONS = 6
/** A sweep of the pointer over a list is not a rattle. */
const HOVER_GAP = 0.09
/** A button that moves under the pointer when pressed would answer twice. */
const HOVER_AFTER_PRESS = 0.15

/** A dry tap of brass on paper. The samples are made here, so the peak is exact and one node plays them. */
export function clickSamples(sound: UiSound, sampleRate: number, random: () => number = Math.random): Float32Array<ArrayBuffer> {
  const { seconds, peakDb, paper, brass, body } = CLICKS[sound]
  const samples = new Float32Array(Math.floor(seconds * sampleRate))
  const tuning = between(random, 0.94, 1.06)
  let lastNoise = 0
  let peak = 0
  for (let i = 0; i < samples.length; i++) {
    const time = i / sampleRate
    const noise = random() * 2 - 1
    // The difference takes the low end out, as in a dry sheet
    let sample = paper * 0.5 * (noise - lastNoise) * Math.exp(-time / PAPER_DECAY)
    lastNoise = noise
    for (const [frequency, level, decay] of BRASS) {
      sample += brass * level * Math.sin(2 * Math.PI * frequency * tuning * time) * Math.exp(-time / decay)
    }
    sample += body * Math.sin(2 * Math.PI * BODY_HZ * tuning * time) * Math.exp(-time / BODY_DECAY)
    // Both ends reach zero, so the click has no click of its own
    samples[i] = sample * Math.min(1, time / ATTACK) * (1 - i / (samples.length - 1)) ** 2
    peak = Math.max(peak, Math.abs(samples[i]))
  }
  const level = 10 ** (between(random, ...peakDb) / 20) / peak
  return samples.map((sample) => sample * level)
}

/** UiSounds — the small sounds of the controls of the menu. */
class UiSoundsClass {
  private static instance: UiSoundsClass
  private readonly variations = new Map<UiSound, AudioBuffer[]>()
  private last: AudioBuffer | null = null
  private quietUntil = 0

  private constructor() {}

  static getInstance(): UiSoundsClass {
    if (!UiSoundsClass.instance) {
      UiSoundsClass.instance = new UiSoundsClass()
    }
    return UiSoundsClass.instance
  }

  play(sound: UiSound): void {
    if (AudioEngine.ctx.state === 'running') {
      this.emit(sound)
    } else if (sound === 'press') {
      // Only a press is a gesture that can wake the context
      AudioEngine.resume().then(() => this.emit(sound), () => {})
    }
  }

  private emit(sound: UiSound): void {
    const now = AudioEngine.currentTime
    if (sound === 'hover' && now < this.quietUntil) return
    this.quietUntil = now + (sound === 'hover' ? HOVER_GAP : HOVER_AFTER_PRESS)
    const buffer = pick(Math.random, this.buffersOf(sound).filter((other) => other !== this.last))
    this.last = buffer
    const source = AudioEngine.createBufferSource(buffer)
    source.onended = () => source.disconnect()
    source.connect(AudioEngine.bus.sfxBus)
    source.start()
  }

  private buffersOf(sound: UiSound): AudioBuffer[] {
    let buffers = this.variations.get(sound)
    if (!buffers) {
      const { ctx } = AudioEngine
      buffers = Array.from({ length: VARIATIONS }, () => {
        const samples = clickSamples(sound, ctx.sampleRate)
        const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate)
        buffer.copyToChannel(samples, 0)
        return buffer
      })
      this.variations.set(sound, buffers)
    }
    return buffers
  }
}

export const UiSounds = UiSoundsClass.getInstance()

const UNAVAILABLE = ':disabled, [aria-disabled="true"], [inert]'

/** The part with sound that an event happened in, unless it is disabled. */
function soundingPart({ target }: Event): Element | null {
  if (!(target instanceof Element) || target.closest(UNAVAILABLE)) return null
  return target.closest('[data-ui-sound]')
}

/** Plays the sounds of everything marked with `data-ui-sound`, now or later. Returns how to stop. */
export function attachUiSounds(root: Document): () => void {
  const attached = new AbortController()
  // Before the handlers of the page, which may stop the event or remove the control
  const options = { capture: true, passive: true, signal: attached.signal }
  let pointer = { x: NaN, y: NaN }
  const hasMoved = ({ screenX: x, screenY: y }: PointerEvent) => {
    const moved = x !== pointer.x || y !== pointer.y
    pointer = { x, y }
    return moved
  }

  root.addEventListener('pointerdown', (event) => {
    hasMoved(event)
    if (event.isPrimary && event.button === 0 && soundingPart(event)) UiSounds.play('press')
  }, options)
  root.addEventListener('keydown', (event) => {
    if ((event.key === 'Enter' || event.key === ' ') && !event.repeat && soundingPart(event)) UiSounds.play('press')
  }, options)
  root.addEventListener('pointerover', (event) => {
    // A new screen under a still pointer is not a hover
    if (!hasMoved(event) || event.pointerType === 'touch') return
    const part = soundingPart(event)
    if (part && !part.contains(event.relatedTarget as Node | null)) UiSounds.play('hover')
  }, options)
  return () => attached.abort()
}
