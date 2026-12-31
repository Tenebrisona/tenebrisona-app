import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, clipboard, ipcMain } from 'electron'
import { InvestigationRepo } from '../../services/db/repositories/investigation.repo.js'
import { InvestigatorRepo } from '../../services/db/repositories/investigator.repo.js'
import { listLanAddresses } from '../../services/lan-addresses.js'
import { createWhisperLan } from '../../services/whisper-lan.service.js'
import { LETTER_MAX_LENGTH, WHISPER_ROUTINGS } from '../../../src/shared/types/whisper.types.js'
import type { LanAddress, WhisperRoomStatus, WhisperServerStatus } from '../../../src/shared/types/whisper.types.js'
import { broadcast } from '../broadcast.js'
import { readSettings } from './settings.ipc.js'
import { asBoolean, asId, asOneOf, asText } from './validate.js'
import { parsePhoneSheets } from './whisper-sheet.js'
import { onlineWhispers } from './vtt.ipc.js'
import { findWhisperSound, parseWhisperCue } from './whisper-cue.js'

/** Outside the installed app, the tests choose an address that no network card has, such as 127.0.0.1. */
function listAddresses(): LanAddress[] {
  const forced = app.isPackaged ? undefined : process.env.TENEBRISONA_WHISPER_ADDRESS
  return forced ? [{ address: forced, name: 'TENEBRISONA_WHISPER_ADDRESS' }] : listLanAddresses()
}

/** With the players that listen by the virtual tabletop. The place of an investigator says where theirs are heard too. */
const withOnline = (status: WhisperRoomStatus): WhisperServerStatus => ({
  ...status,
  online: onlineWhispers.listeners().map(({ investigatorId, isPlaying }) => ({
    investigatorId, isPlaying,
    routingMode: status.seats.find((seat) => seat.investigatorId === investigatorId)?.routingMode ?? readSettings().whisperDefaultRouting
  }))
})

const hasPhone = (id: number) => room.status().seats.some(({ investigatorId, connectedCount }) => investigatorId === id && connectedCount > 0)

/** Beside dist-electron, in the repository and in the installed app. The page can do without it. */
function readTitleFont(): string | undefined {
  try {
    return readFileSync(join(app.getAppPath(), 'src/shared/assets/fonts/im-fell-english-latin-400-normal.woff2')).toString('base64')
  } catch (error) {
    console.error('[Whisper] The letters of the page were not found', error)
  }
}

const room = createWhisperLan({
  titleFont: readTitleFont(),
  listAddresses,
  readInvestigators: (investigationId) => InvestigatorRepo.getByInvestigation(investigationId),
  findSound: findWhisperSound,
  defaultRouting: () => readSettings().whisperDefaultRouting,
  onStatus: (status) => broadcast('whisper:status', withOnline(status)),
  onLost: (loss) => broadcast('whisper:lost', loss),
  onAct: (message) => broadcast('whisper:act', message)
})

/** After any change in who is in the investigation. */
export const syncWhisperSeats = (): void => room.syncSeats()

export function registerWhisperHandlers(): void {
  app.once('will-quit', () => void room.close())
  onlineWhispers.onChange(() => broadcast('whisper:status', withOnline(room.status())))

  ipcMain.handle('whisper:getStatus', () => withOnline(room.status()))
  ipcMain.handle('whisper:open', async (_event, investigationId: unknown) => {
    const id = asId(investigationId, 'investigationId')
    if (!InvestigationRepo.getById(id)) throw new Error(`investigation ${id} not found`)
    return withOnline(await room.open(id, readSettings().whisperLanPort))
  })
  ipcMain.handle('whisper:close', async () => withOnline(await room.close()))
  ipcMain.handle('whisper:chooseAddress', (_event, address: unknown) => withOnline(room.chooseAddress(asText(address, 'address', 45))))
  ipcMain.handle('whisper:setRouting', (_event, investigatorId: unknown, mode: unknown) =>
    withOnline(room.setRouting(asId(investigatorId), asOneOf(mode, 'mode', WHISPER_ROUTINGS))))
  ipcMain.handle('whisper:renewSeat', (_event, investigatorId: unknown) => withOnline(room.renewSeat(asId(investigatorId))))
  ipcMain.handle('whisper:copyLink', (_event, investigatorId: unknown) => {
    const id = asId(investigatorId)
    const seat = room.status().seats.find((seat) => seat.investigatorId === id)
    if (!seat) throw new Error(`seat ${id} not found`)
    clipboard.writeText(seat.joinUrl)
  })
  ipcMain.handle('whisper:send', (_event, investigatorId: unknown, value: unknown) => {
    const id = asId(investigatorId)
    const cue = parseWhisperCue(value)
    // Never by both: the same player would hear it twice
    return hasPhone(id) ? room.send(id, cue) : onlineWhispers.send(id, cue)
  })
  ipcMain.handle('whisper:publishSheets', (_event, sheets: unknown) => room.publishSheets(parsePhoneSheets(sheets)))
  ipcMain.handle('whisper:letter', (_event, investigatorId: unknown, text: unknown) =>
    room.write(asId(investigatorId), asText(text, 'text', LETTER_MAX_LENGTH)))
  ipcMain.handle('whisper:answerAct', (_event, investigatorId: unknown, actId: unknown, isAccepted: unknown) =>
    room.answer(asId(investigatorId), asText(actId, 'actId', 64), asBoolean(isAccepted, 'isAccepted')))
  ipcMain.handle('whisper:stop', (_event, investigatorId: unknown, cueId: unknown) => {
    const id = asId(investigatorId)
    const cue = cueId === undefined ? undefined : asText(cueId, 'cueId', 64)
    room.stop(id, cue)
    onlineWhispers.stop(id, cue)
  })
}
