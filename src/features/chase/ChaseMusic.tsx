import { useMemo } from 'react'
import { PiWarningFill } from 'react-icons/pi'
import { selectLibrary, useAudioStore } from '../../state/audio.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import { CHASE_MUSIC_MODES } from '../../shared/types/chase.types'
import type { Investigation } from '../../shared/types/investigation.types'
import type { InvestigationInput } from '../../shared/types/ipc'
import SoundField from '../soundboard/SoundField'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { chaseMusicProblem } from './chase-music'

type ChaseMusicProps = {
  investigation: Investigation
  onSave: (data: Partial<InvestigationInput>) => void
}

/** What the music of this investigation does when a chase starts. */
export default function ChaseMusic({ investigation, onSave }: ChaseMusicProps) {
  useLocale()
  const assets = useAudioStore((s) => s.assets)
  const tracks = useMemo(() => selectLibrary(assets).filter(({ type }) => type === 'music'), [assets])
  const playlists = usePlaylistsStore((s) => s.playlists)
  const isRead = usePlaylistsStore((s) => s.status === 'ready' && s.investigationId === investigation.id)
  const { chase_music_mode: mode, chase_playlist_id: playlistId, chase_music_asset_id: trackId } = investigation
  const problem = chaseMusicProblem(investigation, isRead ? playlists : null, assets)
  const problemId = problem ? 'chase-music-problem' : undefined

  return (
    <div className="chase-music">
      <h4 id="chase-music-title">{t('chase.music')}</h4>
      <div className="segments" role="group" aria-labelledby="chase-music-title">
        {CHASE_MUSIC_MODES.map((option) => (
          <button key={option} type="button" aria-pressed={mode === option} onClick={() => onSave({ chase_music_mode: option })}>
            {t(`chase.music_${option}`)}
          </button>
        ))}
      </div>
      {mode === 'playlist' && (
        <select
          aria-label={t('chase.playlist')}
          aria-describedby={problemId}
          value={playlists.some(({ id }) => id === playlistId) ? String(playlistId) : ''}
          onChange={(e) => onSave({ chase_playlist_id: e.target.value === '' ? null : Number(e.target.value) })}
        >
          <option value="">{t('chase.choosePlaylist')}</option>
          {playlists.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      )}
      {mode === 'track' && (
        <SoundField
          label={t('chase.track')}
          sounds={tracks}
          value={tracks.find(({ id }) => id === trackId) ?? null}
          problemId={problemId}
          onChange={(asset) => onSave({ chase_music_asset_id: asset.id })}
        />
      )}
      {problem && (
        <p id={problemId} className="message is-warning">
          <PiWarningFill aria-hidden="true" /> {t(problem === 'empty' ? 'chase.emptyPlaylist' : 'chase.noMusic')}
        </p>
      )}
    </div>
  )
}
