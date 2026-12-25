import { app, clipboard, ipcMain } from 'electron'
import { AssetRepo } from '../../services/db/repositories/asset.repo.js'
import { InvestigationRepo } from '../../services/db/repositories/investigation.repo.js'
import { InvestigatorRepo } from '../../services/db/repositories/investigator.repo.js'
import { findAppStinger } from '../../services/native-recordings.js'
import { listLanAddresses } from '../../services/lan-addresses.js'
import { createWhisperLan } from '../../services/whisper-lan.service.js'
import type { FileCue, WhisperSound } from '../../services/whisper-sound.js'
import { APP_STINGER_IDS, APP_STINGERS } from '../../../src/shared/app-stingers.js'
import type { Draw } from '../../../src/shared/asset-shape.js'
import { DEFAULT_ASSET_SOUND } from '../../../src/shared/asset-sound.js'
import { MAX_NATIVE_VOLUME } from '../../../src/shared/native-sounds.js'
import { BOUT_KINDS } from '../../../src/shared/types/sanity.types.js'
import { MAX_WHISPER_SECONDS, WHISPER_ROUTINGS, WHISPER_SYNTHS } from '../../../src/shared/types/whisper.types.js'
import type { LanAddress, WhisperCue } from '../../../src/shared/types/whisper.types.js'
import { broadcast } from '../broadcast.js'
import { readSettings } from './settings.ipc.js'
import { asId, asNumber, asOneOf, asRecord, asText } from './validate.js'

/** Only the ones of the bouts: a loss of Sanity is heard by the whole table. */
const BOUT_STINGER_IDS = APP_STINGER_IDS.filter((id) => (BOUT_KINDS as readonly string[]).includes(APP_STINGERS[id].pool_id))

function asDraw(value: unknown): Draw {
  const { pitch, volume, pan } = asRecord(value, 'draw')
  return { pitch: asNumber(pitch, 'draw.pitch', -1, 1), volume: asNumber(volume, 'draw.volume', -1, 1), pan: asNumber(pan, 'draw.pan', -1, 1) }
}

export function parseWhisperCue(value: unknown): WhisperCue {
  const data = asRecord(value, 'cue')
  const kind = asOneOf(data.kind, 'cue.kind', ['synth', 'bout', 'asset', 'app_stinger', 'test'])
  const playback = () => ({
    ...(data.volume !== undefined && { volume: asNumber(data.volume, 'volume', 0, MAX_NATIVE_VOLUME) }),
    ...(data.draw !== undefined && { draw: asDraw(data.draw) })
  })
  switch (kind) {
    case 'synth':
      return { kind, synth: asOneOf(data.synth, 'synth', WHISPER_SYNTHS) }
    case 'bout':
      return { kind, bout: asOneOf(data.bout, 'bout', BOUT_KINDS), seconds: asNumber(data.seconds, 'seconds', 1, MAX_WHISPER_SECONDS) }
    case 'asset':
      return { kind, assetId: asId(data.assetId, 'assetId'), ...playback() }
    case 'app_stinger':
      return {
        kind, stingerId: asOneOf(data.stingerId, 'stingerId', BOUT_STINGER_IDS),
        seconds: asNumber(data.seconds, 'seconds', 1, MAX_WHISPER_SECONDS), ...playback()
      }
    case 'test':
      return { kind }
  }
}

/** Only the short sounds: a music in one ear is not a hallucination. */
function findSound(cue: FileCue): WhisperSound | null {
  if (cue.kind === 'app_stinger') {
    const filePath = findAppStinger(cue.stingerId)
    return filePath === null ? null : { filePath, startMs: 0, endMs: null, volume: 1, sound: DEFAULT_ASSET_SOUND }
  }
  const asset = AssetRepo.getById(cue.assetId)
  if (!asset?.file_path || !['sfx', 'voice'].includes(asset.type)) return null
  return { filePath: asset.file_path, startMs: asset.start_ms ?? 0, endMs: asset.end_ms, volume: asset.volume, sound: asset }
}

/** Outside the installed app, the tests choose an address that no network card has, such as 127.0.0.1. */
function listAddresses(): LanAddress[] {
  const forced = app.isPackaged ? undefined : process.env.TENEBRISONA_WHISPER_ADDRESS
  return forced ? [{ address: forced, name: 'TENEBRISONA_WHISPER_ADDRESS' }] : listLanAddresses()
}

const room = createWhisperLan({
  listAddresses,
  readInvestigators: (investigationId) => InvestigatorRepo.getByInvestigation(investigationId),
  findSound,
  defaultRouting: () => readSettings().whisperDefaultRouting,
  onStatus: (status) => broadcast('whisper:status', status),
  onLost: (loss) => broadcast('whisper:lost', loss)
})

/** After any change in who is in the investigation. */
export const syncWhisperSeats = (): void => room.syncSeats()

export function registerWhisperHandlers(): void {
  app.once('will-quit', () => void room.close())

  ipcMain.handle('whisper:getStatus', () => room.status())
  ipcMain.handle('whisper:open', (_event, investigationId: unknown) => {
    const id = asId(investigationId, 'investigationId')
    if (!InvestigationRepo.getById(id)) throw new Error(`investigation ${id} not found`)
    return room.open(id, readSettings().whisperLanPort)
  })
  ipcMain.handle('whisper:close', () => room.close())
  ipcMain.handle('whisper:chooseAddress', (_event, address: unknown) => room.chooseAddress(asText(address, 'address', 45)))
  ipcMain.handle('whisper:setRouting', (_event, investigatorId: unknown, mode: unknown) =>
    room.setRouting(asId(investigatorId), asOneOf(mode, 'mode', WHISPER_ROUTINGS)))
  ipcMain.handle('whisper:renewSeat', (_event, investigatorId: unknown) => room.renewSeat(asId(investigatorId)))
  ipcMain.handle('whisper:copyLink', (_event, investigatorId: unknown) => {
    const id = asId(investigatorId)
    const seat = room.status().seats.find((seat) => seat.investigatorId === id)
    if (!seat) throw new Error(`seat ${id} not found`)
    clipboard.writeText(seat.joinUrl)
  })
  ipcMain.handle('whisper:send', (_event, investigatorId: unknown, cue: unknown) => room.send(asId(investigatorId), parseWhisperCue(cue)))
  ipcMain.handle('whisper:stop', (_event, investigatorId: unknown, cueId: unknown) =>
    room.stop(asId(investigatorId), cueId === undefined ? undefined : asText(cueId, 'cueId', 64)))
}
