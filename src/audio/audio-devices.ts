import { AudioEngine, TONE_SECONDS } from './AudioEngine'
import { loadAudioDevices, useAudioDevicesStore } from './audio-devices.store'
import type { AudioDevice } from './audio-devices.store'

/** The entries of Chromium that only point to another device. */
const ALIASES = ['default', 'communications']
const isLost = (id: string, devices: readonly AudioDevice[], isKnown: boolean) =>
  isKnown && id !== '' && !devices.some((device) => device.id === id)

interface Found {
  outputs: AudioDevice[]
  inputs: AudioDevice[]
  /** The output behind the default of the system, or '' when it cannot be told. */
  defaultOutputId: string
  /** False when the system hides the ids: then a device is only lost if it fails. */
  isKnown: boolean
}

async function findDevices(): Promise<Found> {
  const all = await navigator.mediaDevices.enumerateDevices()
  const real = all.filter(({ deviceId }) => deviceId !== '' && !ALIASES.includes(deviceId))
  const list = (kind: MediaDeviceKind) =>
    real.filter((device) => device.kind === kind).map(({ deviceId, label }) => ({ id: deviceId, label }))
  const alias = all.find(({ kind, deviceId }) => kind === 'audiooutput' && deviceId === 'default')
  // One card can have several outputs in a group. The label of the alias ends with the name of the real one
  const behind = alias && real.find(({ kind, groupId, label }) =>
    kind === 'audiooutput' && groupId === alias.groupId && label !== '' && alias.label.endsWith(label))
  return {
    outputs: list('audiooutput'),
    inputs: list('audioinput'),
    defaultOutputId: behind?.deviceId ?? '',
    isKnown: all.every(({ deviceId }) => deviceId !== '')
  }
}

/**
 * Keeps the sound in the devices that the Keeper chose. One that goes away gives its
 * place at once to the default of the system (the monitor, to silence), and takes it
 * back when it returns: the choice itself never changes. Call it once, with the app.
 */
export function followAudioDevices(): () => void {
  let isOver = false
  let isLoaded = false
  let turn = 0
  let defaultOutputId = ''
  let isKnown = false
  /** Listed, but refused by the system. They have another chance when something changes. */
  const failed = new Set<string>()

  const isOutputLost = (id: string) => failed.has(id) || isLost(id, useAudioDevicesStore.getState().outputs, isKnown)

  const reportFailure = (id: string, isStillChosen: () => boolean) => (error: unknown) => {
    console.error('[AudioDevices]', error)
    if (isOver || id === '' || failed.has(id) || !isStillChosen()) return
    failed.add(id)
    applyOutputs()
  }

  const applyOutputs = () => {
    if (isOver || !isLoaded) return
    const { tableSinkId, monitorSinkId, monitorVolume, monitorLiveVoice } = useAudioDevicesStore.getState()
    const isTableLost = isOutputLost(tableSinkId)
    const isMonitorLost = monitorSinkId !== null && isOutputLost(monitorSinkId)
    useAudioDevicesStore.setState({ isTableLost, isMonitorLost })

    const table = isTableLost ? '' : tableSinkId
    // The default may be the very headphones of the Keeper: everything would be heard twice in them
    const isSameDevice = (table || defaultOutputId) === (monitorSinkId || defaultOutputId)
    const monitor = isMonitorLost || isSameDevice ? null : monitorSinkId
    AudioEngine.setTableSink(table)
      .catch(reportFailure(table, () => useAudioDevicesStore.getState().tableSinkId === table))
    AudioEngine.setMonitor({ sinkId: monitor, volume: monitorVolume, hearsLiveVoice: monitorLiveVoice })
      .catch(reportFailure(monitor ?? '', () => useAudioDevicesStore.getState().monitorSinkId === monitor))
  }

  const applyMic = () => {
    const { micDeviceId, inputs } = useAudioDevicesStore.getState()
    useAudioDevicesStore.setState({ isMicLost: isLost(micDeviceId, inputs, isKnown) })
  }

  const refresh = async () => {
    const mine = ++turn
    try {
      const found = await findDevices()
      // A newer change of the devices has a newer list
      if (isOver || mine !== turn) return
      ;({ defaultOutputId, isKnown } = found)
      failed.clear()
      useAudioDevicesStore.setState({ outputs: found.outputs, inputs: found.inputs })
      applyOutputs()
      if (isLoaded) applyMic()
    } catch (error) {
      console.error('[AudioDevices]', error)
    }
  }
  const onDeviceChange = () => void refresh()

  navigator.mediaDevices.addEventListener('devicechange', onDeviceChange)
  const unsubscribe = useAudioDevicesStore.subscribe((now, before) => {
    if (now.tableSinkId !== before.tableSinkId || now.monitorSinkId !== before.monitorSinkId) failed.clear()
    const hasChanged = (['tableSinkId', 'monitorSinkId', 'monitorVolume', 'monitorLiveVoice'] as const)
      .some((name) => now[name] !== before[name])
    if (hasChanged) applyOutputs()
    if (isLoaded && now.micDeviceId !== before.micDeviceId) applyMic()
  })
  void Promise.all([loadAudioDevices(), refresh()]).then(() => {
    if (isOver) return
    isLoaded = true
    applyOutputs()
    applyMic()
  })

  return () => {
    isOver = true
    navigator.mediaDevices.removeEventListener('devicechange', onDeviceChange)
    unsubscribe()
  }
}

const TABLE_HZ = 440
const MONITOR_HZ = 660
/** Between the two tones. */
const GAP_SECONDS = 0.3

/** A soft tone in the table and then, if there is a monitor, a higher one only in it. Resolves after the last. */
export async function testOutputs(): Promise<void> {
  await AudioEngine.resume()
  const start = AudioEngine.currentTime
  AudioEngine.playTone('table', TABLE_HZ, start)
  let seconds = TONE_SECONDS
  if (AudioEngine.hasMonitor) {
    AudioEngine.playTone('monitor', MONITOR_HZ, start + TONE_SECONDS + GAP_SECONDS)
    seconds += GAP_SECONDS + TONE_SECONDS
  }
  await new Promise((resolve) => setTimeout(resolve, seconds * 1000))
}
