import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listenToCues, registerCues } from './cues.mjs'
import { DRAG_TYPE, dragDataOf, onHotbarDrop, textOfDrop } from './hotbar.mjs'
import { eventOfKey, registerKeys } from './keybindings.mjs'
import { cueOf, cueText, parseCue, resolveCue, rosterOf } from './logic.mjs'
import { addDropPlugin, addMenu } from './prosemirror.mjs'
import { createPage, session, text } from './fake-dom.test.helper.mjs'

let page
beforeEach(() => {
  page = createPage()
  vi.stubGlobal('document', page)
  vi.stubGlobal('game', { user: { isGM: true } })
})
afterEach(() => vi.unstubAllGlobals())

it('reads the new cues, and finds what they name in the session', () => {
  const resolved = (cue) => resolveCue(parseCue(cue), session())
  expect(['effect:grito', 'effect:6', 'playlist:Jazz', 'loop:CHUVA', 'scene:Porão', 'dialogue:on', 'dialogue:off', 'sting'].map(resolved)).toEqual([
    { type: 'effect.fire', id: 5 }, { type: 'effect.fire', id: 6 }, { type: 'playlist.toggle', id: 3 }, { type: 'loop.toggle', id: 4 },
    { type: 'scene.play', nameOrId: 'Porão' }, { type: 'submix.dialogue', active: true }, { type: 'submix.dialogue', active: false }, { type: 'scene.sting' }
  ])
  expect(resolved('effect:Trovão')).toBeNull()
  expect(resolved('scene:Sótão')).toBeNull()
  expect(resolveCue(parseCue('scene:Sótão'), session({ scenes: Array.from({ length: 200 }, (_, id) => ({ id, name: `S${id}` })) }))).not.toBeNull()
  expect(['effect:', 'dialogue', 'dialogue:maybe', 'sting:now'].map(parseCue)).toEqual([null, null, null, null])
})

it('does not tell again the insanities of who is linked', () => {
  const member = { externalId: 'Actor.h', characterName: 'Harvey', sanity: 54, dayLoss: 6, isTemporary: true }
  const stranger = { ...member, externalId: 'Actor.x' }
  expect(rosterOf({ type: 'party.sync', members: [member, stranger] }, session()).members).toEqual([{ externalId: 'Actor.h', characterName: 'Harvey', sanity: 54 }, stranger])
})

it('writes a name that leads back to the same item, or its number', () => {
  const twins = [{ id: 1, name: 'Rua' }, { id: 2, name: 'rua' }, { id: 3, name: 'A [porta]' }, { id: 4, name: '5' }, { id: 5, name: 'Cais' }]
  expect(twins.map((item) => cueOf('scene', item, twins)).slice(1, 3)).toEqual(['scene:2', 'scene:3'])
  for (const item of twins.slice(1)) expect(resolveCue({ type: 'effect.fire', name: cueOf('effect', item, twins).slice(7) }, { effects: twins })).toEqual({ type: 'effect.fire', id: item.id })
  expect(cueText('effect:5', 'Um } grito\nalto')).toBe('@Tenebrisona[effect:5]{Um   grito alto}')
})

it('makes a button for the Keeper that sends the cue', async () => {
  vi.stubGlobal('CONFIG', { TextEditor: { enrichers: [] } })
  registerCues(text)
  const [{ pattern, enricher }] = CONFIG.TextEditor.enrichers
  const [match] = [...'@Tenebrisona[effect:Grito]{Gritar}'.matchAll(pattern)]
  const button = enricher(match)
  expect([button.tagName, button.textContent]).toEqual(['BUTTON', 'Gritar'])
  const sent = []
  listenToCues(async (event) => sent.push(event) > 0, text)
  page.body.append(button)
  page.listeners.get('click')({ target: button, preventDefault() {}, stopPropagation() {} })
  await vi.waitFor(() => expect(button.classList.contains('is-done')).toBe(true))
  expect(sent).toEqual([{ type: 'effect.fire', name: 'Grito' }])
  game.user.isGM = false
  expect(enricher(match).tagName).toBe('SPAN')
})

describe('what is dragged out of the panel', () => {
  const data = dragDataOf('effect', session().effects[0], session().effects)

  it('becomes a macro of the hotbar, once', async () => {
    const [macros, placed] = [[], []]
    vi.stubGlobal('foundry', { documents: { Macro: { implementation: { create: async (macro) => (macros.push(macro), macro) } } } })
    Object.assign(game, { macros, user: { isGM: true, assignHotbarMacro: async (macro, slot) => placed.push([macro.name, slot]) } })
    expect(onHotbarDrop({}, data, 3)).toBe(false)
    await vi.waitFor(() => expect(placed).toEqual([['Grito', 3]]))
    expect(macros[0]).toMatchObject({ type: 'script', command: 'game.tenebrisona.cue("effect:Grito")' })
    onHotbarDrop({}, data, 4)
    await vi.waitFor(() => expect(placed).toHaveLength(2))
    onHotbarDrop({ locked: true }, data, 5)
    onHotbarDrop({}, { ...data, cue: 'x"); alert(1); ("' }, 5)
    await Promise.resolve()
    expect([macros.length, placed.length]).toEqual([1, 2])
    expect(onHotbarDrop({}, { type: 'Item' }, 1)).toBe(true)
  })

  it('becomes a cue in a journal, before the plugin of Foundry sees it', () => {
    expect(textOfDrop(JSON.stringify(data))).toBe('@Tenebrisona[effect:Grito]{Grito}')
    expect([textOfDrop('{"type":"Actor"}'), textOfDrop('words')]).toEqual([null, null])
    vi.stubGlobal('ProseMirror', { Plugin: class { constructor(spec) { this.spec = spec } } })
    const plugins = { drop: 1 }
    addDropPlugin(plugins)
    expect(Object.keys(plugins)).toEqual(['tenebrisona', 'drop'])
    const view = { posAtCoords: () => ({ pos: 8 }), dispatch: vi.fn(), state: { tr: { insertText: (...args) => args } } }
    const drop = (json) => plugins.tenebrisona.spec.props.handleDrop(view, { dataTransfer: { getData: () => json }, preventDefault() {}, stopPropagation() {} })
    expect([drop('{"type":"Actor"}'), drop(JSON.stringify(data))]).toEqual([false, true])
    expect(view.dispatch.mock.calls).toEqual([[['@Tenebrisona[effect:Grito]{Grito}', 8]]])
    expect(data.type).toBe(DRAG_TYPE)
  })
})

it('offers the session in the menu of the journals, without HTML of the names', () => {
  const menus = { format: {} }
  addMenu(menus, { text, state: session({ scenes: [{ id: 1, name: '<b>Porão</b>' }] }) })
  const { entries } = menus.tenebrisona
  expect(entries.map(({ title }) => title)).toEqual(['scenes', 'effects', 'playlists', 'loops', 'mythos', 'vacuum', 'dialogue', 'chase', 'others'].map((key) => `Menu.${key}`))
  expect(entries[0].children[0].title).toBe('&#60;b&#62;Porão&#60;/b&#62;')
  const write = (entry) => {
    let words
    entry.cmd({ tr: { insertText: (value) => value } }, (value) => { words = value })
    return words
  }
  for (const entry of entries.flatMap(({ children }) => children)) expect(parseCue(/\[(.*?)\]/.exec(write(entry))[1]), entry.title).not.toBeNull()
  addMenu(menus, { text, state: null })
  expect(menus.tenebrisona.entries).toHaveLength(5)
})

it('registers a key for each control, only for the Keeper', () => {
  const keys = new Map()
  game.keybindings = { register: (_module, action, options) => keys.set(action, options) }
  const sent = []
  const togglePanel = vi.fn()
  let state = session()
  registerKeys('tenebrisona-vtt', { perform: async (event) => sent.push(event), readState: () => state, togglePanel })
  const combos = [...keys.values()].map(({ editable: [{ key, modifiers }], restricted }) => `${modifiers.join('+')}+${key} ${restricted}`)
  expect(new Set(combos).size).toBe(9)
  expect(combos.every((combo) => /^Alt\+Shift\+\w+ true$/.test(combo))).toBe(true)
  for (const { onDown } of keys.values()) expect(onDown()).toBe(true)
  state = session({ isPushing: true, isVacuum: true })
  keys.get('push').onDown()
  keys.get('vacuum').onDown()
  expect(togglePanel).toHaveBeenCalledOnce()
  expect(sent).toEqual([
    { type: 'submix.dialogue', active: true }, { type: 'mythos.level', level: 1 }, { type: 'mythos.level', level: 2 }, { type: 'mythos.level', level: 3 },
    { type: 'mythos.vacuum', active: true }, { type: 'roll.push_start' }, { type: 'scene.sting' }, { type: 'audio.stop_all' },
    { type: 'roll.push_end', result: null }, { type: 'mythos.vacuum', active: false }
  ])
  expect(eventOfKey('unknown', state)).toBeNull()
})
