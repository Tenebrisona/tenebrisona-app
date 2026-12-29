import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Asset, Investigator } from '../../shared/types/investigation.types'
import { useSessionLogStore } from '../investigations/session-log.store'
import { whisperTo } from './whisper-control'

const { sendWhisper, listenerOf } = vi.hoisted(() => ({ sendWhisper: vi.fn(), listenerOf: vi.fn() }))
vi.mock('../../state/whisper.store', () => ({ sendWhisper, listenerOf, useWhisperStore: { getState: () => ({}) } }))

const harvey = { id: 2, character_name: 'Harvey', investigation_id: 1 } as Investigator
const addEntry = vi.fn()
beforeEach(() => {
  for (const mock of [sendWhisper, listenerOf, addEntry]) mock.mockReset()
  sendWhisper.mockResolvedValue({ cueId: 'x' })
  listenerOf.mockReturnValue({})
  useSessionLogStore.setState({ addEntry })
})
afterEach(() => vi.restoreAllMocks())

it('whispers a bout or a sound, and writes it in the timeline once the player has it', async () => {
  await whisperTo(harvey, { bout: 'mania' })
  await whisperTo(harvey, { asset: { id: 7, title: 'Passos' } as Asset })
  expect(sendWhisper.mock.calls).toEqual([[2, { kind: 'bout', bout: 'mania', seconds: 8 }], [2, { kind: 'asset', assetId: 7 }]])
  expect(addEntry.mock.calls).toEqual([
    [1, 'whisper_sent', { investigatorId: 2, name: 'Harvey', title: 'Mania' }], [1, 'whisper_sent', { investigatorId: 2, name: 'Harvey', title: 'Passos' }]
  ])
})

it('plays nothing when nobody listens, and writes nothing when nobody confirms', async () => {
  listenerOf.mockReturnValue(undefined)
  await whisperTo(harvey, { bout: 'mania' })
  expect(sendWhisper).not.toHaveBeenCalled()
  listenerOf.mockReturnValue({})
  sendWhisper.mockResolvedValue({ cueId: null })
  await whisperTo(harvey, { bout: 'mania' })
  expect(addEntry).not.toHaveBeenCalled()
})
