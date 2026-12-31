/** What the module puts in the windows of Foundry: the settings, the playlists, the sheets and the cards. */
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createConfigPanel } from './config-app.mjs'
import { make } from './dom.mjs'
import { createReceipts, pairsOf } from './logic.mjs'
import { createSheetParts } from './sheets.mjs'
import { createPlaylistPlate } from './sidebar.mjs'
import { buttonOf, createPage, harvey, session, text } from './fake-dom.test.helper.mjs'

let page, sent, state
const perform = async (event) => sent.push(event) > 0
const who = { externalId: 'Actor.h', characterName: 'Harvey' }
const actor = {
  id: 'h', uuid: 'Actor.h', name: 'Harvey', type: 'character', isToken: false, hasPlayerOwner: true, items: [],
  system: { attribs: { san: { value: 54, dailyLoss: 6 } } }, testUserPermission: (user) => user.id === 'ana'
}
beforeEach(() => {
  page = createPage()
  vi.stubGlobal('document', page)
  vi.stubGlobal('game', { user: { isGM: true } })
  sent = []
  state = session()
})
afterEach(() => vi.unstubAllGlobals())

it('takes every colour from a token, and draws no strip on a single side', () => {
  const [, ...rules] = readFileSync(new URL('../styles/tenebrisona.css', import.meta.url), 'utf8').split('}')
  expect(rules.join('}')).not.toMatch(/#[\da-f]{3,8}\s*[;,)]|border-(?:left|right|top):|inset 0 -?[1-9]\d*px 0 /i)
})

describe('the settings', () => {
  const users = [{ id: 'gm', name: 'GM', isGM: true, active: true }, { id: 'ana', name: 'Ana', isGM: false, active: true }]
  const pairs = (changed) => pairsOf({ actors: [actor, { ...actor, id: 'n', uuid: 'Actor.n', hasPlayerOwner: false }], users, tokens: [{ actorId: 'h', actorLink: false }], state, isReady: () => false, ...changed })

  it('tells who is linked, who hears, and whose token is a copy', () => {
    expect(pairs()[0]).toEqual({ id: 'Actor.h', name: 'Harvey', sanity: 54, isIn: true, link: 'linked', choice: 'link:1', canBeNew: false, hasOwner: true, hasLooseToken: true, players: [{ name: 'Ana', isReady: false }] })
    // Without an owner it is on the list too, last, for the Keeper to choose
    expect(pairs()[1]).toMatchObject({ id: 'Actor.n', isIn: false, link: 'out', choice: '', hasOwner: false, hasLooseToken: false })
    expect(pairs({ state: session({ investigators: [{ ...harvey, externalId: null, characterName: 'HARVEY' }] }) })[0]).toMatchObject({ link: 'stranger', choice: 'link:1' })
    expect(pairs({ state: session({ investigators: [] }), tokens: undefined, isReady: () => true })[0]).toMatchObject({ link: 'stranger', choice: 'new', hasLooseToken: false, players: [{ isReady: true }] })
    expect(pairs({ state: null })[0].link).toBe('unknown')
  })

  it('hides the token, saves what changes and tries again', async () => {
    const settings = { enabled: true, token: 'secret', port: 6768, autoSanity: true }
    const saved = []
    const reconnect = vi.fn()
    const importParty = vi.fn(async () => true)
    let status = 'disconnected'
    const panel = createConfigPanel({
      text, perform, reconnect, importParty, readSetting: (key) => settings[key] ?? false, saveSetting: async (key, value) => { settings[key] = value; saved.push([key, value]) },
      readDiagnosis: () => ({ status, appVersion: status === 'connected' ? '0.5.0' : undefined, moduleVersion: '2.0.0' }),
      readLobby: () => ({ activeInvestigation: null, investigations: [{ id: 7, title: 'Corbitt', type: 'campaign' }] }), readPairs: pairs, readPeople: () => (status === 'connected' ? state.investigators : null), isConnected: () => status === 'connected'
    })
    page.body.append(panel.element)
    const token = panel.element.querySelector('#tenebrisona-config-token')
    expect([token.type, token.value]).toEqual(['password', 'secret'])
    buttonOf(panel.element, 'Config.showToken').click()
    expect(token.type).toBe('text')
    expect(panel.element.textContent).toContain('Diagnosis.disconnected_why')
    expect(panel.element.textContent).toContain('Config.needsBridge')
    expect(buttonOf(panel.element, 'Config.import').disabled).toBe(true)

    const port = panel.element.querySelector('#tenebrisona-config-port')
    port.value = 80
    await port.fire('change')
    expect(port.valueAsNumber).toBe(6768)
    token.focus()
    token.value = ' new '
    panel.update()
    expect(token.value).toBe(' new ')
    await buttonOf(panel.element, 'Config.test').click()
    expect(saved).toEqual([['token', 'new'], ['port', 6768]])
    expect(reconnect).toHaveBeenCalledOnce()

    status = 'connected'
    panel.update()
    expect(panel.element.textContent).toContain('Config.versions{"app":"0.5.0","module":"2.0.0"}')
    buttonOf(panel.element, 'Lobby.open').click()
    const [, other] = panel.element.querySelectorAll('.tenebrisona-person')
    expect(other.textContent).toContain('Config.noOwner')
    other.querySelector('select').value = 'link:1'
    await other.querySelector('select').fire('change')
    panel.update()
    expect(other.querySelector('select').value).toBe('link:1')
    await buttonOf(panel.element, 'Config.import').click()
    expect([...importParty.mock.calls[0][0]]).toEqual([['Actor.n', 'link:1']])
    expect(other.querySelector('select').value).toBe('')
    expect(sent).toEqual([{ type: 'investigation.open', id: 7 }])
    expect(importParty).toHaveBeenCalledOnce()
    expect(panel.element.querySelector('.tenebrisona-person .tenebrisona-warning').hidden).toBe(false)
  })
})

it('puts one plate on top of the playlists, which follows the session', () => {
  let summary = 'live'
  const open = vi.fn()
  const plate = createPlaylistPlate({ text, perform, open, readState: () => state, readSummary: () => summary })
  const root = make('section', {}, make('header', { class: 'directory-header' }))
  page.body.append(root)
  plate.add(root)
  plate.add(root)
  expect(root.children.map(({ className }) => className.split(' ')[0])).toEqual(['tenebrisona-plate', 'directory-header'])
  state = session({ playlists: [{ id: 3, name: 'Jazz', isPlaying: true, currentTrack: 'Blue' }], isVacuum: true })
  plate.refresh()
  expect(root.textContent).toContain('Jazz: Blue')
  for (const words of ['Hud.dialogue', 'Hud.vacuum', 'Hud.openShort']) buttonOf(root, words).click()
  expect(sent).toEqual([{ type: 'submix.dialogue', active: true }, { type: 'mythos.vacuum', active: false }])
  expect(open).toHaveBeenCalledOnce()
  state = null
  summary = 'off'
  plate.refresh()
  buttonOf(root, 'Hud.vacuum').click()
  expect(sent).toHaveLength(2)
})

describe('the sheets and the cards', () => {
  const openCast = vi.fn()
  const parts = (receipts = createReceipts()) => createSheetParts({ text, perform, readState: () => state, isConnected: () => true, openCast, findActor: (uuid) => (uuid === actor.uuid ? actor : null), receipts })
  const sheet = () => {
    const root = make('form', {}, make('header', { class: 'window-header' }, make('button', { class: 'header-control' })))
    page.body.append(root)
    return root
  }

  it('gives the sheet a seal with the quick actions', () => {
    const { addToSheet, refresh } = parts()
    const root = sheet()
    addToSheet({ document: actor }, root)
    addToSheet({ document: actor }, root)
    expect(root.querySelectorAll('.tenebrisona-seal')).toHaveLength(1)
    const seal = root.querySelector('.tenebrisona-seal')
    expect(seal.textContent).toBe('Sheet.ready')
    seal.click()
    expect(root.querySelector('.tenebrisona-menu').hidden).toBe(false)
    for (const words of ['Whisper.send', 'Hud.boutStart', 'Sheet.sync']) buttonOf(root, words).click()
    expect(sent).toMatchObject([{ type: 'whisper.cue', ...who, kind: 'bout' }, { type: 'sanity.bout', ...who }, { type: 'investigator.sync', ...who, sanity: 54, dayLoss: 6 }])
    state = session({ investigators: [{ ...harvey, hasWhisperListener: false }] })
    refresh()
    expect(seal.textContent).toBe('Sheet.linked')
    state = null
    refresh()
    expect(seal.textContent).toBe('Sheet.noSession')
  })

  it('closes the menu with Escape or a click outside, and leaves the sheet and its keys alone', () => {
    const root = sheet()
    parts().addToSheet({ document: actor }, root)
    const seal = root.querySelector('.tenebrisona-seal')
    const menu = root.querySelector('.tenebrisona-menu')
    const escape = { key: 'Escape', preventDefault: vi.fn(), stopPropagation: vi.fn() }
    seal.click()
    expect(menu.contains(page.activeElement)).toBe(true)
    page.listeners.get('pointerdown')({ target: menu.querySelector('button') })
    expect(menu.hidden).toBe(false)
    page.listeners.get('keydown')(escape)
    expect([menu.hidden, seal.getAttribute('aria-expanded'), page.activeElement]).toEqual([true, 'false', seal])
    expect(escape.stopPropagation).toHaveBeenCalledOnce()
    seal.click()
    page.listeners.get('pointerdown')({ target: root })
    expect(menu.hidden).toBe(true)
    expect(page.listeners.size).toBe(0)
    // A sheet that was closed with the menu open does not hold the key
    seal.click()
    root.remove()
    page.listeners.get('keydown')(escape)
    expect(escape.stopPropagation).toHaveBeenCalledOnce()
    expect(page.listeners.size).toBe(0)
  })

  it('leaves the sheets of others alone', () => {
    const { addToSheet } = parts()
    const root = sheet()
    addToSheet({ document: { type: 'npc' } }, root)
    game.user.isGM = false
    addToSheet({ document: actor }, root)
    expect(root.querySelector('.tenebrisona-seal')).toBeNull()
  })

  it('tells the Keeper that a sheet takes no part, and opens the list where they choose', () => {
    const root = sheet()
    parts().addToSheet({ document: { ...actor, hasPlayerOwner: false } }, root)
    const seal = root.querySelector('.tenebrisona-seal')
    expect(seal.textContent).toBe('Sheet.out')
    seal.click()
    expect(root.textContent).toContain('Sheet.outHint')
    buttonOf(root, 'Hud.openCast').click()
    expect(openCast).toHaveBeenCalledOnce()
  })

  it('confirms the loss and the bout in the card, and sends the bout again with another sound', async () => {
    const receipts = createReceipts()
    const { addToCard, refresh } = parts(receipts)
    const load = { as: 'CoC7SanCheckCard', actorUuid: 'Actor.h', sanLossApplied: true, sanLossFinal: 6, boutOfMadnessResolved: true, boutRealTime: true, boutDuration: 4, boutResult: { name: '', description: 'Fobia' } }
    const card = make('li', {}, make('div', { class: 'message-content' }))
    page.body.append(card)
    addToCard({ id: 'm', flags: { CoC7: { load } } }, card)
    expect(card.textContent).toContain('Card.lossUnknown · Card.boutUnknown')
    receipts.loss('Actor.h')
    receipts.card('m', 'Actor.h')
    refresh()
    expect(card.textContent).toContain('Card.lossSent · Card.boutUnknown')
    card.querySelector('select').value = 'mania'
    await buttonOf(card, 'Card.resend').click()
    expect(sent).toEqual([{ type: 'sanity.bout', ...who, kind: 'mania', rounds: 4 }])
    expect(card.textContent).toContain('Card.lossSent · Card.boutSent')

    const other = make('li', {}, make('div', { class: 'message-content' }))
    addToCard({ id: 'n', flags: { CoC7: { load: { ...load, as: 'CoC7Check' } } } }, other)
    addToCard({ id: 'n', flags: { CoC7: { load: { ...load, sanLossApplied: false, boutOfMadnessResolved: false } } } }, other)
    expect(other.querySelector('.tenebrisona-card')).toBeNull()
  })
})
