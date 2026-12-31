import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { make } from './dom.mjs'
import { TRIGGER, arrangeFields, handleTrigger, registerTrigger } from './regions.mjs'
import { createPage, session } from './fake-dom.test.helper.mjs'

const actor = (changed) => ({ uuid: 'Actor.h', name: 'Harvey', type: 'character', isToken: false, hasPlayerOwner: true, ...changed })
let sent, warn, isSpeaking, state
const enter = (system, who = actor()) => handleTrigger({ playersOnly: true, ...system }, { data: { token: { actor: who } } }, {
  isSpeaking: () => isSpeaking, readState: () => state, speak: async (event) => sent.push(event), warn
})
beforeEach(() => {
  vi.stubGlobal('document', createPage())
  sent = []
  warn = vi.fn()
  isSpeaking = true
  state = session()
})
afterEach(() => vi.unstubAllGlobals())

it('does each action', async () => {
  await enter({ action: 'scene', scene: 'porao', mythosLevel: '2' })
  await enter({ action: 'effect', effect: 'Grito' })
  await enter({ action: 'vacuum', active: true })
  await enter({ action: 'dialogue', active: false })
  expect(sent).toEqual([
    { type: 'mythos.level', level: 2 }, { type: 'scene.play', nameOrId: 'porao' }, { type: 'effect.fire', id: 5 },
    { type: 'mythos.vacuum', active: true }, { type: 'submix.dialogue', active: false }
  ])
  await enter({ action: 'effect', effect: 'Trovão' })
  expect(warn).toHaveBeenCalledOnce()
})

it('whispers only to the player of the token, also of a copy without a link', async () => {
  const who = { type: 'whisper.cue', externalId: 'Actor.h', characterName: 'Harvey' }
  const copy = actor({ uuid: 'Scene.s.Token.t.Actor.h', name: 'Cópia', isToken: true, token: { baseActor: actor() } })
  await enter({ action: 'whisper', bout: 'phobia' })
  await enter({ action: 'whisper', whisper: 'Chuva' }, copy)
  expect(sent).toEqual([{ ...who, kind: 'bout', bout: 'phobia' }, { ...who, kind: 'asset', assetId: 4 }])
  await enter({ action: 'whisper', playersOnly: false }, actor({ type: 'npc', hasPlayerOwner: false }))
  expect(sent).toHaveLength(2)
})

it('answers only in the browser that speaks, with a session, and to the tokens of players', async () => {
  const scream = { action: 'effect', effect: 'Grito' }
  await enter(scream, actor({ type: 'creature', hasPlayerOwner: false }))
  isSpeaking = false
  await enter(scream)
  isSpeaking = true
  state = null
  await enter(scream)
  expect([sent, warn.mock.calls]).toEqual([[], []])
  state = session()
  await enter({ ...scream, playersOnly: false }, actor({ type: 'creature', hasPlayerOwner: false }))
  expect(sent).toHaveLength(1)
})

it('is a type of Foundry from version 13 on', async () => {
  class Field { constructor(options) { this.options = options } }
  const sheets = []
  vi.stubGlobal('CONST', { REGION_EVENTS: { TOKEN_ENTER: 'tokenEnter', TOKEN_EXIT: 'tokenExit', TOKEN_TURN_START: 'tokenTurnStart' } })
  vi.stubGlobal('CONFIG', { RegionBehavior: { dataModels: {}, typeIcons: {}, typeLabels: {} } })
  vi.stubGlobal('foundry', {
    data: { regionBehaviors: { RegionBehaviorType: class { static _createEventsField(options) { return new Field(options) } } }, fields: { StringField: Field, BooleanField: Field } },
    documents: { RegionBehavior: {} },
    applications: { sheets: { RegionBehaviorConfig: class {} }, apps: { DocumentSheetConfig: { registerSheet: (...args) => sheets.push(args) } } }
  })
  const context = { isSpeaking: () => true, readState: () => state, speak: async (event) => sent.push(event), warn }
  vi.stubGlobal('game', { release: { generation: 12 } })
  registerTrigger(context)
  expect(CONFIG.RegionBehavior.dataModels).toEqual({})
  game.release.generation = 13
  registerTrigger(context)
  const Model = CONFIG.RegionBehavior.dataModels[TRIGGER]
  const schema = Model.defineSchema()
  expect(TRIGGER).toBe('tenebrisona-vtt.trigger')
  expect(schema.events.options).toEqual({ events: ['tokenEnter', 'tokenExit', 'tokenTurnStart'], initial: ['tokenEnter'] })
  expect(schema.playersOnly.options.initial).toBe(true)
  expect(Object.keys(schema.bout.options.choices)).toHaveLength(10)
  expect(sheets[0][3]).toMatchObject({ types: [TRIGGER], makeDefault: true })
  await Object.assign(new Model(), { action: 'effect', effect: 'Sino' })._handleRegionEvent({ data: { token: { actor: actor() } } })
  expect(sent).toEqual([{ type: 'effect.fire', id: 6 }])
})

it('shows only the fields of the action, with the names of the session', () => {
  const names = ['scene', 'mythosLevel', 'effect', 'whisper', 'bout', 'active']
  const form = make('form', {}, make('div', { class: 'form-group' }, make('select', { name: 'system.action' }, make('option', { value: 'scene' }), make('option', { value: 'whisper' }))),
    ...names.map((name) => make('div', { class: 'form-group' }, make('input', { name: `system.${name}` }))))
  arrangeFields(form, session())
  const shown = () => names.filter((name) => !form.querySelector(`[name="system.${name}"]`).closest('.form-group').hidden)
  expect(shown()).toEqual(['scene', 'mythosLevel'])
  const action = form.querySelector('[name="system.action"]')
  action.value = 'whisper'
  action.fire('change')
  expect(shown()).toEqual(['whisper', 'bout'])
  expect(form.querySelectorAll('datalist').map((list) => list.options.map(({ value }) => value))).toEqual([['Porão', 'Rua'], ['Grito', 'Sino'], ['Grito', 'Sino', 'Chuva']])
  // Drawn again after another investigation opened
  arrangeFields(form, session({ scenes: [{ id: 9, name: 'Farol' }] }))
  expect(form.querySelectorAll('datalist')).toHaveLength(3)
  expect(form.querySelector('datalist').options.map(({ value }) => value)).toEqual(['Farol'])
})
