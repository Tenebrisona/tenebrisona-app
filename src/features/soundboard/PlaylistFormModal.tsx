import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { flushSync } from 'react-dom'
import type { Playlist, PlaylistMode } from '../../shared/types/investigation.types'
import { PLAYLIST_CROSSFADE_MS, TITLE_MAX_LENGTH } from '../../shared/types/investigation.types'
import type { PlaylistUpdate } from '../../shared/types/ipc'
import Modal from '../../shared/ui/modal/modal'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { formatSeconds } from './scene-form'
import './decks.css'

type PlaylistFormModalProps = {
  /** Leave it out to create a new one. */
  playlist?: Playlist
  onSave: (data: PlaylistUpdate) => Promise<void>
  onClose: () => void
}

export default function PlaylistFormModal({ playlist, onSave, onClose }: PlaylistFormModalProps) {
  useLocale()
  const [name, setName] = useState(playlist?.name ?? '')
  const [mode, setMode] = useState<PlaylistMode>(playlist?.mode ?? 'loop')
  const [crossfadeMs, setCrossfadeMs] = useState(playlist?.crossfade_ms ?? PLAYLIST_CROSSFADE_MS.default)
  const [problem, setProblem] = useState<{ text: string; isName?: boolean } | null>(null)
  const [saving, setSaving] = useState(false)
  const id = useId()
  const crossfadeText = crossfadeMs === 0 ? t('sounds.dryCut') : t('scenes.seconds', { seconds: formatSeconds(crossfadeMs) })

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (saving) return
    if (name.trim() === '') {
      // The message takes its place first, so the field does not stop behind it
      flushSync(() => setProblem({ text: t('sounds.playlistNameMissing'), isName: true }))
      document.getElementById(`${id}-name`)?.focus()
      return
    }
    setProblem(null)
    setSaving(true)
    try {
      await onSave({ name: name.trim(), mode, crossfade_ms: crossfadeMs })
      onClose()
    } catch (cause) {
      console.error('[Playlists]', cause)
      setProblem({ text: t('sounds.saveFailed') })
      setSaving(false)
    }
  }

  return (
    <Modal title={t(playlist ? 'sounds.editPlaylist' : 'sounds.newPlaylist')} onClose={onClose}>
      <form className="deck-form" onSubmit={(e) => void submit(e)} noValidate>
        <div className="field">
          <label htmlFor={`${id}-name`}>{t('sounds.name')}</label>
          <input
            id={`${id}-name`}
            type="text"
            value={name}
            maxLength={TITLE_MAX_LENGTH}
            autoComplete="off"
            aria-invalid={problem?.isName}
            aria-describedby={problem?.isName ? `${id}-problem` : undefined}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-mode`}>{t('sounds.afterLast')}</label>
          <select id={`${id}-mode`} value={mode} onChange={(e) => setMode(e.target.value as PlaylistMode)}>
            <option value="loop">{t('sounds.restart')}</option>
            <option value="oneshot">{t('sounds.stop')}</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${id}-crossfade`}>{t('sounds.trackCrossfade')}</label>
          <span className="scene-range">
            <input
              id={`${id}-crossfade`}
              type="range"
              min={PLAYLIST_CROSSFADE_MS.min}
              max={PLAYLIST_CROSSFADE_MS.max}
              step={PLAYLIST_CROSSFADE_MS.step}
              value={crossfadeMs}
              aria-valuetext={crossfadeText}
              aria-describedby={`${id}-crossfade-hint`}
              onChange={(e) => setCrossfadeMs(Number(e.target.value))}
            />
            <output className="numeric" aria-hidden="true">{crossfadeText}</output>
          </span>
          <p id={`${id}-crossfade-hint`} className="hint">{t('sounds.crossfadeHint')}</p>
        </div>
        {problem && <p id={`${id}-problem`} className="message is-error" role="alert">{problem.text}</p>}
        <div className="actions">
          <button type="button" data-ui-sound="small" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" data-ui-sound="small" className="is-primary" disabled={saving}>{t(playlist ? 'sounds.save' : 'sounds.createPlaylist')}</button>
        </div>
      </form>
    </Modal>
  )
}
