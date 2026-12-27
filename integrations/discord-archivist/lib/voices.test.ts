import { expect, it, vi } from 'vitest'
import { VOICE_PARAM_IDS, VOICE_PARAM_RANGES } from '../../../src/shared/voice-presets'

// The code of the app that reads the file, without the window
vi.mock('electron', () => ({ app: {}, ipcMain: { handle: () => {} }, dialog: {}, BrowserWindow: {} }))
vi.mock('../../../electron/services/db/connection.js', () => ({ getDb: () => ({}) }))
const { parseNewVoice, voiceData } = await import('../../../electron/main/ipc/voice-preset.ipc')
const { ARCHETYPES, buildRecipe, buildVoiceFile, dial, dials, fileNameOf, randomArchetype, snap, voiceFileProblems } = await import('./voices.mjs')

const onMark = (id: keyof typeof VOICE_PARAM_RANGES, value: number) => {
  const { min, step } = VOICE_PARAM_RANGES[id]
  return Math.abs((value - min) / step - Math.round((value - min) / step)) < 1e-6
}
/** What the app exports after importing the file is the same file. */
function expectImported(file: ReturnType<typeof buildVoiceFile>) {
  expect(voiceFileProblems(file)).toEqual([])
  expect(JSON.stringify(voiceData(parseNewVoice(JSON.parse(JSON.stringify(file.voice)))))).toBe(JSON.stringify(file.voice))
  for (const id of VOICE_PARAM_IDS) expect(onMark(id, file.voice[id]), `${id}: ${file.voice[id]}`).toBe(true)
  // A control at hand that changes nothing would be useless
  for (const id of file.voice.quick_knobs) if (id !== 'output_gain') expect(file.voice[id as 'reverb_mix'], id).not.toBe(VOICE_PARAM_RANGES[id as 'reverb_mix'].neutral)
}

it('makes every archetype as the app would export it, in both languages', () => {
  for (const archetype of Object.values(ARCHETYPES)) {
    for (const locale of ['en-US', 'pt-BR']) expectImported(buildVoiceFile(archetype, locale))
  }
})

it('draws voices that the app imports', () => {
  let seed = 1
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const names = new Set<string>()
  for (let i = 0; i < 300; i++) {
    const archetype = randomArchetype(random)
    names.add(archetype.name.en)
    const { voice } = buildVoiceFile(archetype, 'pt-BR')
    expect(voiceFileProblems({ type: 'tenebrisona-voice', version: 1, voice })).toEqual([])
    parseNewVoice(voice)
    for (const id of VOICE_PARAM_IDS) expect(onMark(id, voice[id]), `${id}: ${voice[id]}`).toBe(true)
  }
  // 3 throats and 4 places, without the bubbles on the radio
  expect(names.size).toBe(11)
})

it('refuses exactly what the app refuses', () => {
  const whole = buildVoiceFile(ARCHETYPES['abyssal-priest'], 'en-US')
  const accepts = (voice: unknown) => {
    try {
      return Boolean(parseNewVoice(voice))
    } catch {
      return false
    }
  }
  for (const change of [
    {}, { extra: 1 }, { radio_mix: undefined }, { name: ' ' }, { name: 'x'.repeat(61) }, { name: 5 }, { acting_notes: 'x'.repeat(1001) }, { npc_role: 3 }, { reverb_mix: 2 }, { reverb_mix: '1' },
    { reverb_mix: null }, { pitch_semitones: -12.5 }, { quick_knobs: ['reverb_mix'] }, { quick_knobs: ['reverb_mix', 'reverb_mix'] }, { quick_knobs: ['reverb_mix', 'x'] }, { quick_knobs: 'ab' }
  ]) {
    const voice = { ...whole.voice, ...change }
    expect(voiceFileProblems({ ...whole, voice }).length === 0, JSON.stringify(change)).toBe(accepts(voice))
  }
  const old: Record<string, unknown> = { ...whole.voice }
  delete old.radio_mix
  delete old.npc_role
  expect(voiceFileProblems({ ...whole, voice: old })).toEqual([])
  expect(voiceFileProblems({ ...whole, version: 2 })).toEqual(['version'])
  for (const file of [null, [], 'x', whole.voice, { ...whole, voice: null }]) expect(voiceFileProblems(file)).toEqual(['type'])
})

it('attaches the file, and shows the dials with the names of the app', () => {
  const { data, files } = buildRecipe('pt-BR', ARCHETYPES['deep-one-innsmouth'])
  expect(files[0].name).toBe('profundo-de-innsmouth.json')
  expect(data.attachments).toEqual([{ id: 0, filename: files[0].name }])
  expect(JSON.parse(files[0].data).voice.name).toBe('Profundo de Innsmouth')
  expect(data.embeds[0].description).toContain('Velocidade do borbulho')
  expect(data.embeds[0].fields[2].value).toContain('Importar voz')
  expect(dials('en-US', JSON.parse(files[0].data).voice)).not.toContain('Old radio')
  expect([dial('pitch_semitones', -12), dial('pitch_semitones', 0), dial('reverb_mix', 1), dial('eq_low_db', 6)]).toEqual([
    '░░░░░░░░░░░░ -12 st', '██████░░░░░░ 0 st', '████████████ 100%', '█████████░░░ +6 dB'
  ])
  expect(fileNameOf('Fonógrafo Rachado de 1925')).toBe('fonografo-rachado-de-1925.json')
  expect([snap('echo_delay_ms', 123), snap('pitch_semitones', -40), snap('reverb_mix', 0.299)]).toEqual([120, -12, 0.3])
})
