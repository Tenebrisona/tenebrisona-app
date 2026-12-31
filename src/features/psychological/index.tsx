import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { PiPlayFill, PiStopFill, PiWarningFill, PiXBold } from 'react-icons/pi'
import { isLooped } from '../../audio/AssetSource'
import { slotOf } from '../../audio/native-sound-slots'
import { NativeSoundPreview } from '../../audio/NativeSoundPreview'
import { PsychologicalPreview } from '../../audio/PsychologicalPreview'
import type { PsychologicalPreviewTarget } from '../../audio/PsychologicalPreview'
import { StingerPools } from '../../audio/StingerPools'
import { boutLabel } from '../../shared/game-labels'
import { t, tn } from '../../shared/i18n'
import type { NativeSoundConfig, NativeSoundId } from '../../shared/native-sounds'
import { BOUT_SLOTS, SHOCK_KINDS, SHOCK_SLOTS } from '../../shared/psychological'
import type { BoutEffectUpdate, BoutTrack, ShockKind, Stinger, StingerPoolId } from '../../shared/psychological'
import { BOUT_KINDS } from '../../shared/types/sanity.types'
import type { Asset } from '../../shared/types/investigation.types'
import type { BoutKind } from '../../shared/types/sanity.types'
import type { SanityThreshold } from '../../shared/types/audio.types'
import { selectLibrary, useAudioStore } from '../../state/audio.store'
import { usePsychologicalStore } from '../../state/psychological.store'
// The rows of the native sounds are the same in both pages, so this feature may import that one
import type { EffectsPageProps } from '../native-sounds/file-actions'
import { isDefault, PSYCHOLOGICAL_TAB_SLOTS } from '../native-sounds/labels'
import ResetModal from '../native-sounds/ResetModal'
import SlotRow from '../native-sounds/SlotRow'
import { useSlots } from '../native-sounds/useSlots'
import SoundField from '../soundboard/SoundField'
import BoutMusicList from './BoutMusicList'
import BoutRow from './BoutRow'
import StingerPool from './StingerPool'
import type { PoolContext } from './StingerPool'
import { isDefaultBout } from './bout-scale'
import '../native-sounds/native-sounds.css'
import './psychological.css'

const THRESHOLD_SLOTS = [
  'sanity.whispers_mid', 'sanity.whispers_panic', 'sanity.vinyl_glitch', 'madness.scar_whisper'
] as const satisfies readonly NativeSoundId[]

const THRESHOLDS = ['stressed', 'broken', 'abyss'] as const satisfies readonly SanityThreshold[]

const stopPreviews = () => {
  NativeSoundPreview.stop()
  PsychologicalPreview.stop()
}

/** One line of the page: what a reset puts back, all at once. */
interface Item {
  slotId: NativeSoundId
  /** Null when it has no stings. */
  poolId: StingerPoolId | null
  name: string
}

const isBout = (poolId: StingerPoolId | null): poolId is BoutKind => (BOUT_KINDS as readonly (string | null)[]).includes(poolId)

/**
 * PsychologicalPage — Efeitos Psicológicos: what a loss of Sanity, the thresholds of the group and
 * each bout of the table do to the sound. The Keeper gives each one its own stings here.
 */
export default function PsychologicalPage({ status: statusPlace, notice, fileActions }: EffectsPageProps) {
  const slots = useSlots()
  const { configs, files, setError } = slots
  const { bouts, stingers, music, status, load, updateBout, reset } = usePsychologicalStore()
  const problems = useSyncExternalStore(StingerPools.subscribeProblems, StingerPools.getProblems)
  const playing = useSyncExternalStore(PsychologicalPreview.subscribe, PsychologicalPreview.getPlaying)
  const [open, setOpen] = useState<NativeSoundId | null>(null)
  const [openBout, setOpenBout] = useState<BoutKind | null>(null)
  /** What waits for a confirmation. */
  const [resetting, setResetting] = useState<Item | 'all' | null>(null)

  const assets = useAudioStore((s) => s.assets)
  const [trackId, setTrackId] = useState<number | null>(null)
  /** By title, as the files. */
  const tracks = useMemo(() => {
    const inLibrary = new Set(selectLibrary(assets).filter(({ type, missing_flag }) => isLooped(type) && missing_flag === 0))
    return files.filter((asset) => inLibrary.has(asset))
  }, [assets, files])
  /** What the tests change. Null when none was chosen, or when it left the library. */
  const track = tracks.find(({ id }) => id === trackId) ?? null

  // A preview belongs to this page: it must not go on into the session
  useEffect(() => stopPreviews, [])

  const { listen: listenSlot } = slots
  const listen = useCallback((target: PsychologicalPreviewTarget, isPlaying: boolean) => {
    stopPreviews()
    if (isPlaying) return
    setError(null)
    PsychologicalPreview.play(target, track).catch((cause: unknown) => {
      console.error('[Psychological]', cause)
      setError(t('psychological.playFailed'))
    })
  }, [track, setError])

  const listenToSlot = useCallback((id: NativeSoundId) => {
    const kind = SHOCK_KINDS.find((shock) => SHOCK_SLOTS[shock] === id)
    const current = PsychologicalPreview.getPlaying()
    // Without a track there is nothing for a shock to shake: the sound of the slot is heard alone
    if (kind && track) return listen({ type: 'shock', kind }, current?.type === 'shock' && current.kind === kind)
    PsychologicalPreview.stop()
    listenSlot(id)
  }, [listen, listenSlot, track])

  const attempt = async (change: Promise<void>) => {
    try {
      await change
      setError(null)
    } catch (cause) {
      console.error('[Psychological]', cause)
      setError(t('psychological.saveFailed'))
    }
  }

  const isLocked = status !== 'ready' || slots.status !== 'ready'
  const configOf = (id: NativeSoundId): NativeSoundConfig => configs.find(({ slot_id }) => slot_id === id)!
  const poolOf = (poolId: StingerPoolId | null): Stinger[] => stingers.filter(({ pool_id }) => pool_id === poolId)

  const shocks = SHOCK_KINDS.map((poolId): Item & { poolId: ShockKind } => ({ slotId: SHOCK_SLOTS[poolId], poolId, name: slotOf(SHOCK_SLOTS[poolId]).name }))
  const tableItems = BOUT_KINDS.map((poolId): Item & { poolId: BoutKind } => ({ slotId: BOUT_SLOTS[poolId], poolId, name: boutLabel(poolId) }))
  const plain = (['psych.loss_tension', ...THRESHOLD_SLOTS] as const).map((slotId): Item => ({ slotId, poolId: null, name: slotOf(slotId).name }))
  const items: Item[] = [...shocks, ...plain, ...tableItems]

  const musicOf = (poolId: StingerPoolId | null): BoutTrack[] => music.filter(({ kind }) => kind === poolId)
  const boutOf = (kind: BoutKind) => bouts.find((bout) => bout.kind === kind)!
  const isChanged = ({ slotId, poolId }: Item) =>
    !isDefault(configOf(slotId)) || poolOf(poolId).length > 0 || musicOf(poolId).length > 0 || (isBout(poolId) && !isDefaultBout(boutOf(poolId)))

  const resetItem = async ({ slotId, poolId }: Item) => {
    stopPreviews()
    if (poolId !== null) await reset(poolId)
    await slots.reset(slotId)
    setError(null)
  }
  const resetAll = async () => {
    stopPreviews()
    await reset('all')
    await slots.reset(PSYCHOLOGICAL_TAB_SLOTS)
    setError(null)
  }
  /** Only a list of files is worth a question: the rest is a few numbers. */
  const askReset = async (item: Item) => {
    if (poolOf(item.poolId).length + musicOf(item.poolId).length > 0) return setResetting(item)
    try {
      await resetItem(item)
    } catch (cause) {
      console.error('[Psychological]', cause)
      setError(t('nativeSounds.resetOneFailed'))
    }
  }

  const context: PoolContext = {
    files, fileActions, problems, isLocked, attempt,
    playing: playing?.type === 'stinger' ? playing.id : null,
    onListen: (id) => listen({ type: 'stinger', id }, playing?.type === 'stinger' && playing.id === id)
  }

  const musicContext = {
    files, fileActions, isLocked, attempt,
    playing: playing?.type === 'track' ? playing.id : null,
    onListen: (chosen: BoutTrack, asset: Asset) => listen({ type: 'track', id: chosen.id, track: chosen, asset }, playing?.type === 'track' && playing.id === chosen.id)
  }

  const describePool = (pool: Stinger[]): string | undefined => {
    const on = pool.filter(({ enabled }) => enabled).length
    if (on === 0) return undefined
    return on === pool.length ? tn('psychological.stings', on) : t('psychological.stingsOn', { on, total: pool.length })
  }
  /** Closed, the row must still tell that something inside it needs the Keeper. */
  const withProblem = (text: string, hasProblem: boolean): ReactNode => (hasProblem
    ? <>{text} <span className="row-problem"><PiWarningFill aria-hidden="true" />{t('psychological.fileProblem')}</span></>
    : text)
  const hasPoolProblem = (pool: Stinger[]) => pool.some(({ id }) => problems.has(id))

  const isMissing = ({ asset_id }: BoutTrack) => files.find(({ id }) => id === asset_id)?.missing_flag === 1
  const describeMusic = (tracks: BoutTrack[]): string | undefined => {
    const on = tracks.filter(({ enabled }) => enabled)
    if (on.length === 0) return undefined
    const title = files.find(({ id }) => id === on[0].asset_id)?.title
    return on.length === 1 && title ? t('psychological.musicNamed', { title }) : tn('psychological.musics', on.length)
  }

  const describeBout = ({ slotId, poolId }: Item): ReactNode => {
    const pool = poolOf(poolId)
    const config = configOf(slotId)
    const file = config.mode === 'custom' && !slots.problems.has(slotId) ? files.find(({ id }) => id === config.custom_asset_id) : undefined
    const appSound = file ? t('nativeSounds.usingFile', { title: file.title }) : t('nativeSounds.appSound')
    const tracks = musicOf(poolId)
    const stings = describePool(pool) ?? (config.enabled ? appSound : t('psychological.appSoundOff'))
    return withProblem([describeMusic(tracks), stings].filter(Boolean).join('. '), hasPoolProblem(pool) || tracks.some(isMissing) || slots.problems.has(slotId))
  }

  const slotRow = (item: Item, isInBout = false) => {
    const { slotId, poolId, name } = item
    const pool = poolOf(poolId)
    // Without a sting that is on, the row says what the app plays, as any other
    const stings = isInBout ? undefined : describePool(pool)
    return (
      <SlotRow
        key={slotId}
        slot={slotOf(slotId)}
        config={configOf(slotId)}
        files={files}
        fileActions={fileActions}
        problem={slots.problems.get(slotId) ?? null}
        isPlaying={slots.playing === slotId || (playing?.type === 'shock' && SHOCK_SLOTS[playing.kind] === slotId)}
        isOpen={open === slotId}
        isLocked={isLocked}
        summary={stings && withProblem(stings, hasPoolProblem(pool))}
        isChanged={!isInBout && pool.length > 0}
        onListen={listenToSlot}
        onToggle={setOpen}
        onChange={slots.change}
        onReset={isInBout ? undefined : () => askReset(item)}
      >
        {!isInBout && poolId !== null && (
          <>
            <StingerPool poolId={poolId} name={name} stingers={pool} context={context} />
            <div className="shock-app-sound">
              <h4>{t('psychological.appSound')}</h4>
              <p className="hint">{t('psychological.appSoundHint')}</p>
            </div>
          </>
        )}
      </SlotRow>
    )
  }

  const changed = items.filter(isChanged).length
  const canReset = changed > 0 && !isLocked
  const lost = resetting === null ? 0 : resetting === 'all' ? stingers.length : poolOf(resetting.poolId).length
  const lostMusic = resetting === null ? 0 : resetting === 'all' ? music.length : musicOf(resetting.poolId).length

  return (
    <div className="native-sounds">
      {statusPlace && createPortal(
        <p className="hint numeric" role="status">{changed === 0 ? t('nativeSounds.allDefault') : t('nativeSounds.changed', { changed, total: items.length })}</p>,
        statusPlace
      )}
      <div className="native-tools">
        <p className="hint">{t('psychological.intro')}</p>
        {/* Not disabled: the focus comes back to it from the dialog */}
        <button type="button" className="is-quiet is-danger" aria-disabled={!canReset} onClick={() => canReset && setResetting('all')}>
          {t('psychological.resetAll')}
        </button>
      </div>

      <div className="test-track">
        <label htmlFor="psychological-track">{t('psychological.track')}</label>
        <div className="test-track-choice">
          <SoundField
            id="psychological-track"
            label={t('psychological.track')}
            sounds={tracks}
            value={track}
            placeholder={t('psychological.noTrack')}
            isDisabled={tracks.length === 0}
            hintId="psychological-track-hint"
            onOpen={stopPreviews}
            onChange={({ id }) => setTrackId(id)}
          />
          {track && (
            <button
              type="button"
              className="is-quiet is-icon"
              aria-label={t('psychological.clearTrack')}
              title={t('psychological.clearTrack')}
              onClick={() => {
                stopPreviews()
                setTrackId(null)
                document.getElementById('psychological-track')?.focus()
              }}
            >
              <PiXBold aria-hidden="true" />
            </button>
          )}
        </div>
        <p id="psychological-track-hint" className="hint">{t('psychological.trackHint')}</p>
      </div>

      {notice}
      {slots.error && <p className="message is-error" role="alert">{slots.error}</p>}
      {(status === 'error' || slots.status === 'error') && (
        <div className="message is-error native-failed" role="alert">
          <p>{t('nativeSounds.loadFailed')}</p>
          <button type="button" onClick={() => void Promise.all([load(), slots.load()])}>{t('common.retry')}</button>
        </div>
      )}

      <div className="native-list">
        <section aria-labelledby="psychological-shocks">
          <h3 id="psychological-shocks">{t('psychological.shocks')}</h3>
          <p className="hint">{t('psychological.shocksHint')}</p>
          <ul>
            {shocks.map((item) => slotRow(item))}
            {slotRow(plain[0])}
          </ul>
        </section>
        <section aria-labelledby="psychological-thresholds">
          <h3 id="psychological-thresholds">{t('psychological.thresholds')}</h3>
          <p className="hint">{t('psychological.thresholdsHint')}</p>
          <div className="threshold-test" role="group" aria-labelledby="psychological-threshold-test">
            <span id="psychological-threshold-test">{t('psychological.thresholdTest')}</span>
            <div className="segments">
              {THRESHOLDS.map((threshold) => {
                const isPlaying = playing?.type === 'threshold' && playing.threshold === threshold
                return (
                  <button key={threshold} type="button" aria-pressed={isPlaying} onClick={() => listen({ type: 'threshold', threshold }, isPlaying)}>
                    {isPlaying ? <PiStopFill aria-hidden="true" /> : <PiPlayFill aria-hidden="true" />}
                    {t(`psychological.threshold.${threshold}`)}
                  </button>
                )
              })}
            </div>
          </div>
          <ul>{plain.slice(1).map((item) => slotRow(item))}</ul>
        </section>
        <section aria-labelledby="psychological-bouts">
          <h3 id="psychological-bouts">{t('psychological.bouts')}</h3>
          <p className="hint">{t('psychological.boutsHint')}</p>
          <ul>
            {tableItems.map((item, i) => {
              const { poolId: kind, name } = item
              const isPlaying = playing?.type === 'bout' && playing.kind === kind
              return (
                <BoutRow
                  key={kind}
                  number={i + 1}
                  name={name}
                  bout={boutOf(kind)}
                  summary={describeBout(item)}
                  isPlaying={isPlaying}
                  isOpen={openBout === kind}
                  isLocked={isLocked}
                  canReset={!isLocked && isChanged(item)}
                  onListen={() => listen({ type: 'bout', kind }, isPlaying)}
                  onToggle={() => setOpenBout(openBout === kind ? null : kind)}
                  onChange={(change: BoutEffectUpdate) => void attempt(updateBout(kind, change))}
                  onReset={() => void askReset(item)}
                  hasMusic={musicOf(kind).some(({ enabled }) => enabled)}
                  music={<BoutMusicList kind={kind} name={name} tracks={musicOf(kind)} context={musicContext} />}
                  pool={<StingerPool poolId={kind} name={name} stingers={poolOf(kind)} context={context} />}
                  appSound={slotRow(item, true)}
                />
              )
            })}
          </ul>
        </section>
      </div>

      {resetting && (
        <ResetModal
          title={resetting === 'all' ? t('psychological.resetAllTitle') : t('psychological.resetOneTitle', { name: resetting.name })}
          action={resetting === 'all' ? t('psychological.resetAll') : t('nativeSounds.reset')}
          onConfirm={() => (resetting === 'all' ? resetAll() : resetItem(resetting))}
          onClose={() => setResetting(null)}
        >
          <p>{t(resetting === 'all' ? 'psychological.resetAllBody' : 'psychological.resetOneBody')}</p>
          {lost > 0 && <p>{tn('psychological.stingsLost', lost)}</p>}
          {lostMusic > 0 && <p>{tn('psychological.musicLost', lostMusic)}</p>}
        </ResetModal>
      )}
    </div>
  )
}
