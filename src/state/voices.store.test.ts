import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { VOICE_PARAM_IDS, VOICE_PARAM_RANGES } from '../shared/voice-presets'
import type { CustomVoicePreset } from '../shared/voice-presets'

const api = { getVoicePresets: vi.fn(), createVoicePreset: vi.fn(), updateVoicePreset: vi.fn(), deleteVoicePreset: vi.fn(), exportVoicePreset: vi.fn(), importVoicePreset: vi.fn() }
let store: typeof import('./voices.store').useVoicesStore

const voice = (id: number, change: object = {}) => ({
  ...Object.fromEntries(VOICE_PARAM_IDS.map((param) => [param, VOICE_PARAM_RANGES[param].neutral])),
  id, name: `Voz ${id}`, quick_knobs: ['pitch_semitones', 'reverb_mix'], is_builtin: 0, created_at: '', updated_at: '', ...change
}) as CustomVoicePreset
const names = () => store.getState().voices.map(({ name }) => name)

beforeEach(async () => {
  vi.useFakeTimers()
  vi.resetModules()
  vi.stubGlobal('window', { api })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  for (const mock of Object.values(api)) mock.mockReset().mockResolvedValue(undefined)
  api.getVoicePresets.mockResolvedValue([voice(1), voice(2)])
  store = (await import('./voices.store')).useVoicesStore
  await store.getState().load()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('keeps the voices that cannot be played apart', async () => {
  api.getVoicePresets.mockResolvedValue([
    voice(1), voice(2, { reverb_mix: 7 }), voice(3, { eq_low_db: null }), voice(4, { quick_knobs: ['what', 'reverb_mix'] })
  ])
  await store.getState().load()
  expect(names()).toEqual(['Voz 1'])
  expect(store.getState().broken.map(({ id }) => id)).toEqual([2, 3, 4])
})

it('uses a change at once and saves many of them together', async () => {
  store.getState().change(1, { reverb_mix: 0.1 })
  store.getState().change(1, { reverb_mix: 0.2 })
  store.getState().change(1, { name: 'Coisa' })
  expect(store.getState().voices[0]).toMatchObject({ reverb_mix: 0.2, name: 'Coisa' })
  expect(api.updateVoicePreset).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1000)
  expect(api.updateVoicePreset.mock.calls).toEqual([[1, { reverb_mix: 0.2, name: 'Coisa' }]])
})

it('keeps what could not be saved in use, says so, and saves it later without undoing newer changes', async () => {
  api.updateVoicePreset.mockRejectedValueOnce(new Error('disk'))
  store.getState().change(1, { reverb_mix: 0.2, pitch_semitones: 3 })
  await vi.advanceTimersByTimeAsync(1000)
  expect(store.getState()).toMatchObject({ hasSaveError: true, voices: [{ reverb_mix: 0.2 }, {}] })
  store.getState().change(1, { reverb_mix: 0.5 })
  await store.getState().flush()
  expect(api.updateVoicePreset).toHaveBeenLastCalledWith(1, { reverb_mix: 0.5, pitch_semitones: 3 })
  expect(store.getState().hasSaveError).toBe(false)
})

it('does not lose an unsaved change when the voices are read again', async () => {
  api.updateVoicePreset.mockRejectedValue(new Error('disk'))
  store.getState().change(2, { name: 'Coisa' })
  await store.getState().load()
  expect(names()).toEqual(['Voz 1', 'Coisa'])
})

it('deletes a voice without saving it again, and keeps it when it cannot be deleted', async () => {
  store.getState().change(1, { name: 'Coisa' })
  await store.getState().remove(1)
  await vi.advanceTimersByTimeAsync(1000)
  expect(api.updateVoicePreset).not.toHaveBeenCalled()
  expect(names()).toEqual(['Voz 2'])
  api.deleteVoicePreset.mockRejectedValue(new Error('disk'))
  await expect(store.getState().remove(2)).rejects.toThrow('disk')
  expect(names()).toEqual(['Voz 2'])
})

it('keeps the voices it has when they cannot be read again', async () => {
  api.getVoicePresets.mockRejectedValue(new Error('disk'))
  await store.getState().load()
  expect(store.getState().status).toBe('error')
  expect(names()).toEqual(['Voz 1', 'Voz 2'])
})

it('exports what is saved, and never an old version of the voice', async () => {
  api.exportVoicePreset.mockResolvedValue('/voz.json')
  store.getState().change(1, { npc_role: 'Dagon' })
  expect(await store.getState().exportVoice(1)).toBe('/voz.json')
  expect(api.updateVoicePreset.mock.invocationCallOrder[0]).toBeLessThan(api.exportVoicePreset.mock.invocationCallOrder[0])
  api.updateVoicePreset.mockRejectedValueOnce(new Error('disk'))
  store.getState().change(1, { npc_role: 'Hydra' })
  await expect(store.getState().exportVoice(1)).rejects.toThrow()
  expect(api.exportVoicePreset).toHaveBeenCalledTimes(1)
})

it('puts an imported voice in the list', async () => {
  api.importVoicePreset.mockResolvedValueOnce({ status: 'imported', voice: voice(3) }).mockResolvedValueOnce({ status: 'refused', message: 'x' })
  await store.getState().importVoice()
  expect(await store.getState().importVoice()).toEqual({ status: 'refused', message: 'x' })
  expect(names()).toEqual(['Voz 1', 'Voz 2', 'Voz 3'])
})
