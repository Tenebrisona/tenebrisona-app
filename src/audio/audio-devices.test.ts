import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { FakeOscillator, FakeSinkElement, pathsBetween } from './testing/fake-audio-context'
import { loadAudio, settle, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
import { DEFAULT_SETTINGS } from '../shared/types/settings.types'

type Listed = Pick<MediaDeviceInfo, 'deviceId' | 'groupId' | 'kind' | 'label'>
const output = (deviceId: string, label = deviceId, groupId = deviceId): Listed => ({ deviceId, groupId, kind: 'audiooutput', label })
const input = (deviceId: string): Listed => ({ deviceId, groupId: deviceId, kind: 'audioinput', label: deviceId })
const ALL = [
  output('default', 'Default - Speakers', 'speakers'), output('communications', 'Communications - Headphones', 'headphones'),
  output('speakers', 'Speakers'), output('headphones', 'Headphones'), output('cable', 'Cable'),
  input('default'), input('blue')
]

let audio: LoadedAudio
let devices: typeof import('./audio-devices')
let store: typeof import('./audio-devices.store').useAudioDevicesStore
let media: EventTarget & { enumerateDevices: () => Promise<Listed[]> }
let settings: typeof DEFAULT_SETTINGS
let stop: () => void

beforeEach(async () => {
  audio = await loadAudio()
  settings = { ...DEFAULT_SETTINGS, tableSinkId: 'cable', monitorSinkId: 'headphones', micDeviceId: 'blue' }
  media = Object.assign(new EventTarget(), { enumerateDevices: async () => ALL })
  vi.stubGlobal('navigator', { mediaDevices: media })
  vi.stubGlobal('window', { api: { getSettings: async () => settings } })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  store = (await import('./audio-devices.store')).useAudioDevicesStore
  devices = await import('./audio-devices')
  stop = () => {}
})
afterEach(() => {
  stop()
  vi.restoreAllMocks()
  unloadAudio()
})

async function follow(): Promise<void> {
  stop = devices.followAudioDevices()
  await settle()
}
async function plug(list: Listed[]): Promise<void> {
  media.enumerateDevices = async () => list
  media.dispatchEvent(new Event('devicechange'))
  await settle()
}
const without = (...ids: string[]) => ALL.filter(({ deviceId }) => !ids.includes(deviceId))
const table = () => audio.ctx.sinkId
/** The device where the monitor plays now, or null. */
const monitor = () => FakeSinkElement.created.find(({ srcObject, paused }) => srcObject !== null && !paused)?.sinkId ?? null
const lost = () => {
  const { isTableLost, isMonitorLost, isMicLost } = store.getState()
  return { isTableLost, isMonitorLost, isMicLost }
}
const NONE_LOST = { isTableLost: false, isMonitorLost: false, isMicLost: false }

it('lists the real devices, and puts the sound in the ones that were saved', async () => {
  await follow()
  const { outputs, inputs } = store.getState()
  expect(outputs.map(({ id }) => id)).toEqual(['speakers', 'headphones', 'cable'])
  expect(inputs).toEqual([{ id: 'blue', label: 'blue' }])
  expect([table(), monitor()]).toEqual(['cable', 'headphones'])
  expect(lost()).toEqual(NONE_LOST)
})

it('goes to the default when a device is unplugged, and back when it returns', async () => {
  await follow()
  await plug(without('cable', 'headphones', 'blue'))
  expect([table(), monitor()]).toEqual(['', null])
  expect(lost()).toEqual({ isTableLost: true, isMonitorLost: true, isMicLost: true })
  expect(store.getState()).toMatchObject({ tableSinkId: 'cable', monitorSinkId: 'headphones', micDeviceId: 'blue' })
  await plug(ALL)
  expect([table(), monitor()]).toEqual(['cable', 'headphones'])
  expect(lost()).toEqual(NONE_LOST)
})

it('starts in the default when the saved device is not there', async () => {
  media.enumerateDevices = async () => without('cable')
  await follow()
  expect(audio.ctx.sinks.asked).not.toContain('cable')
  expect(lost()).toMatchObject({ isTableLost: true, isMonitorLost: false })
})

it('believes the newest list, even when an older one arrives later', async () => {
  await follow()
  let answerOld: (list: Listed[]) => void = () => {}
  media.enumerateDevices = () => new Promise((resolve) => { answerOld = resolve })
  media.dispatchEvent(new Event('devicechange'))
  await plug(ALL)
  answerOld(without('cable', 'headphones'))
  await settle()
  expect([table(), monitor()]).toEqual(['cable', 'headphones'])
  expect(lost()).toEqual(NONE_LOST)
})

it('follows each choice at once, and ends in the last of many', async () => {
  await follow()
  const release = audio.ctx.sinks.hold()
  for (const tableSinkId of ['speakers', '', 'cable', 'speakers']) store.setState({ tableSinkId })
  release()
  await settle()
  expect(table()).toBe('speakers')
  store.setState({ monitorSinkId: null })
  await settle()
  expect(monitor()).toBeNull()
})

it('marks as lost a device that is listed and does not open, until something changes', async () => {
  audio.ctx.sinks.broken.add('cable')
  FakeSinkElement.sinks.broken.add('headphones')
  await follow()
  expect([table(), monitor()]).toEqual(['', null])
  expect(lost()).toMatchObject({ isTableLost: true, isMonitorLost: true })
  // A step of a volume is not another chance
  const tries = FakeSinkElement.created.length
  store.setState({ monitorVolume: 0.5 })
  await settle()
  expect(FakeSinkElement.created).toHaveLength(tries)
  audio.ctx.sinks.broken.clear()
  FakeSinkElement.sinks.broken.clear()
  await plug(ALL)
  expect([table(), monitor()]).toEqual(['cable', 'headphones'])
  expect(lost()).toEqual(NONE_LOST)
})

it('ignores the failure of a device that is no longer the chosen one', async () => {
  await follow()
  audio.ctx.sinks.broken.add('speakers')
  const release = audio.ctx.sinks.hold()
  store.setState({ tableSinkId: 'speakers' })
  await settle()
  store.setState({ tableSinkId: 'cable' })
  release()
  await settle()
  expect(table()).toBe('cable')
  expect(lost()).toEqual(NONE_LOST)
})

it('has no monitor in the device that the table already uses, also as the default of the system', async () => {
  settings = { ...settings, tableSinkId: '', monitorSinkId: 'speakers' }
  await follow()
  expect(monitor()).toBeNull()
  expect(lost()).toEqual(NONE_LOST)
  // The system changed its default to the headphones
  await plug([output('default', 'Default - Headphones', 'headphones'), ...ALL.slice(1)])
  expect(monitor()).toBe('speakers')
})

it('goes on with the defaults when the settings cannot be read, and stops when told', async () => {
  vi.stubGlobal('window', { api: { getSettings: () => Promise.reject(new Error('closed')) } })
  await follow()
  expect([table(), monitor()]).toEqual(['', null])
  stop()
  await plug(without('cable'))
  store.setState({ tableSinkId: 'speakers' })
  await settle()
  expect(store.getState().outputs).toHaveLength(3)
  expect(table()).toBe('')
})

it('tests one output and then the other, each one alone', async () => {
  await follow()
  let isOver = false
  void devices.testOutputs().then(() => { isOver = true })
  await settle()
  const tones = audio.ctx.nodes.filter((node) => node instanceof FakeOscillator)
  expect(tones).toHaveLength(2)
  const stream = audio.ctx.nodes.find((node) => 'stream' in node)!
  const reaches = tones.map((tone) => [pathsBetween(tone, audio.ctx.destination).length, pathsBetween(tone, stream).length])
  expect(reaches).toEqual([[1, 0], [0, 1]])
  expect(tones[0].frequency.value).not.toBe(tones[1].frequency.value)
  expect(tones[1].startedAt! - tones[0].startedAt!).toBeGreaterThan(0.5)
  audio.advance(1)
  await settle()
  expect(isOver).toBe(false)
  audio.advance(0.5)
  await settle()
  expect(isOver).toBe(true)

  store.setState({ monitorSinkId: null })
  await settle()
  void devices.testOutputs()
  await settle()
  expect(audio.ctx.nodes.filter((node) => node instanceof FakeOscillator)).toHaveLength(3)
})
