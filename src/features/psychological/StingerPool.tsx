import { useRef, useState } from 'react'
import { PiMagnifyingGlassBold, PiPencilSimpleFill, PiPlayFill, PiPlusBold, PiStopFill, PiTrashFill, PiXBold } from 'react-icons/pi'
import type { FileProblem } from '../../audio/NativeSounds'
import { t, tn } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { MAX_NATIVE_VOLUME } from '../../shared/native-sounds'
import { MAX_STINGERS_PER_POOL, SHOCK_KINDS, STING_MOMENTS } from '../../shared/psychological'
import type { Stinger, StingerPoolId, StingMoment } from '../../shared/psychological'
import type { Asset } from '../../shared/types/investigation.types'
import VolumeSlider from '../../shared/ui/volume-slider/volume-slider'
import { usePsychologicalStore } from '../../state/psychological.store'
import { isLastUse } from '../native-sounds/file-actions'
import type { FileActions } from '../native-sounds/file-actions'
import FileProblemNote from '../native-sounds/FileProblemNote'
import { ACCEPT } from '../native-sounds/import-file'
import { fileProblemText } from '../native-sounds/labels'
import SoundPickerModal from '../soundboard/SoundPickerModal'
import { useStingerImportStore } from './stinger-import.store'

/** More than this, and the reasons are no longer read. */
const SHOWN_PROBLEMS = 4

/** What every pool of the page needs. */
export interface PoolContext {
  /** Everything that can be a sting, by title. */
  files: Asset[]
  fileActions: FileActions
  problems: ReadonlyMap<number, FileProblem>
  /** The id of the sting that is being heard. */
  playing: number | null
  isLocked: boolean
  onListen: (id: number) => void
  /** Runs a change and tells the Keeper if it could not be saved. */
  attempt: (change: Promise<void>) => Promise<void>
}

type StingerPoolProps = {
  poolId: StingerPoolId
  /** Of the bout or of the shock. */
  name: string
  stingers: Stinger[]
  context: PoolContext
}

/** StingerPool — the sounds that the Keeper gave to one bout or to one shock. */
export default function StingerPool({ poolId, name, stingers, context }: StingerPoolProps) {
  useLocale()
  const { files, fileActions, isLocked, attempt } = context
  const { addStinger } = usePsychologicalStore()
  const { progress, report, addFiles, dismiss } = useStingerImportStore()
  const [isPicking, setIsPicking] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)

  const here = progress?.poolId === poolId ? progress : null
  const result = report?.poolId === poolId ? report : null
  const isFull = stingers.length >= MAX_STINGERS_PER_POOL
  const canImport = progress === null && !isLocked && !isFull
  const taken = new Set(stingers.map(({ asset_id }) => asset_id))
  const offered = files.filter(({ id }) => !taken.has(id))
  const canPick = offered.length > 0 && !isLocked && !isFull
  const isSilent = stingers.length > 0 && stingers.every(({ enabled }) => !enabled)

  /** The row takes its button away, and the focus goes to the one of its neighbour. */
  const focusNear = (index: number) => requestAnimationFrame(() => {
    if (document.activeElement !== document.body) return
    const buttons = list.current?.querySelectorAll<HTMLButtonElement>('.stinger-remove') ?? []
    ;(buttons[Math.min(index, buttons.length - 1)] ?? input.current)?.focus()
  })

  return (
    <section className="stinger-pool" aria-label={t('psychological.stingsOf', { name })}>
      <h4>{t('psychological.yourStings')}</h4>
      {stingers.length === 0 && <p className="hint">{t('psychological.emptyPool')}</p>}
      {isSilent && <p className="hint">{t('psychological.allOff')}</p>}
      {isFull && <p className="hint">{t('psychological.full', { max: MAX_STINGERS_PER_POOL })}</p>}
      {stingers.length > 0 && (
        <ul ref={list} className="stinger-list">
          {stingers.map((stinger, index) => (
            <StingerRow key={stinger.id} stinger={stinger} context={context} onGone={() => focusNear(index)} />
          ))}
        </ul>
      )}

      <div className="stinger-add">
        <label className={`library-file ${canImport ? '' : 'is-busy'}`}>
          <PiPlusBold aria-hidden="true" />
          {t('psychological.addSting')}
          <input
            ref={input}
            className="visually-hidden"
            type="file"
            multiple
            accept={ACCEPT}
            aria-label={t('psychological.addStingTo', { name })}
            aria-disabled={!canImport}
            onClick={(e) => !canImport && e.preventDefault()}
            onChange={(e) => {
              const chosenFiles = [...(e.target.files ?? [])]
              e.target.value = '' // lets the same file be chosen again
              void addFiles(poolId, chosenFiles)
            }}
          />
        </label>
        {/* Not disabled: the focus comes back to it from the window, even with the last one that fits */}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-disabled={!canPick}
          aria-label={t('psychological.chooseInAppFor', { name })}
          onClick={() => {
            if (!canPick) return
            fileActions.stopPreviews()
            setIsPicking(true)
          }}
        >
          <PiMagnifyingGlassBold aria-hidden="true" />{t('psychological.chooseInApp')}
        </button>
        {offered.length === 0 && <p className="hint">{t('psychological.nothingToChoose')}</p>}
      </div>
      {isPicking && (
        <SoundPickerModal
          title={t('psychological.appSoundsFor', { name })}
          sounds={offered}
          chosen={new Set()}
          onPick={({ id }) => void attempt(addStinger(poolId, id))}
          onClose={() => setIsPicking(false)}
        />
      )}

      {/* Always in the page, or a screen reader misses the first message */}
      <p className="hint numeric stinger-status" role="status">
        {here && t('psychological.importing', { current: here.current, total: here.total })}
        {result && result.added > 0 && `${tn('psychological.added', result.added)} `}
        {result && result.repeated > 0 && tn('psychological.repeated', result.repeated)}
      </p>
      {result && result.problems.length > 0 && (
        <div className="message is-error stinger-errors" role="alert">
          <ul>
            {result.problems.slice(0, SHOWN_PROBLEMS).map((problem) => <li key={problem}>{problem}</li>)}
            {result.problems.length > SHOWN_PROBLEMS && <li>{tn('psychological.moreProblems', result.problems.length - SHOWN_PROBLEMS)}</li>}
          </ul>
          <button
            type="button"
            className="is-quiet is-icon"
            aria-label={t('library.closeNotice')}
            onClick={() => {
              dismiss()
              input.current?.focus()
            }}
          >
            <PiXBold aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  )
}

type StingerRowProps = {
  stinger: Stinger
  context: PoolContext
  onGone: () => void
}

function StingerRow({ stinger: { id, pool_id, asset_id, enabled, volume, moment }, context, onGone }: StingerRowProps) {
  const { files, fileActions, problems, playing, isLocked, onListen, attempt } = context
  const { updateStinger, removeStinger } = usePsychologicalStore()
  const asset = files.find((file) => file.id === asset_id)
  const title = asset?.title ?? t('psychological.unknownFile')
  const problem = problems.get(id)
  const isPlaying = playing === id
  const isOfBout = !SHOCK_KINDS.some((kind) => kind === pool_id)

  const remove = () => {
    if (asset && isLastUse(asset)) fileActions.onRemove(asset, onGone)
    else void attempt(removeStinger(id)).then(onGone)
  }

  return (
    <li className={enabled ? '' : 'is-off'} data-stinger={id}>
      <div className="native-row">
        <button
          type="button"
          className={`is-icon ${isPlaying ? 'is-sounding' : ''}`}
          aria-label={isPlaying ? t('nativeSounds.stopOf', { name: title }) : t('nativeSounds.listenOf', { name: title })}
          onClick={() => onListen(id)}
        >
          {isPlaying ? <PiStopFill aria-hidden="true" /> : <PiPlayFill aria-hidden="true" />}
        </button>
        <p className="native-name"><span>{title}</span></p>
        <VolumeSlider
          label={t('nativeSounds.volumeOf', { name: title })}
          value={volume}
          max={MAX_NATIVE_VOLUME}
          disabled={isLocked}
          onChange={(next) => void attempt(updateStinger(id, { volume: next }))}
        />
        {isOfBout && (
          <select
            className="stinger-moment"
            aria-label={t('psychological.momentOf', { name: title })}
            value={moment}
            disabled={isLocked}
            onChange={(e) => void attempt(updateStinger(id, { moment: e.target.value as StingMoment }))}
          >
            {STING_MOMENTS.map((option) => <option key={option} value={option}>{t(`psychological.moment_${option}`)}</option>)}
          </select>
        )}
        <label className="native-switch">
          <input
            type="checkbox"
            checked={enabled}
            disabled={isLocked}
            aria-label={t('nativeSounds.enabledOf', { name: title })}
            onChange={(e) => void attempt(updateStinger(id, { enabled: e.target.checked }))}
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
      {problem && (
        <FileProblemNote problem={problem} text={`${fileProblemText(problem, false)}${t('psychological.leftOut')}`} asset={asset} fileActions={fileActions} />
      )}
    </li>
  )
}
