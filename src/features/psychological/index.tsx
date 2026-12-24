import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { PiWarningFill } from 'react-icons/pi'
import { slotOf } from '../../audio/native-sound-slots'
import { NativeSoundPreview } from '../../audio/NativeSoundPreview'
import { PsychologicalPreview } from '../../audio/PsychologicalPreview'
import type { PsychologicalPreviewTarget } from '../../audio/PsychologicalPreview'
import { StingerPools } from '../../audio/StingerPools'
import { boutLabel } from '../../shared/game-labels'
import { t, tn } from '../../shared/i18n'
import type { NativeSoundConfig, NativeSoundId } from '../../shared/native-sounds'
import { BOUT_SLOTS, SHOCK_KINDS, SHOCK_SLOTS } from '../../shared/psychological'
import type { BoutEffectUpdate, ShockKind, Stinger, StingerPoolId } from '../../shared/psychological'
import { BOUT_KINDS } from '../../shared/types/sanity.types'
import type { BoutKind } from '../../shared/types/sanity.types'
import { usePsychologicalStore } from '../../state/psychological.store'
// The rows of the native sounds are the same in both pages, so this feature may import that one
import type { EffectsPageProps } from '../native-sounds/file-actions'
import { isDefault, PSYCHOLOGICAL_TAB_SLOTS } from '../native-sounds/labels'
import ResetModal from '../native-sounds/ResetModal'
import SlotRow from '../native-sounds/SlotRow'
import { useSlots } from '../native-sounds/useSlots'
import BoutRow from './BoutRow'
import StingerPool from './StingerPool'
import type { PoolContext } from './StingerPool'
import { isDefaultBout } from './bout-scale'
import '../native-sounds/native-sounds.css'
import './psychological.css'

const THRESHOLD_SLOTS = [
  'sanity.whispers_mid', 'sanity.whispers_panic', 'sanity.vinyl_glitch', 'madness.scar_whisper'
] as const satisfies readonly NativeSoundId[]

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
  const { bouts, stingers, status, load, updateBout, reset } = usePsychologicalStore()
  const problems = useSyncExternalStore(StingerPools.subscribeProblems, StingerPools.getProblems)
  const playing = useSyncExternalStore(PsychologicalPreview.subscribe, PsychologicalPreview.getPlaying)
  const [open, setOpen] = useState<NativeSoundId | null>(null)
  const [openBout, setOpenBout] = useState<BoutKind | null>(null)
  /** What waits for a confirmation. */
  const [resetting, setResetting] = useState<Item | 'all' | null>(null)

  const stopPreviews = () => {
    NativeSoundPreview.stop()
    PsychologicalPreview.stop()
  }
  // A preview belongs to this page: it must not go on into the session
  useEffect(() => stopPreviews, [])

  const { listen: listenSlot } = slots
  const listenToSlot = useCallback((id: NativeSoundId) => {
    PsychologicalPreview.stop()
    listenSlot(id)
  }, [listenSlot])

  const listen = (target: PsychologicalPreviewTarget, isPlaying: boolean) => {
    stopPreviews()
    if (isPlaying) return
    PsychologicalPreview.play(target).catch((cause: unknown) => {
      console.error('[Psychological]', cause)
      setError(t('psychological.playFailed'))
    })
  }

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

  const boutOf = (kind: BoutKind) => bouts.find((bout) => bout.kind === kind)!
  const isChanged = ({ slotId, poolId }: Item) =>
    !isDefault(configOf(slotId)) || poolOf(poolId).length > 0 || (isBout(poolId) && !isDefaultBout(boutOf(poolId)))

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
  /** Only a list of stings is worth a question: the rest is a few numbers. */
  const askReset = async (item: Item) => {
    if (poolOf(item.poolId).length > 0) return setResetting(item)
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

  const describeBout = ({ slotId, poolId }: Item): ReactNode => {
    const pool = poolOf(poolId)
    const config = configOf(slotId)
    const file = config.mode === 'custom' && !slots.problems.has(slotId) ? files.find(({ id }) => id === config.custom_asset_id) : undefined
    const appSound = file ? t('nativeSounds.usingFile', { title: file.title }) : t('nativeSounds.appSound')
    return withProblem(describePool(pool) ?? (config.enabled ? appSound : t('psychological.appSoundOff')), hasPoolProblem(pool) || slots.problems.has(slotId))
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
        isPlaying={slots.playing === slotId}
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
        </ResetModal>
      )}
    </div>
  )
}
