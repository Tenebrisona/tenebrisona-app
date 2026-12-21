import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAudioStore } from '../../state/audio.store'
import { useInvestigationStore } from '../investigations/investigation.store'
import { useSessionLogStore } from '../investigations/session-log.store'
import type { InvestigationSummary, SessionEventType, SessionLog } from '../../shared/types/investigation.types'
import type { SessionLogInput } from '../../shared/types/ipc'
import { changeSessionMode, closeInterrupted, setPaused, togglePause, usePauseStore } from './session-mode'

vi.mock('../soundboard/scene-player', () => ({ cancelScene: () => {} }))
const stopVoice = vi.hoisted(() => vi.fn())
vi.mock('../../audio/VoiceModulator', () => ({ VoiceModulator: { stop: stopVoice } }))

let saved: SessionLogInput[]
let log: SessionLog[]
const row = (event_type: SessionEventType, timestamp: string): SessionLog =>
  ({ id: log.length + 1, investigation_id: 1, event_type, timestamp, payload_json: null })
const types = () => saved.map(({ event_type }) => event_type)

beforeEach(() => {
  saved = []
  log = []
  vi.stubGlobal('window', {
    api: {
      logEvent: async (batch: SessionLogInput[]) => void saved.push(...batch),
      getSessionLog: async () => log
    }
  })
  useAudioStore.setState({ sessionMode: 'prep' })
  useSessionLogStore.setState({ pending: [] })
  usePauseStore.setState({ isPaused: false })
  useInvestigationStore.setState({ activeInvestigation: { id: 1 } as InvestigationSummary })
})
afterEach(() => vi.unstubAllGlobals())

const saving = () => useSessionLogStore.getState().flush()

it('saves each start, pause and end at once', async () => {
  changeSessionMode('live')
  await saving()
  expect(types()).toEqual(['session_start'])
  togglePause()
  await saving()
  togglePause()
  await saving()
  expect(types()).toEqual(['session_start', 'session_pause', 'session_resume'])
})

it('pauses as the tabletop asks, only when it changes something, and never in Preparo', async () => {
  setPaused(true)
  expect(usePauseStore.getState().isPaused).toBe(false)
  changeSessionMode('live')
  for (const isPaused of [false, true, true, false]) setPaused(isPaused)
  await saving()
  expect(types()).toEqual(['session_start', 'session_pause', 'session_resume'])
})

it('ends a paused session on the way back to Preparo, and starts the next one running', async () => {
  changeSessionMode('live')
  togglePause()
  changeSessionMode('prep')
  expect(usePauseStore.getState().isPaused).toBe(false)
  togglePause()
  await saving()
  expect(types()).toEqual(['session_start', 'session_pause', 'session_end'])
})

it('closes the microphone on the way to an Ao Vivo without the voices', () => {
  stopVoice.mockClear()
  changeSessionMode('live')
  expect(stopVoice).not.toHaveBeenCalled()
  changeSessionMode('prep')
  useInvestigationStore.setState({ activeInvestigation: { id: 1, live_voice_enabled: 0 } as InvestigationSummary })
  changeSessionMode('live')
  expect(stopVoice).toHaveBeenCalledOnce()
})

describe('closeInterrupted', () => {
  it('ends, at its last event, an Ao Vivo that the app never ended, and only once', async () => {
    log = [row('session_start', '2026-12-22 20:00:00.000'), row('sfx_fired', '2026-12-22 20:30:00.500')]
    await Promise.all([closeInterrupted(1), closeInterrupted(1)])
    expect(saved).toEqual([{
      investigation_id: 1, event_type: 'session_end', payload_json: '{"interrupted":true}',
      timestamp: '2026-12-22T20:30:00.500Z'
    }])
  })

  it('leaves alone one that ended, and one going on', async () => {
    log = [row('session_start', '2026-12-22 20:00:00.000'), row('session_end', '2026-12-22 21:00:00.000')]
    await closeInterrupted(1)
    log = [log[0]]
    useAudioStore.setState({ sessionMode: 'live' })
    await closeInterrupted(1)
    expect(saved).toEqual([])
  })
})
