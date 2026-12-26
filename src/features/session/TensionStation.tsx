import { PiDiceFiveFill, PiMicrophoneFill } from 'react-icons/pi'
import { useChaseStore } from '../../state/chase.store'
import { useMythosStore } from '../../state/mythos.store'
import ChasePanel from '../chase'
import MythosMeter from '../mythos-meter'
import PushRoll from '../push-roll'
import VoicePanel from '../voice-modulator'
import { useVoice } from '../voice-modulator/voice'
import Station from './Station'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

export type TensionTab = 'tension' | 'chase'

type TensionStationProps = {
  tab: TensionTab
  onTab: (tab: TensionTab) => void
  hasVoice: boolean
}

/**
 * The right station of Ao Vivo: the tension or the chase. Both stay mounted, so
 * that their keys answer whichever is in sight.
 */
export default function TensionStation({ tab, onTab, hasVoice }: TensionStationProps) {
  useLocale()
  const isChasing = useChaseStore((s) => s.isActive)
  const distance = useChaseStore((s) => s.distance)
  const isPushing = useMythosStore((s) => s.isPushing)
  const isMicOpen = useVoice().mic === 'on'
  const title = t(hasVoice ? 'live.tension' : 'live.tensionOnly')

  return (
    <Station
      id="tension"
      title={title}
      heading={
        <div className="station-tabs segments" role="group" aria-label={title}>
          <button type="button" data-station="tension" aria-pressed={tab === 'tension'} onClick={() => onTab('tension')}>
            <span>{t('session.tab_tension')}</span>
            {/* What changes the sound and would be out of sight behind the chase. Its place is always there */}
            <span className="station-tab-note" aria-hidden="true">
              {isPushing && <PiDiceFiveFill />}
              {hasVoice && isMicOpen && <PiMicrophoneFill />}
            </span>
          </button>
          <button type="button" data-station="chase" className={isChasing ? 'is-chasing' : ''} aria-pressed={tab === 'chase'} onClick={() => onTab('chase')}>
            <span>{t('chase.title')}</span>
            <span className="station-tab-note numeric">{t('chase.dist', { distance })}</span>
          </button>
        </div>
      }
    >
      <div className={`session-tension ${tab === 'tension' ? '' : 'is-off'}`}>
        <MythosMeter mode="live" />
        <PushRoll />
        {hasVoice && <VoicePanel mode="live" />}
      </div>
      <div className={`session-chase ${tab === 'chase' ? '' : 'is-off'}`}>
        <ChasePanel mode="live" />
      </div>
    </Station>
  )
}
