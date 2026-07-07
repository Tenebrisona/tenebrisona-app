import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { loadAudio, settle, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
import { FakeBufferSource } from './testing/fake-audio-context'

/** A page with one button inside one marked part. */
class FakeElement {
  isDisabled = false
  isMarked = true
  closest(selector: string): FakeElement | null {
    if (selector === '[data-ui-sound]') return this.isMarked ? this : null
    return this.isDisabled ? this : null
  }
  contains(other: unknown): boolean {
    return other === this
  }
}

type Listener = (event: object) => void
class FakeDocument {
  readonly listeners = new Map<string, Listener>()
  addEventListener(type: string, listener: Listener, { signal }: { signal: AbortSignal }): void {
    this.listeners.set(type, listener)
    signal.addEventListener('abort', () => this.listeners.delete(type))
  }
}

let audio: LoadedAudio
let page: FakeDocument
let button: FakeElement
let connect: typeof import('./useMenuAudio').connectMenuAudio
let store: typeof import('../state/menu.store').useMenuStore
let setWanted: ReturnType<typeof vi.spyOn>
let x = 0

beforeEach(async () => {
  audio = await loadAudio()
  page = new FakeDocument()
  button = new FakeElement()
  vi.stubGlobal('window', Object.assign(new EventTarget(), { api: { hasMenuMusic: async () => false } }))
  vi.stubGlobal('document', page)
  vi.stubGlobal('Element', FakeElement)
  connect = (await import('./useMenuAudio')).connectMenuAudio
  store = (await import('../state/menu.store')).useMenuStore
  store.setState({ isLoaded: true })
  setWanted = vi.spyOn((await import('./MenuMusic')).MenuMusic, 'setWanted')
})
afterEach(unloadAudio)

const sent = (type: string, event: object = {}) => page.listeners.get(type)?.({ target: button, ...event })
const press = (event: object = {}) => sent('pointerdown', { isPrimary: true, button: 0, screenX: x, screenY: 0, ...event })
const hover = (event: object = {}) => sent('pointerover', { pointerType: 'mouse', relatedTarget: null, screenX: ++x, screenY: 0, ...event })
const key = (event: object) => sent('keydown', { repeat: false, ...event })
const played = () => audio.ctx.nodes.filter((node) => node instanceof FakeBufferSource).length
const HERE = { isWanted: true, isLive: false }

it('wants the music only here, out of Ao Vivo, with the settings read and the music on', () => {
  const wanted = (options: Parameters<typeof connect>[0]) => {
    connect(options)()
    return setWanted.mock.lastCall?.[0]
  }
  expect(wanted(HERE)).toBe(true)
  expect(wanted({ isWanted: false, isLive: false })).toBe(false)
  expect(wanted({ isWanted: true, isLive: true })).toBe(false)
  store.setState({ isLoaded: false })
  expect(wanted(HERE)).toBe(false)
  store.setState({ isLoaded: true, menuMusicEnabled: false })
  expect(wanted(HERE)).toBe(false)
})

it('follows the settings until it is disconnected', async () => {
  const setVolume = vi.spyOn((await import('./MenuMusic')).MenuMusic, 'setVolume')
  const disconnect = connect(HERE)
  store.setState({ menuMusicVolume: 0.3 })
  expect(setVolume).toHaveBeenLastCalledWith(0.3)
  store.setState({ menuMusicEnabled: false })
  expect(setWanted).toHaveBeenLastCalledWith(false)
  disconnect()
  store.setState({ menuMusicEnabled: true })
  expect(setWanted).toHaveBeenLastCalledWith(false)
  expect(page.listeners.size).toBe(0)
})

it('answers the main button, Enter and Space, on what is marked and enabled', () => {
  connect(HERE)
  press()
  key({ key: 'Enter' })
  key({ key: ' ' })
  expect(played()).toBe(3)
  press({ button: 2 })
  press({ isPrimary: false })
  key({ key: 'a' })
  key({ key: 'Enter', repeat: true })
  press({ target: null })
  button.isDisabled = true
  press()
  hover()
  button.isDisabled = false
  button.isMarked = false
  press()
  expect(played()).toBe(3)
})

it('hovers once on the way in, not too often, and not when the screen changes under the pointer', () => {
  connect(HERE)
  hover()
  hover({ relatedTarget: button })
  expect(played()).toBe(1)
  hover()
  expect(played()).toBe(1)
  audio.advance(0.1)
  hover()
  expect(played()).toBe(2)
  press()
  audio.advance(1)
  hover({ screenX: x })
  expect(played()).toBe(3)
  hover({ pointerType: 'touch' })
  expect(played()).toBe(3)
})

it.each([
  ['with the sounds off', { uiSoundsEnabled: false }, HERE],
  ['before the settings are read', { isLoaded: false }, HERE],
  ['in Ao Vivo', {}, { isWanted: true, isLive: true }]
])('is silent %s', async (_, settings, options) => {
  store.setState(settings)
  connect(options)
  press()
  hover()
  key({ key: 'Enter' })
  await settle()
  expect(played()).toBe(0)
  expect(page.listeners.size).toBe(0)
})

it('turns the clicks off and on with the setting', () => {
  connect(HERE)
  store.setState({ uiSoundsEnabled: false })
  press()
  expect(played()).toBe(0)
  store.setState({ uiSoundsEnabled: true })
  press()
  expect(played()).toBe(1)
})
