import { AudioEngine } from './AudioEngine'
import splicerUrl from './loop-splicer.worklet.ts?worker&url'
import type { SplicerCommand, SplicerEvent } from './LoopSplicer'

/**
 * Two media elements wired to one splicer. Chromium never frees the node of a media element,
 * even with the element gone, so the slots are used again and there are only as many as
 * streams that played at once.
 */
export interface StreamSlot {
  elements: readonly [HTMLAudioElement, HTMLAudioElement]
  splicer: AudioWorkletNode
  /** Tells the events of this use from the late ones of the last. */
  run: number
}

const free: StreamSlot[] = []
let loading: Promise<void> | null = null

/** The audio thread changes when its first module loads, so this runs once, before any sound. */
export function loadSplicer(): Promise<void> {
  loading ??= AudioEngine.ctx.audioWorklet.addModule(splicerUrl).catch((error: unknown) => {
    loading = null
    throw error
  })
  return loading
}

export const command = (slot: StreamSlot, message: SplicerCommand) => slot.splicer.port.postMessage(message)

/** Call after `loadSplicer`. */
export function takeSlot(destination: AudioNode, onEvent: (event: SplicerEvent) => void): StreamSlot {
  const slot = free.pop() ?? createSlot()
  slot.run++
  slot.splicer.port.onmessage = ({ data }: MessageEvent<SplicerEvent>) => {
    if (data.run === slot.run) onEvent(data)
  }
  command(slot, { type: 'reset', run: slot.run })
  slot.splicer.connect(destination)
  return slot
}

export function returnSlot(slot: StreamSlot): void {
  slot.splicer.port.onmessage = null
  slot.splicer.disconnect()
  command(slot, { type: 'reset', run: slot.run })
  slot.elements.forEach(releaseMedia)
  free.push(slot)
}

export function releaseMedia(element: HTMLAudioElement): void {
  element.pause()
  element.removeAttribute('src')
  element.load()
}

function createSlot(): StreamSlot {
  const { ctx } = AudioEngine
  const splicer = new AudioWorkletNode(ctx, 'loop-splicer', {
    numberOfInputs: 2,
    outputChannelCount: [2],
    channelCount: 2,
    channelCountMode: 'explicit'
  })
  const createElement = (input: number) => {
    const element = new Audio()
    element.crossOrigin = 'anonymous'
    element.preload = 'auto'
    ctx.createMediaElementSource(element).connect(splicer, 0, input)
    return element
  }
  return { elements: [createElement(0), createElement(1)], splicer, run: 0 }
}
