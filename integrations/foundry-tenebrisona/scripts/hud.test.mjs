import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addHudButton, createHud, createPanel, markHudButton } from './hud.mjs'
import { completeState } from './logic.mjs'
import { buttonOf, createPage, harvey, session, text } from './fake-dom.test.helper.mjs'

let page, sent, panel
const press = (words) => buttonOf(panel.element, words).click()
beforeEach(() => {
  page = createPage()
  vi.stubGlobal('document', page)
  sent = []
  panel = createPanel({ text, perform: async (event) => sent.push(event) > 0 })
  page.body.append(panel.element)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('offers the investigations while there is no session', () => {
  panel.update(null, true, { activeInvestigation: null, investigations: [{ id: 7, title: 'Corbitt', type: 'oneshot' }] })
  press('Lobby.open')
  press('Hud.stop')
  expect(sent).toEqual([{ type: 'investigation.open', id: 7 }])
  panel.update(null, false)
  expect(panel.element.querySelector('.tenebrisona-lobby').hidden).toBe(true)
  expect(panel.element.querySelector('.tenebrisona-status').textContent).toBe('Hud.disconnected')
})

it('asks for the opposite of what the session has in the header', () => {
  panel.update(session({ submix: { ...session().submix, dialogueMode: true, sfxMuted: true } }), true)
  for (const words of ['Hud.dialogue', 'Hud.muteLabel_music', 'Hud.muteLabel_sfx', 'Hud.pause', 'Hud.stop']) press(words)
  expect(sent).toEqual([
    { type: 'submix.dialogue', active: false }, { type: 'submix.mute', channel: 'music', muted: true }, { type: 'submix.mute', channel: 'sfx', muted: false },
    { type: 'session.pause', paused: true }, { type: 'audio.stop_all' }
  ])
  panel.update(session({ isLive: false }), true)
  expect(buttonOf(panel.element, 'Hud.pause').disabled).toBe(true)
})

describe('the stage', () => {
  it('plays, stops and strikes only in the atmosphere that is on', () => {
    panel.update(session(), true)
    press('Porão')
    press('Hud.sting')
    const [porao, rua] = session().scenes
    panel.update(session({ scenes: [{ ...porao, isActive: true }, rua] }), true)
    press('Porão')
    press('Hud.sting')
    press('Jazz')
    press('Hud.next')
    press('Chuva')
    press('2Sino')
    expect(sent).toEqual([
      { type: 'scene.play', nameOrId: 1 }, { type: 'scene.stop', id: 1 }, { type: 'scene.sting' }, { type: 'playlist.toggle', id: 3 },
      { type: 'loop.toggle', id: 4 }, { type: 'effect.fire', id: 6 }
    ])
  })

  it('sends a volume while it is dragged, and does not pull it back', () => {
    vi.useFakeTimers()
    panel.update(session(), true)
    const volume = panel.element.querySelector('[type="range"]')
    for (const value of [0.6, 0.7, 0.8]) {
      volume.value = value
      volume.fire('input')
    }
    panel.update(session(), true)
    expect(volume.valueAsNumber).toBe(0.8)
    vi.advanceTimersByTime(1000)
    expect(sent.map((event) => event.volume)).toEqual([0.6, 0.8])
    volume.fire('change')
    panel.update(session(), true)
    expect(volume.valueAsNumber).toBe(0.5)
  })

  it('lets every sound be dragged with its cue', () => {
    panel.update(session(), true)
    const drag = (words) => {
      let data
      buttonOf(panel.element, words).fire('dragstart', { dataTransfer: { setData: (_type, value) => { data = JSON.parse(value) } } })
      return data
    }
    expect(['Porão', 'Jazz', 'Chuva', '1Grito'].map(drag)).toEqual([
      { type: 'Tenebrisona', action: 'scene', id: 1, name: 'Porão', cue: 'scene:Porão' }, { type: 'Tenebrisona', action: 'playlist', id: 3, name: 'Jazz', cue: 'playlist:Jazz' },
      { type: 'Tenebrisona', action: 'loop', id: 4, name: 'Chuva', cue: 'loop:Chuva' }, { type: 'Tenebrisona', action: 'effect', id: 5, name: 'Grito', cue: 'effect:Grito' }
    ])
  })
})

it('opens with the session of an app before version 0.5', () => {
  const { groupSanity, groupThreshold, mythosLevel, isVacuum, isPushing, chase } = session()
  const old = { groupSanity, groupThreshold, mythosLevel, isVacuum, isPushing, chase, scenes: [{ id: 1, name: 'Porão', kind: 'continuous' }], investigators: [{ id: 1, externalId: null, characterName: 'Harvey', sanity: 60, maxSanity: 99, isDead: false, phase: 'sane' }] }
  panel.update(completeState(old), true)
  press('Porão')
  expect(sent).toEqual([{ type: 'scene.play', nameOrId: 1 }])
})

it('runs the tension and the chase', () => {
  panel.update(session(), true)
  for (const words of ['Hud.mythos 3', 'Hud.vacuum', 'Hud.success', 'Hud.hold', 'Hud.start']) press(words)
  panel.update(session({ isPushing: true, chase: { isActive: true, role: 'pursue', style: 'vehicle', distance: 4, round: 2 } }), true)
  for (const words of ['Hud.success', 'Hud.fail', 'Hud.hold', 'Hud.distance 1', 'Hud.obstacleFailed', 'Hud.obstacleCleared', 'Hud.caught']) press(words)
  expect(sent).toEqual([
    { type: 'mythos.level', level: 3 }, { type: 'mythos.vacuum', active: true }, { type: 'roll.push_start' }, { type: 'chase.start', style: 'foot', role: 'flee' },
    { type: 'roll.push_end', result: 'success' }, { type: 'roll.push_end', result: 'fail' }, { type: 'roll.push_end', result: null },
    { type: 'chase.distance', distance: 1 }, { type: 'chase.obstacle', result: 'failed' }, { type: 'chase.obstacle', result: 'cleared' }, { type: 'chase.end', outcome: 'caught' }
  ])
  expect(buttonOf(panel.element, 'Hud.distance 4').getAttribute('aria-pressed')).toBe('true')
})

describe('the cast', () => {
  const who = { externalId: 'Actor.h', characterName: 'Harvey' }
  const show = (changed) => panel.update(session({ investigators: [{ ...harvey, ...changed }] }), true)

  it('changes the Sanity, and asks for the INT roll and the bout only when they are due', () => {
    show({})
    for (const words of ['Hud.sanity -1', 'Hud.sanity -5', 'Hud.sanity +1']) press(words)
    expect(buttonOf(panel.element, 'Hud.intPassed').closest('[hidden]')).not.toBeNull()
    expect(buttonOf(panel.element, 'Hud.boutStart').hidden).toBe(true)
    show({ phase: 'int_check' })
    expect(buttonOf(panel.element, 'Hud.intPassed').closest('[hidden]')?.getAttribute('role')).toBe('tabpanel')
    press('Hud.intPassed')
    show({ phase: 'bout_due' })
    panel.element.querySelectorAll('select').find((node) => node.getAttribute('aria-label') === 'Hud.boutKind').value = 'mania'
    press('Hud.boutStart')
    show({ phase: 'bout', bout: { kind: 'mania', rounds: 4 } })
    press('Hud.boutEnd')
    expect(sent).toEqual([
      { type: 'sanity.loss', ...who, points: 1 }, { type: 'sanity.loss', ...who, points: 5 }, { type: 'sanity.gain', ...who, points: 1 },
      { type: 'sanity.int_check', ...who, passed: true }, { type: 'sanity.bout', ...who, kind: 'mania' }, { type: 'sanity.bout_end', ...who }
    ])
  })

  it('whispers a bout or a sound, and only with a listener', () => {
    show({})
    const select = panel.element.querySelector('.tenebrisona-whisper select')
    for (const value of ['bout:', 'bout:phobia', 'asset:5']) {
      select.value = value
      press('Whisper.send')
    }
    show({ hasWhisperListener: false })
    press('Whisper.send')
    expect(sent).toEqual([
      { type: 'whisper.cue', ...who, kind: 'bout' }, { type: 'whisper.cue', ...who, kind: 'bout', bout: 'phobia' }, { type: 'whisper.cue', ...who, kind: 'asset', assetId: 5 }
    ])
  })
})

it('keeps the elements and the focus when the session changes', () => {
  panel.update(session(), true)
  const button = buttonOf(panel.element, 'Hud.sanity -1')
  button.focus()
  panel.update(session({ investigators: [{ ...harvey, id: 9, characterName: 'Irene' }, { ...harvey, sanity: 59 }] }), true)
  expect(page.activeElement).toBe(button)
  expect(button.isConnected).toBe(true)
})

it('changes the tab with the arrows', () => {
  const [stage, tension] = panel.element.querySelectorAll('[role="tab"]')
  stage.fire('keydown', { key: 'ArrowRight' })
  expect(tension.getAttribute('aria-selected')).toBe('true')
  expect(panel.element.querySelectorAll('[role="tabpanel"]').map(({ hidden }) => hidden)).toEqual([true, false, true])
})

it('opens one window, also when Foundry makes another, and marks the button of the map', async () => {
  const renders = []
  vi.stubGlobal('foundry', { applications: { api: { ApplicationV2: class { async render() { renders.push(this); this.rendered = true; await this._renderHTML() } close() { this.rendered = false } } } } })
  const hud = createHud({ text, perform: async () => true, readState: () => null, isConnected: () => false })
  await hud.toggle()
  hud.toggle()
  await hud.open()
  expect(renders).toHaveLength(2)
  expect(renders[0]).toBe(renders[1])

  const controls = { tokens: { tools: {} } }
  addHudButton(controls, { text, toggle: hud.toggle, status: 'live' })
  expect(controls.tokens.tools.tenebrisona.title).toBe('Hud.open: Status.short_live')
  const bar = page.createElement('aside')
  const tool = page.createElement('button')
  bar.id = 'scene-controls'
  tool.setAttribute('data-tool', 'tenebrisona')
  bar.append(tool)
  page.body.append(bar)
  markHudButton(text, 'live')
  expect([tool.classList.contains('tenebrisona-live'), tool.getAttribute('aria-label')]).toEqual([true, 'Hud.open: Status.short_live'])
})
