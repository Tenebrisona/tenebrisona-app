import { MYTHOS_LABELS } from '../../shared/game-labels'
import { stepAccepts } from '../../state/scene-rules'
import { SCENE_MAX_DELAY_MS } from '../../shared/types/investigation.types'
import type { Asset, SceneStep, SceneStepKind } from '../../shared/types/investigation.types'
import type { MythosLevel } from '../../shared/types/audio.types'

export const STEP_LABELS: Record<SceneStepKind, string> = {
  effect: 'Tocar efeito',
  loop_start: 'Iniciar loop',
  loop_stop: 'Parar loop',
  stop_all: 'Parar tudo',
  level: 'Nível do Mythos Meter',
  vacuum_on: 'Ligar o Vácuo',
  vacuum_off: 'Desligar o Vácuo'
}

/** A step while it is edited: every field is a text. */
export interface StepDraft {
  key: number
  /** In seconds. */
  delay: string
  kind: SceneStepKind
  /** Id of the asset; empty before the choice. */
  asset: string
  level: string
}

export const needsAsset = (kind: SceneStepKind) => kind === 'effect' || kind === 'loop_start' || kind === 'loop_stop'

export const formatSeconds = (ms: number) => String(ms / 1000).replace('.', ',')

/** Reads "1,5" or "1.5" as 1500 ms. Null when it is not a time that a step can wait. */
export function parseDelay(text: string): number | null {
  const value = text.trim().replace(',', '.')
  if (value === '') return 0
  if (!/^\d+(\.\d+)?$/.test(value)) return null
  const ms = Math.round(Number(value) * 1000)
  return ms <= SCENE_MAX_DELAY_MS ? ms : null
}

export function toDraft(step: SceneStep, key: number, assets: Asset[]): StepDraft {
  const asset = 'asset_id' in step ? assets.find(({ id }) => id === step.asset_id) : undefined
  return {
    key,
    delay: formatSeconds(step.delay_ms),
    kind: step.kind,
    // A sound that changed type must be chosen again
    asset: asset && stepAccepts(step.kind, asset.type) ? String(asset.id) : '',
    level: 'level' in step ? String(step.level) : '1'
  }
}

/** What the Keeper has to fix, and where: the index of the step and its field. */
export interface DraftProblem {
  problem: string
  at?: { step: number; field: 'delay' | 'asset' }
}

/** The steps to save, or what has to be fixed first. */
export function readDrafts(drafts: StepDraft[]): { steps: SceneStep[] } | DraftProblem {
  if (drafts.length === 0) return { problem: 'Adicione pelo menos um passo.' }
  const steps: SceneStep[] = []
  for (const [i, { delay, kind, asset, level }] of drafts.entries()) {
    const delay_ms = parseDelay(delay)
    if (delay_ms === null) {
      return { problem: `Passo ${i + 1}: a espera vai de 0 a ${SCENE_MAX_DELAY_MS / 1000} segundos.`, at: { step: i, field: 'delay' } }
    }
    if (kind === 'effect' || kind === 'loop_start' || kind === 'loop_stop') {
      if (asset === '') return { problem: `Passo ${i + 1}: escolha o som.`, at: { step: i, field: 'asset' } }
      steps.push({ delay_ms, kind, asset_id: Number(asset) })
    } else if (kind === 'level') {
      steps.push({ delay_ms, kind, level: Number(level) as MythosLevel })
    } else {
      steps.push({ delay_ms, kind })
    }
  }
  return { steps }
}

/** The same as `describeStep`, for the few words that fit on the button of a running scene. */
export function describeStepBriefly(step: SceneStep, assets: Asset[]): string {
  if (step.kind === 'level') return `Nível ${MYTHOS_LABELS[step.level].numeral}`
  if (step.kind === 'vacuum_on') return 'Vácuo'
  if (step.kind === 'vacuum_off') return 'Fim do Vácuo'
  return describeStep(step, assets)
}

export function describeStep(step: SceneStep, assets: Asset[]): string {
  if (step.kind === 'level') {
    const { numeral, name } = MYTHOS_LABELS[step.level]
    return `Mythos Meter: ${numeral}, ${name}`
  }
  if (!('asset_id' in step)) return STEP_LABELS[step.kind]
  const title = assets.find(({ id }) => id === step.asset_id)?.title ?? 'som removido'
  if (step.kind === 'effect') return title
  return `${step.kind === 'loop_start' ? 'Iniciar' : 'Parar'} ${title}`
}
