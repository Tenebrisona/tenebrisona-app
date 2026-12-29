import { expect, it } from 'vitest'
import type { Asset, Scene, SequentialScene, SceneStep } from '../../shared/types/investigation.types'
import { describeStep, describeStepBriefly, levelsLabel, offeredSounds, parseDelay, readDrafts, toDraft } from './scene-form'

const assets = [{ id: 1, title: 'Porta', type: 'sfx' }, { id: 2, title: 'Chuva', type: 'ambience' }] as Asset[]
const STEPS: SceneStep[] = [
  { delay_ms: 0, kind: 'vacuum_on' },
  { delay_ms: 2500, kind: 'effect', asset_id: 1 },
  { delay_ms: 0, kind: 'loop_start', asset_id: 2 },
  { delay_ms: 10, kind: 'level', level: 3 }
]
const SCENES = [{ id: 5, name: 'Cais', kind: 'continuous' }, { id: 6, name: 'Porta', kind: 'sequential' }] as Scene[]
const draft = (step: SceneStep) => toDraft(step, 0, assets)

it('reads a delay with a comma or a point', () => {
  expect(['1,5', '1.5', ' 2 ', '', '0', '600'].map(parseDelay)).toEqual([1500, 1500, 2000, 0, 0, 600_000])
  expect(['-1', 'x', '1,2,3', '600,1', '1e3', ','].map(parseDelay)).toEqual([null, null, null, null, null, null])
})

it('gives back the steps it received', () => {
  expect(readDrafts(STEPS.map(draft))).toEqual({ steps: STEPS })
})

it('says which step has a problem', () => {
  expect(readDrafts([])).toEqual({ problem: 'Adicione pelo menos um passo.' })
  expect(readDrafts([draft(STEPS[0]), { ...draft(STEPS[1]), delay: 'x' }])).toEqual({
    problem: expect.stringContaining('Passo 2'), at: { step: 1, field: 'delay' }
  })
  // A sound of another type, and one that is gone
  for (const asset_id of [2, 99]) {
    expect(readDrafts([draft({ delay_ms: 0, kind: 'effect', asset_id })])).toEqual({
      problem: 'Passo 1: escolha o som.', at: { step: 0, field: 'asset' }
    })
  }
})

it('offers the library, and the sound of the app that an old scene already has', () => {
  const sounds = [{ id: 1, is_native_only: 0 }, { id: 2, is_native_only: 1 }, { id: 3, is_native_only: 1 }] as Asset[]
  const scene = { id: 1, investigation_id: 1, name: 'Velha', steps: [{ delay_ms: 0, kind: 'effect', asset_id: 3 }] } as unknown as SequentialScene
  expect(offeredSounds(sounds).map(({ id }) => id)).toEqual([1])
  expect(offeredSounds(sounds, scene).map(({ id }) => id)).toEqual([1, 3])
})

it('describes each step', () => {
  expect(STEPS.map((step) => describeStep(step, assets, SCENES))).toEqual([
    'Ligar o Vácuo', 'Porta', 'Iniciar Chuva', 'Mythos Meter: III, Encontro'
  ])
  expect(STEPS.map((step) => describeStepBriefly(step, assets, SCENES))).toEqual(['Vácuo', 'Porta', 'Iniciar Chuva', 'Nível III'])
  expect(describeStep({ delay_ms: 0, kind: 'loop_stop', asset_id: 9 }, assets, SCENES)).toBe('Parar som removido')
})

it('names the levels of a sound, unless it has them all', () => {
  expect([7, 1, 4, 3, 6, 5].map(levelsLabel)).toEqual([null, 'I', 'III', 'I–II', 'II–III', 'I, III'])
})

it('reads the cue without a time, and the step that goes to a continuous scene', () => {
  const steps: SceneStep[] = [{ delay_ms: 0, kind: 'cue' }, { delay_ms: 500, kind: 'atmosphere', scene_id: 5 }]
  const drafts = steps.map((step, key) => toDraft(step, key, assets, SCENES))
  expect(readDrafts([{ ...drafts[0], delay: 'x' }, drafts[1]])).toEqual({ steps })
  expect(steps.map((step) => describeStep(step, assets, SCENES))).toEqual(['Aguardar deixa (GO)', 'Ir para Cais'])
  expect(describeStepBriefly(steps[0], assets, SCENES)).toBe('Aguarda GO')
  // One that became a sequence, and one that is gone
  for (const scene_id of [6, 99]) {
    expect(readDrafts([toDraft({ delay_ms: 0, kind: 'atmosphere', scene_id }, 0, assets, SCENES)])).toEqual({
      problem: 'Passo 1: escolha a cena contínua.', at: { step: 0, field: 'scene' }
    })
  }
})
