import { mythosName, MYTHOS_NUMERALS } from '../../shared/game-labels'
import { hasMythosLevel, MYTHOS_LEVELS } from '../../state/continuous-scene'
import { stepAccepts } from '../../state/scene-rules'
import { SCENE_MAX_DELAY_MS } from '../../shared/types/investigation.types'
import type { Asset, SceneStep, Scene, SceneStepKind, SequentialScene } from '../../shared/types/investigation.types'
import type { MythosLevel } from '../../shared/types/audio.types'
import { formatNumber, t } from '../../shared/i18n'

export const stepLabel = (kind: SceneStepKind): string => t(`sounds.step_${kind}`)

/** A step while it is edited: every field is a text. */
export interface StepDraft {
  key: number
  /** In seconds. */
  delay: string
  kind: SceneStepKind
  /** Id of the asset; empty before the choice. */
  asset: string
  level: string
  /** Id of the continuous scene; empty before the choice. */
  scene: string
}

export const needsAsset = (kind: SceneStepKind) => kind === 'effect' || kind === 'loop_start' || kind === 'loop_stop'

export const formatSeconds = (ms: number) => formatNumber(ms / 1000, { maximumFractionDigits: 3, useGrouping: false })

/** Reads "1,5" or "1.5" as 1500 ms. Null when it is not a time that a step can wait. */
export function parseDelay(text: string): number | null {
  const value = text.trim().replace(',', '.')
  if (value === '') return 0
  if (!/^\d+(\.\d+)?$/.test(value)) return null
  const ms = Math.round(Number(value) * 1000)
  return ms <= SCENE_MAX_DELAY_MS ? ms : null
}

export function toDraft(step: SceneStep, key: number, assets: Asset[], scenes: readonly Scene[] = []): StepDraft {
  const target = step.kind === 'atmosphere' ? scenes.find(({ id }) => id === step.scene_id) : undefined
  const asset = 'asset_id' in step ? assets.find(({ id }) => id === step.asset_id) : undefined
  return {
    key,
    delay: formatSeconds(step.delay_ms),
    kind: step.kind,
    // A sound that changed type must be chosen again
    asset: asset && stepAccepts(step.kind, asset.type) ? String(asset.id) : '',
    level: 'level' in step ? String(step.level) : '1',
    // As with a sound, one that became a sequence must be chosen again
    scene: target?.kind === 'continuous' ? String(target.id) : ''
  }
}

/** The library, and what the scene already plays: an old one may use a sound that is now only of the app. */
export function offeredSounds(assets: readonly Asset[], scene?: SequentialScene): Asset[] {
  const used = new Set(scene?.steps.map((step) => ('asset_id' in step ? step.asset_id : null)))
  return assets.filter(({ id, is_native_only }) => is_native_only === 0 || used.has(id))
}

/** What the Keeper has to fix, and where: the index of the step and its field. */
export interface DraftProblem {
  problem: string
  at?: { step: number; field: 'delay' | 'asset' | 'scene' }
}

/** The steps to save, or what has to be fixed first. */
export function readDrafts(drafts: StepDraft[]): { steps: SceneStep[] } | DraftProblem {
  if (drafts.length === 0) return { problem: t('sounds.noSteps') }
  const steps: SceneStep[] = []
  for (const [i, { delay, kind, asset, level, scene }] of drafts.entries()) {
    if (kind === 'cue') {
      steps.push({ delay_ms: 0, kind })
      continue
    }
    const delay_ms = parseDelay(delay)
    if (delay_ms === null) {
      return { problem: t('sounds.stepDelay', { number: i + 1, max: SCENE_MAX_DELAY_MS / 1000 }), at: { step: i, field: 'delay' } }
    }
    if (kind === 'effect' || kind === 'loop_start' || kind === 'loop_stop') {
      if (asset === '') return { problem: t('sounds.stepSound', { number: i + 1 }), at: { step: i, field: 'asset' } }
      steps.push({ delay_ms, kind, asset_id: Number(asset) })
    } else if (kind === 'level') {
      steps.push({ delay_ms, kind, level: Number(level) as MythosLevel })
    } else if (kind === 'atmosphere') {
      if (scene === '') return { problem: t('sounds.stepScene', { number: i + 1 }), at: { step: i, field: 'scene' } }
      steps.push({ delay_ms, kind, scene_id: Number(scene) })
    } else {
      steps.push({ delay_ms, kind })
    }
  }
  return { steps }
}

/** The levels of a sound, as "II–III" or "I, III". Null when it is heard at all of them. */
export function levelsLabel(mask: number): string | null {
  const levels = MYTHOS_LEVELS.filter((level) => hasMythosLevel(mask, level))
  if (levels.length === MYTHOS_LEVELS.length) return null
  const isRun = levels.length === 2 && levels[1] - levels[0] === 1
  return levels.map((level) => MYTHOS_NUMERALS[level]).join(isRun ? '–' : ', ')
}

/** The same as `describeStep`, for the few words that fit on the button of a running scene. */
export function describeStepBriefly(step: SceneStep, assets: Asset[], scenes: readonly Scene[]): string {
  if (step.kind === 'cue') return t('sounds.waitingGo')
  if (step.kind === 'level') return t('sounds.levelBrief', { numeral: MYTHOS_NUMERALS[step.level] })
  if (step.kind === 'vacuum_on') return t('sounds.vacuum')
  if (step.kind === 'vacuum_off') return t('sounds.vacuumEnd')
  return describeStep(step, assets, scenes)
}

export function describeStep(step: SceneStep, assets: Asset[], scenes: readonly Scene[]): string {
  if (step.kind === 'atmosphere') {
    return t('sounds.goToScene', { name: scenes.find(({ id }) => id === step.scene_id)?.name ?? t('scenes.summaryGone') })
  }
  if (step.kind === 'level') {
    return t('sounds.meterLevel', { numeral: MYTHOS_NUMERALS[step.level], name: mythosName(step.level) })
  }
  if (!('asset_id' in step)) return stepLabel(step.kind)
  const title = assets.find(({ id }) => id === step.asset_id)?.title ?? t('sounds.soundRemoved')
  if (step.kind === 'effect') return title
  return t(step.kind === 'loop_start' ? 'sounds.startNamed' : 'sounds.stopNamed', { name: title })
}
