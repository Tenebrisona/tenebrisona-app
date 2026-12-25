import { useState } from 'react'
import { PiSpeakerHighFill, PiWarningFill } from 'react-icons/pi'
import { saveAudioDevices, useAudioDevicesStore } from '../../audio/audio-devices.store'
import type { AudioDevice, DeviceSettings as Devices } from '../../audio/audio-devices.store'
import { testOutputs } from '../../audio/audio-devices'
import { t } from '../../shared/i18n'
import type { MessageKey } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import VolumeSlider from '../../shared/ui/volume-slider/volume-slider'
import Check from './Check'

/** The value of the headphones that follow the table, which the settings keep as null. */
const SAME_AS_TABLE = 'same-as-table'

/** The chosen devices: where the table hears, where the Keeper hears, and the microphone. */
export default function DeviceSettings() {
  useLocale()
  const { outputs, inputs, tableSinkId, monitorSinkId, monitorVolume, monitorLiveVoice, micDeviceId, isTableLost, isMonitorLost, isMicLost } =
    useAudioDevicesStore()
  const [failure, setFailure] = useState<Extract<MessageKey, 'settings.changeNotSaved' | 'devices.testFailed'> | null>(null)
  const hasMonitor = monitorSinkId !== null && monitorSinkId !== tableSinkId

  const attempt = (doing: Promise<void>, message: NonNullable<typeof failure>) => {
    doing.then(
      () => setFailure(null),
      (cause: unknown) => {
        console.error('[Settings]', cause)
        setFailure(message)
      }
    )
  }
  const save = (change: Partial<Devices>) => attempt(saveAudioDevices(change), 'settings.changeNotSaved')

  const lost = [
    isTableLost && t('devices.tableLost'),
    isMonitorLost && t('devices.monitorLost'),
    isMicLost && t('devices.micLost')
  ].filter((text) => text !== false)

  return (
    <section aria-labelledby="settings-devices" className="settings-devices">
      <h3 id="settings-devices">{t('devices.title')}</h3>
      {lost.map((text) => (
        <p key={text} className="message is-warning" role="alert">
          <PiWarningFill aria-hidden="true" /> {text}
        </p>
      ))}
      <label className="field">
        <span>{t('devices.table')}</span>
        <select value={tableSinkId} onChange={(e) => save({ tableSinkId: e.target.value })}>
          <option value="">{t('devices.systemDefault')}</option>
          <DeviceOptions devices={outputs} chosen={tableSinkId} unnamed="devices.output" />
        </select>
      </label>
      <label className="field">
        <span>{t('devices.monitor')}</span>
        <select
          value={monitorSinkId ?? SAME_AS_TABLE}
          aria-describedby="settings-monitor-hint"
          onChange={(e) => save({ monitorSinkId: e.target.value === SAME_AS_TABLE ? null : e.target.value })}
        >
          <option value={SAME_AS_TABLE}>{t('devices.sameAsTable')}</option>
          <option value="">{t('devices.systemDefault')}</option>
          <DeviceOptions devices={outputs} chosen={monitorSinkId ?? ''} unnamed="devices.output" />
        </select>
      </label>
      <p id="settings-monitor-hint" className="hint">{t('devices.monitorHint')}</p>
      <VolumeSlider
        label={t('devices.monitorVolume')}
        caption={t('devices.monitorVolume')}
        value={monitorVolume}
        disabled={!hasMonitor}
        onChange={(volume) => save({ monitorVolume: volume })}
      />
      <Check
        id="settings-live-voice"
        label={t('devices.liveVoice')}
        description={t('devices.liveVoiceHint')}
        checked={monitorLiveVoice}
        disabled={!hasMonitor}
        onChange={(checked) => save({ monitorLiveVoice: checked })}
      />
      <button type="button" onClick={() => attempt(testOutputs(), 'devices.testFailed')}>
        <PiSpeakerHighFill aria-hidden="true" />{t('devices.test')}
      </button>
      <label className="field">
        <span>{t('devices.mic')}</span>
        <select value={micDeviceId} onChange={(e) => save({ micDeviceId: e.target.value })}>
          <option value="">{t('devices.systemDefault')}</option>
          <DeviceOptions devices={inputs} chosen={micDeviceId} unnamed="devices.input" />
        </select>
      </label>
      <div className="hint">
        <p>{t('devices.callTitle')}</p>
        <ol>
          <li>{t('devices.callStep1')}</li>
          <li>{t('devices.callStep2')}</li>
        </ol>
      </div>
      {failure && <p className="message is-error" role="alert">{t(failure)}</p>}
    </section>
  )
}

type DeviceOptionsProps = {
  devices: AudioDevice[]
  /** Kept in the list even when it is gone, so that the choice stays in sight. */
  chosen: string
  unnamed: 'devices.output' | 'devices.input'
}

function DeviceOptions({ devices, chosen, unnamed }: DeviceOptionsProps) {
  const isGone = chosen !== '' && !devices.some(({ id }) => id === chosen)
  return (
    <>
      {devices.map(({ id, label }, index) => (
        <option key={id} value={id}>{label || t(unnamed, { number: index + 1 })}</option>
      ))}
      {isGone && <option value={chosen}>{t('devices.gone')}</option>}
    </>
  )
}
