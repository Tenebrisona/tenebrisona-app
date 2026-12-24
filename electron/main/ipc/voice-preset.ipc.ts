import { ipcMain } from 'electron'
import { VoicePresetRepo } from '../../services/db/repositories/voice-preset.repo.js'
import { NO_VOICE_TEXTS, QUICK_KNOBS, VOICE_NAME_MAX_LENGTH, VOICE_PARAM_IDS, VOICE_PARAM_RANGES, VOICE_TEXT_IDS, VOICE_TEXTS } from '../../../src/shared/voice-presets.js'
import type { CustomVoiceData, VoiceParamId } from '../../../src/shared/voice-presets.js'
import { asId, asNumber, asOneOf, asOptionalText, asRecord, asText } from './validate.js'

function asQuickKnobs(value: unknown): VoiceParamId[] {
  const { min, max } = QUICK_KNOBS
  if (!Array.isArray(value) || value.length < min || value.length > max || new Set(value).size !== value.length) {
    throw new TypeError(`quick_knobs must be a list with ${min} to ${max} different parameters`)
  }
  return value.map((id) => asOneOf(id, 'quick_knobs', VOICE_PARAM_IDS))
}

/** Checks the fields that `wants` accepts, and ignores what is not a field. */
function parseVoice(value: unknown, wants: (field: unknown) => boolean): Partial<CustomVoiceData> {
  const data = asRecord(value, 'voice preset')
  const voice: Partial<CustomVoiceData> = {}
  if (wants(data.name)) voice.name = asText(data.name, 'name', VOICE_NAME_MAX_LENGTH)
  if (wants(data.quick_knobs)) voice.quick_knobs = asQuickKnobs(data.quick_knobs)
  for (const id of VOICE_TEXT_IDS) {
    if (wants(data[id])) voice[id] = asOptionalText(data[id], id, VOICE_TEXTS[id])
  }
  for (const id of VOICE_PARAM_IDS) {
    if (wants(data[id])) voice[id] = asNumber(data[id], id, VOICE_PARAM_RANGES[id].min, VOICE_PARAM_RANGES[id].max)
  }
  return voice
}

export function registerVoicePresetHandlers(): void {
  ipcMain.handle('voicePreset:getAll', () => VoicePresetRepo.getAll())

  ipcMain.handle('voicePreset:create', (_event, value: unknown) => {
    return VoicePresetRepo.create(parseVoice({ ...NO_VOICE_TEXTS, ...asRecord(value, 'voice preset') }, () => true) as CustomVoiceData)
  })

  ipcMain.handle('voicePreset:update', (_event, id: unknown, value: unknown) => {
    return VoicePresetRepo.update(asId(id), parseVoice(value, (field) => field !== undefined))
  })

  ipcMain.handle('voicePreset:delete', (_event, id: unknown) => VoicePresetRepo.remove(asId(id)))
}
