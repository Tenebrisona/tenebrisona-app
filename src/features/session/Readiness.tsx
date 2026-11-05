import { PiCheckCircleFill, PiEyeSlashFill, PiWarningFill } from 'react-icons/pi'
import { useAudioStore } from '../../state/audio.store'
import { countsTonight } from '../../state/group-sanity'
import { useInvestigatorsStore } from '../../state/investigators.store'
import { useLoadoutStore } from '../../state/loadout.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import { missingTonight } from '../../state/readiness'
import { useScenesStore } from '../../state/scenes.store'
import { listNames } from '../../shared/sounds'
import type { Investigation } from '../../shared/types/investigation.types'
import { useLoadout } from '../soundboard/useLoadout'
import type { TabId } from './tabs'
import { t, tn } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

type Row = {
  tab: TabId
  text: string
  /** `off` is a choice, and not a problem. */
  state: 'ready' | 'warning' | 'off'
  title?: string
}

type ReadinessProps = {
  investigation: Investigation
  /** `line` is the summary at the foot of every tab; `list` is the one of the dossier. */
  variant: 'line' | 'list'
  onTab: (tab: TabId) => void
}

const ICONS = { ready: PiCheckCircleFill, warning: PiWarningFill, off: PiEyeSlashFill }

/** Readiness — what Ao Vivo will have, and what still asks for attention. Each part opens its tab. */
export default function Readiness({ investigation, variant, onTab }: ReadinessProps) {
  useLocale()
  const assets = useAudioStore((s) => s.assets)
  const investigators = useInvestigatorsStore((s) => s.investigators)
  const playlists = usePlaylistsStore((s) => s.playlists)
  const sceneCount = useScenesStore((s) => s.scenes.length)
  const voiceCount = useLoadoutStore((s) => s.voiceIds.length)
  const loadout = useLoadout()
  const present = investigators.filter(countsTonight).length
  const missing = missingTonight(loadout, assets, playlists)

  /** None of them is a choice when there are some that stay hidden. */
  const shown = (count: number, total: number): Row['state'] => (count > 0 ? 'ready' : total > 0 ? 'off' : 'warning')
  const rows: Row[] = [
    { tab: 'investigators', text: t('ready.present', { count: present, total: investigators.length }), state: present > 0 ? 'ready' : 'warning' },
    { tab: 'sounds', text: `${tn('ready.effects', loadout.effects.length)}, ${tn('ready.loops', loadout.loops.length)}`, state: loadout.effects.length + loadout.loops.length > 0 ? 'ready' : 'warning', title: t(`loadout.scope_${loadout.scope}`) },
    { tab: 'scenes', text: tn('investigations.scenes', loadout.scenes.length), state: shown(loadout.scenes.length, sceneCount) },
    { tab: 'playlists', text: tn('investigations.playlists', loadout.playlists.length), state: shown(loadout.playlists.length, playlists.length) },
    investigation.live_voice_enabled === 1
      ? { tab: 'voice', text: voiceCount > 0 ? tn('ready.voices', voiceCount) : t('ready.allVoices'), state: 'ready' }
      : { tab: 'voice', text: t('ready.noVoice'), state: 'off' },
    ...(missing.length > 0 ? [{ tab: 'sounds' as const, text: tn('investigations.missing', missing.length), state: 'warning' as const, title: listNames(missing.map(({ title }) => title)) }] : [])
  ]

  return (
    <section className={`readiness is-${variant}`} aria-label={t('ready.title')}>
      {variant === 'list' ? <h3>{t('ready.title')}</h3> : <span className="readiness-title">{t('session.live')}</span>}
      <ul>
        {rows.map(({ tab, text, state, title }, index) => {
          const Icon = ICONS[state]
          return (
            <li key={index}>
              <button type="button" className={`is-quiet is-${state}`} title={title} onClick={() => onTab(tab)}>
                <Icon aria-hidden="true" />{text}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
