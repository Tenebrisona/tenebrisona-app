import { useRef, useState } from 'react'
import { PiPencilSimpleFill, PiPlayFill, PiPlusBold, PiStopFill, PiTrashFill } from 'react-icons/pi'
import { isLooped } from '../../audio/AssetSource'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { MAX_NATIVE_VOLUME } from '../../shared/native-sounds'
import { MAX_TRACKS_PER_BOUT } from '../../shared/psychological'
import type { BoutTrack } from '../../shared/psychological'
import type { Asset } from '../../shared/types/investigation.types'
import type { BoutKind } from '../../shared/types/sanity.types'
import VolumeSlider from '../../shared/ui/volume-slider/volume-slider'
import { usePsychologicalStore } from '../../state/psychological.store'
import { isLastUse } from '../native-sounds/file-actions'
import FileProblemNote from '../native-sounds/FileProblemNote'
import { ACCEPT } from '../native-sounds/import-file'
import ImportResult from './ImportResult'
import type { PoolContext } from './StingerPool'
import { useStingerImportStore } from './stinger-import.store'

type MusicContext = Pick<PoolContext, 'files' | 'fileActions' | 'isLocked' | 'attempt'> & {
  /** The id of the track that is being heard. */
  playing: number | null
  onListen: (track: BoutTrack, asset: Asset) => void
}

type BoutMusicListProps = {
  kind: BoutKind
  name: string
  tracks: BoutTrack[]
  context: MusicContext
}

/** BoutMusicList — the musics that take the place of the soundtrack for as long as one bout lasts. */
export default function BoutMusicList({ kind, name, tracks, context }: BoutMusicListProps) {
  useLocale()
  const { files, isLocked, attempt } = context
  const { addTrack } = usePsychologicalStore()
  const { progress, addFiles } = useStingerImportStore()
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const [chosen, setChosen] = useState('')

  const isFull = tracks.length >= MAX_TRACKS_PER_BOUT
  const canImport = progress === null && !isLocked && !isFull
  const taken = new Set(tracks.map(({ asset_id }) => asset_id))
  const offered = files.filter(({ id, type }) => isLooped(type) && !taken.has(id))
  const choice = offered.some(({ id }) => String(id) === chosen) ? chosen : ''
  const canAdd = choice !== '' && !isLocked && !isFull
  const on = tracks.filter(({ enabled }) => enabled).length

  /** The row takes its button away, and the focus goes to the one of its neighbour. */
  const focusNear = (index: number) => requestAnimationFrame(() => {
    if (document.activeElement !== document.body) return
    const buttons = list.current?.querySelectorAll<HTMLButtonElement>('.stinger-remove') ?? []
    ;(buttons[Math.min(index, buttons.length - 1)] ?? input.current)?.focus()
  })

  return (
    <section className="stinger-pool bout-music" aria-label={t('psychological.musicOf', { name })}>
      <h4>{t('psychological.music')}</h4>
      <p className="hint">
        {isFull ? t('psychological.musicFull', { max: MAX_TRACKS_PER_BOUT })
          : tracks.length === 0 ? t('psychological.musicEmpty')
            : t(on === 0 ? 'psychological.musicAllOff' : on === 1 ? 'psychological.musicOne' : 'psychological.musicMany')}
      </p>
      {tracks.length > 0 && (
        <ul ref={list} className="stinger-list">
          {tracks.map((track, index) => <TrackRow key={track.id} track={track} context={context} onGone={() => focusNear(index)} />)}
        </ul>
      )}
      <div className="stinger-add">
        <label className={`library-file ${canImport ? '' : 'is-busy'}`}>
          <PiPlusBold aria-hidden="true" />
          {t('psychological.addMusic')}
          <input
            ref={input}
            className="visually-hidden"
            type="file"
            multiple
            accept={ACCEPT}
            aria-label={t('psychological.addMusicTo', { name })}
            aria-disabled={!canImport}
            onClick={(e) => !canImport && e.preventDefault()}
            onChange={(e) => {
              const chosenFiles = [...(e.target.files ?? [])]
              e.target.value = '' // lets the same file be chosen again
              void addFiles(`music:${kind}`, chosenFiles)
            }}
          />
        </label>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (canAdd) void attempt(addTrack(kind, Number(choice)))
          }}
        >
          <select aria-label={t('psychological.libraryMusicFor', { name })} value={choice} disabled={isLocked} onChange={(e) => setChosen(e.target.value)}>
            <option value="">{t(offered.length > 0 ? 'psychological.chooseMusic' : 'psychological.noMusicToChoose')}</option>
            {(['music', 'ambience'] as const).map((type) => {
              const group = offered.filter((asset) => asset.type === type)
              return group.length > 0 && (
                <optgroup key={type} label={t(type === 'music' ? 'psychological.trackMusic' : 'psychological.trackAmbience')}>
                  {group.map(({ id, title, missing_flag }) => (
                    <option key={id} value={id}>{missing_flag === 1 ? t('nativeSounds.notFoundSuffix', { title }) : title}</option>
                  ))}
                </optgroup>
              )
            })}
          </select>
          <button type="submit" aria-disabled={!canAdd} aria-label={t('psychological.addMusicChosenTo', { name })}>{t('psychological.addMusicChosen')}</button>
        </form>
      </div>
      <ImportResult place={`music:${kind}`} focusBack={() => input.current?.focus()} />
    </section>
  )
}

function TrackRow({ track, context, onGone }: { track: BoutTrack; context: MusicContext; onGone: () => void }) {
  const { files, fileActions, playing, isLocked, onListen, attempt } = context
  const { updateTrack, removeTrack } = usePsychologicalStore()
  const { id, asset_id, enabled, volume } = track
  const asset = files.find((file) => file.id === asset_id)
  const title = asset?.title ?? t('psychological.unknownFile')
  const isPlaying = playing === id

  const remove = () => {
    if (asset && isLastUse(asset)) fileActions.onRemove(asset, onGone)
    else void attempt(removeTrack(id)).then(onGone)
  }

  return (
    <li className={enabled ? '' : 'is-off'} data-track={id}>
      <div className="native-row">
        <button
          type="button"
          className="is-icon"
          aria-label={t(isPlaying ? 'nativeSounds.stopOf' : 'nativeSounds.listenOf', { name: title })}
          aria-pressed={isPlaying}
          disabled={!asset}
          onClick={() => asset && onListen(track, asset)}
        >
          {isPlaying ? <PiStopFill aria-hidden="true" /> : <PiPlayFill aria-hidden="true" />}
        </button>
        <p className="native-name"><span>{title}</span></p>
        <VolumeSlider
          label={t('nativeSounds.volumeOf', { name: title })}
          value={volume}
          max={MAX_NATIVE_VOLUME}
          disabled={isLocked}
          onChange={(next) => void attempt(updateTrack(id, { volume: next }))}
        />
        <label className="native-switch">
          <input
            type="checkbox"
            checked={enabled}
            disabled={isLocked}
            aria-label={t('nativeSounds.enabledOf', { name: title })}
            onChange={(e) => void attempt(updateTrack(id, { enabled: e.target.checked }))}
          />
          {t('nativeSounds.enabled')}
        </label>
        <div className="stinger-actions">
          <button
            type="button"
            className="is-quiet is-icon"
            aria-label={t('library.editOf', { title })}
            title={t('library.edit')}
            aria-disabled={!asset}
            onClick={() => asset && fileActions.onEdit(asset)}
          >
            <PiPencilSimpleFill aria-hidden="true" />
          </button>
          <button
            type="button"
            className="is-quiet is-danger is-icon stinger-remove"
            aria-label={t('library.removeOf', { title })}
            title={t('library.remove')}
            aria-disabled={isLocked}
            onClick={() => !isLocked && remove()}
          >
            <PiTrashFill aria-hidden="true" />
          </button>
        </div>
      </div>
      {asset?.missing_flag === 1 && <FileProblemNote problem="missing" text={t('psychological.musicMissing')} asset={asset} fileActions={fileActions} />}
    </li>
  )
}
