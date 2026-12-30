import { useEffect, useRef, useState } from 'react'
import { PiArrowDownBold, PiChatsCircleFill, PiFadersFill, PiLightningFill, PiMusicNotesFill, PiSpeakerSlashFill, PiWavesBold } from 'react-icons/pi'
import type { IconType } from 'react-icons'
import { useShortcutsStore } from '../../state/shortcuts.store'
import { SUBMIX_CHANNELS, submixSignal } from '../../state/submix-rules'
import type { SubmixChannel } from '../../state/submix-rules'
import { restoreSubmix, saveSubmixVolume, toggleDialogueMode, toggleSubmixMute, useVolumeStore } from '../../state/volume.store'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { keyLabel } from '../../shared/shortcuts'
import VolumeSlider from '../../shared/ui/volume-slider/volume-slider'
import { DIALOGUE_HOTKEY } from './submix-hotkeys'
import './submix.css'

const PANEL_ID = 'session-submix'
const ICONS: Record<SubmixChannel, IconType> = { music: PiMusicNotesFill, ambience: PiWavesBold, sfx: PiLightningFill }
const OPEN_LABELS = { lowered: 'submix.openLowered', muted: 'submix.openMuted' } as const

type SubmixControlsProps = {
  /** Says if the volume, which changes anyway, will be there the next time. */
  onSaved: (isSaved: boolean) => void
}

/**
 * SubmixControls — the dialogue mode in one click, and the volume of the music, the ambience and
 * the effects in a panel over the session. Neither button ever changes its size.
 */
export default function SubmixControls({ onSaved }: SubmixControlsProps) {
  useLocale()
  const isDialogue = useVolumeStore((s) => s.dialogueMode)
  const signal = useVolumeStore(submixSignal)
  const key = keyLabel(DIALOGUE_HOTKEY, useShortcutsStore((s) => s.mode))
  const [isOpen, setIsOpen] = useState(false)
  const openerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  // Before the keys of the session: this Esc must not cancel the scene that is on
  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      panelRef.current?.hidePopover()
      openerRef.current?.focus()
    }
    window.addEventListener('keydown', onKeyDown, { capture: true })
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true })
  }, [isOpen])

  const save = (saving: Promise<void>) => {
    saving.then(
      () => onSaved(true),
      (cause: unknown) => {
        console.error('[Submix]', cause)
        onSaved(false)
      }
    )
  }

  return (
    <div className="session-mix" role="group" aria-label={t('submix.group')}>
      <button
        type="button"
        className="mix-button mix-dialogue"
        aria-pressed={isDialogue}
        aria-label={t('submix.dialogueLabel')}
        aria-keyshortcuts={key}
        title={t('submix.dialogueTitle')}
        onClick={toggleDialogueMode}
      >
        <PiChatsCircleFill aria-hidden="true" />
        <span className="mix-text">
          <span className="mix-label">{t('submix.dialogue')}</span>
          {key && <kbd aria-hidden="true">{key}</kbd>}
        </span>
      </button>
      <button
        ref={openerRef}
        type="button"
        className="mix-button mix-open"
        popoverTarget={PANEL_ID}
        aria-expanded={isOpen}
        aria-controls={PANEL_ID}
        aria-label={signal === 'full' ? t('submix.open') : t(OPEN_LABELS[signal])}
        title={signal === 'full' ? t('submix.openTitle') : t(OPEN_LABELS[signal])}
      >
        <PiFadersFill aria-hidden="true" />
        <span className="mix-text"><span className="mix-label">{t('submix.open')}</span></span>
        {signal !== 'full' && (
          <span className={`mix-signal is-${signal}`} aria-hidden="true">{signal === 'muted' ? <PiSpeakerSlashFill /> : <PiArrowDownBold />}</span>
        )}
      </button>
      {/* In the top layer: it lies over the session and moves nothing. A click outside closes it and still does its own work */}
      <div
        ref={panelRef}
        id={PANEL_ID}
        className="submix-panel"
        popover="auto"
        role="group"
        aria-label={t('submix.title')}
        onToggle={({ newState }) => {
          setIsOpen(newState === 'open')
          // A click on nothing would leave the keyboard nowhere
          if (newState === 'closed' && document.activeElement === document.body) openerRef.current?.focus()
        }}
      >
        <h3 className="has-rule">{t('submix.title')}</h3>
        {SUBMIX_CHANNELS.map((channel) => (
          <ChannelRow key={channel} channel={channel} onVolume={(volume) => save(saveSubmixVolume(channel, volume))} />
        ))}
        {/* Not disabled, which would drop the focus of who just pressed it */}
        <button
          type="button"
          className="submix-restore"
          aria-disabled={signal === 'full'}
          onClick={() => {
            if (signal !== 'full') save(restoreSubmix())
          }}
        >
          {t('submix.restore')}
        </button>
      </div>
    </div>
  )
}

function ChannelRow({ channel, onVolume }: { channel: SubmixChannel; onVolume: (volume: number) => void }) {
  useLocale()
  const volume = useVolumeStore((s) => s.volumes[channel])
  const isMuted = useVolumeStore((s) => s.muted[channel])
  const isLowered = useVolumeStore((s) => channel === 'music' && s.dialogueMode)
  const Icon = isMuted ? PiSpeakerSlashFill : ICONS[channel]

  return (
    <div className={`submix-row ${isMuted ? 'is-muted' : ''}`}>
      <button type="button" className="submix-mute is-icon" aria-pressed={isMuted} aria-label={t(`submix.mute_${channel}`)} title={t(`submix.mute_${channel}`)} onClick={() => toggleSubmixMute(channel)}>
        <Icon aria-hidden="true" />
      </button>
      <p className="submix-name">
        {t(`submix.${channel}`)}
        {/* Its line is always there */}
        <span className="submix-note">
          {isMuted ? t('submix.muted') : isLowered && <><PiChatsCircleFill aria-hidden="true" />{t('submix.inDialogue')}</>}
        </span>
      </p>
      <VolumeSlider label={t(`submix.volume_${channel}`)} value={volume} onChange={onVolume} />
    </div>
  )
}
