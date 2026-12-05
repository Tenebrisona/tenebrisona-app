import { readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, ipcMain } from 'electron'
import { VoicePresetRepo } from '../../services/db/repositories/voice-preset.repo.js'
import { LATER_VOICE_PARAMS, NO_VOICE_TEXTS, QUICK_KNOBS, VOICE_NAME_MAX_LENGTH, VOICE_PARAM_IDS, VOICE_PARAM_RANGES, VOICE_TEXT_IDS, VOICE_TEXTS } from '../../../src/shared/voice-presets.js'
import type { CustomVoiceData, VoiceParamId } from '../../../src/shared/voice-presets.js'
import type { VoiceImportResult } from '../../../src/shared/types/ipc.js'
import { t } from '../../../src/shared/i18n/index.js'
import { asFileName, choosePath, chooseSavePath } from './dialogs.js'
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

/** A whole voice, as a new one and as the one of a file. */
export const parseNewVoice = (value: unknown): CustomVoiceData =>
  parseVoice({ ...NO_VOICE_TEXTS, ...LATER_VOICE_PARAMS, ...asRecord(value, 'voice preset') }, () => true) as CustomVoiceData

/** What a voice is, without what belongs to this database. Always in the same order. */
export function voiceData(voice: CustomVoiceData): CustomVoiceData {
  const fields = ['name', 'quick_knobs', ...VOICE_TEXT_IDS, ...VOICE_PARAM_IDS] as const
  return Object.fromEntries(fields.map((field) => [field, voice[field]])) as unknown as CustomVoiceData
}

const FILE_TYPE = 'tenebrisona-voice'
const FILE_VERSION = 1
/** In bytes. A voice with every text full takes less than 6 thousand. */
const MAX_FILE_SIZE = 64 * 1024

async function importVoice(path: string): Promise<VoiceImportResult> {
  let voice: CustomVoiceData
  try {
    if ((await stat(path)).size > MAX_FILE_SIZE) throw new TypeError('the file is too big')
    // Some Windows editors put a mark at the start of the file
    const file = asRecord(JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, '')), 'file')
    if (file.type !== FILE_TYPE) throw new TypeError('the file is not of a voice')
    if (file.version !== FILE_VERSION) return { status: 'refused', message: t('system.voiceVersion') }
    voice = parseNewVoice(file.voice)
  } catch (error) {
    console.error('Could not read a voice', error)
    return { status: 'refused', message: t('system.voiceRefused') }
  }
  return { status: 'imported', voice: VoicePresetRepo.create(voice) }
}

export function registerVoicePresetHandlers(): void {
  ipcMain.handle('voicePreset:getAll', () => VoicePresetRepo.getAll())

  ipcMain.handle('voicePreset:create', (_event, value: unknown) => {
    return VoicePresetRepo.create(parseNewVoice(value))
  })

  ipcMain.handle('voicePreset:update', (_event, id: unknown, value: unknown) => {
    return VoicePresetRepo.update(asId(id), parseVoice(value, (field) => field !== undefined))
  })

  ipcMain.handle('voicePreset:delete', (_event, id: unknown) => VoicePresetRepo.remove(asId(id)))

  ipcMain.handle('voicePreset:export', async (event, id: unknown): Promise<string | null> => {
    const voice = voiceData(VoicePresetRepo.get(asId(id)))
    const path = await chooseSavePath(event, {
      title: t('system.exportVoice', { name: voice.name }),
      defaultPath: join(app.getPath('documents'), `${asFileName(voice.name) || t('system.voiceFilter')}.json`),
      filters: [{ name: t('system.voiceFilter'), extensions: ['json'] }]
    })
    if (path === null) return null
    await writeFile(path, JSON.stringify({ type: FILE_TYPE, version: FILE_VERSION, voice }, null, 2), 'utf8')
    return path
  })

  ipcMain.handle('voicePreset:import', async (event): Promise<VoiceImportResult> => {
    const path = await choosePath(event, {
      title: t('system.chooseVoice'), properties: ['openFile'], filters: [{ name: t('system.voiceFilter'), extensions: ['json'] }]
    })
    return path === null ? { status: 'canceled' } : importVoice(path)
  })
}
