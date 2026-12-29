import { app, clipboard, ipcMain } from 'electron'
import { createVttBridge } from '../../services/vtt-bridge.service.js'
import { findFoundryModules, vttModuleVersion, writeVttModule } from '../../services/vtt-module.service.js'
import { readVttToken, rotateVttToken } from '../../services/vtt-token.js'
import { t } from '../../../src/shared/i18n/index.js'
import { CHASE_ROLES, CHASE_STYLES } from '../../../src/shared/types/chase.types.js'
import { SCENE_KINDS, TITLE_MAX_LENGTH } from '../../../src/shared/types/investigation.types.js'
import { BOUT_KINDS } from '../../../src/shared/types/sanity.types.js'
import { VTT_CHANNELS } from '../../../src/shared/types/vtt.types.js'
import type { VttBridgeStatus, VttInvestigation, VttLobby, VttModuleExport, VttStateSnapshot, VttSubmix } from '../../../src/shared/types/vtt.types.js'
import type { Bout } from '../../../src/shared/types/sanity.types.js'
import { broadcast } from '../broadcast.js'
import { findWhisperSound } from './whisper-cue.js'
import { choosePath } from './dialogs.js'
import { readSettings, saveSettings } from './settings.ipc.js'
import { asBoolean, asInteger, asList, asNumber, asOneOf, asPort, asRecord, asText, asId } from './validate.js'
import { asDistance, parseVttEvent } from './vtt-event.js'

const PHASES = ['sane', 'int_check', 'bout_due', 'bout', 'latent', 'permanent'] as const
const THRESHOLDS = ['normal', 'stressed', 'broken', 'abyss'] as const
const MAX_INVESTIGATORS = 200
const MAX_ROUND = 99
/** Of each list of the stage, which is shorter in the renderer. */
const MAX_ITEMS = 1000
const MAX_INVESTIGATIONS = 5000

const asVolume = (value: unknown) => asNumber(value, 'volume', 0, 1)
const asTitle = (value: unknown) => asText(value, 'title', TITLE_MAX_LENGTH)

function asInvestigation(value: unknown): VttInvestigation {
  const { id, title } = asRecord(value, 'investigation')
  return { id: asId(id), title: asTitle(title) }
}

export function parseVttLobby(value: unknown): VttLobby {
  const { activeInvestigation, investigations } = asRecord(value, 'lobby')
  return {
    activeInvestigation: activeInvestigation === null ? null : asInvestigation(activeInvestigation),
    investigations: asList(investigations, 'investigations', MAX_INVESTIGATIONS).map((item) => ({
      ...asInvestigation(item), type: asOneOf(asRecord(item, 'investigation').type, 'type', ['oneshot', 'campaign'])
    }))
  }
}

function asSubmix(value: unknown): VttSubmix {
  const submix = asRecord(value, 'submix')
  const [music, ambience, sfx] = VTT_CHANNELS.map((channel) => ({
    volume: asVolume(submix[channel]), isMuted: asBoolean(submix[`${channel}Muted`], 'muted')
  }))
  return {
    master: asVolume(submix.master),
    music: music.volume, ambience: ambience.volume, sfx: sfx.volume,
    musicMuted: music.isMuted, ambienceMuted: ambience.isMuted, sfxMuted: sfx.isMuted,
    dialogueMode: asBoolean(submix.dialogueMode, 'dialogueMode')
  }
}

const asItems = <T>(value: unknown, name: string, read: (item: Record<string, unknown>) => T): T[] =>
  asList(value, name, MAX_ITEMS).map((item) => read(asRecord(item, name)))

export function parseVttState(value: unknown): VttStateSnapshot | null {
  if (value === null) return null
  const data = asRecord(value, 'snapshot')
  const chase = asRecord(data.chase, 'chase')
  const points = (value: unknown, name: string) => asInteger(value, name, 0, 99)
  return {
    investigators: asList(data.investigators, 'investigators', MAX_INVESTIGATORS).map((item) => {
      const investigator = asRecord(item, 'investigator')
      return {
        id: asId(investigator.id),
        externalId: investigator.externalId === null ? null : asText(investigator.externalId, 'externalId'),
        characterName: asText(investigator.characterName, 'characterName'),
        sanity: points(investigator.sanity, 'sanity'),
        maxSanity: points(investigator.maxSanity, 'maxSanity'),
        mythos: points(investigator.mythos, 'mythos'),
        dayStart: points(investigator.dayStart, 'dayStart'),
        dayLoss: points(investigator.dayLoss, 'dayLoss'),
        isDead: asBoolean(investigator.isDead, 'isDead'),
        phase: asOneOf(investigator.phase, 'phase', PHASES),
        insanity: investigator.insanity === null ? null : asOneOf(investigator.insanity, 'insanity', ['temporary', 'indefinite']),
        hasScar: asBoolean(investigator.hasScar, 'hasScar'),
        bout: investigator.bout === null ? null : asBout(investigator.bout),
        hasWhisperListener: asBoolean(investigator.hasWhisperListener, 'hasWhisperListener')
      }
    }),
    groupSanity: data.groupSanity === null ? null : points(data.groupSanity, 'groupSanity'),
    groupThreshold: asOneOf(data.groupThreshold, 'groupThreshold', THRESHOLDS),
    mythosLevel: asInteger(data.mythosLevel, 'mythosLevel', 1, 3) as 1 | 2 | 3,
    isVacuum: asBoolean(data.isVacuum, 'isVacuum'),
    isPushing: asBoolean(data.isPushing, 'isPushing'),
    chase: {
      isActive: asBoolean(chase.isActive, 'isActive'),
      role: asOneOf(chase.role, 'role', CHASE_ROLES),
      style: asOneOf(chase.style, 'style', CHASE_STYLES),
      distance: asDistance(chase.distance),
      round: asInteger(chase.round, 'round', 0, MAX_ROUND)
    },
    investigation: asInvestigation(data.investigation),
    isLive: asBoolean(data.isLive, 'isLive'),
    isPaused: asBoolean(data.isPaused, 'isPaused'),
    scenes: asItems(data.scenes, 'scenes', ({ id, name, kind, isActive, hasStings }) => ({
      id: asId(id), name: asTitle(name), kind: asOneOf(kind, 'kind', SCENE_KINDS), isActive: asBoolean(isActive, 'isActive'), hasStings: asBoolean(hasStings, 'hasStings')
    })),
    playlists: asItems(data.playlists, 'playlists', ({ id, name, isPlaying, currentTrack }) => ({
      id: asId(id), name: asTitle(name), isPlaying: asBoolean(isPlaying, 'isPlaying'), currentTrack: currentTrack === null ? null : asTitle(currentTrack)
    })),
    loops: asItems(data.loops, 'loops', ({ id, title, type, isPlaying, volume }) => ({
      id: asId(id), title: asTitle(title), type: asOneOf(type, 'type', ['music', 'ambience']), isPlaying: asBoolean(isPlaying, 'isPlaying'), volume: asVolume(volume)
    })),
    effects: asItems(data.effects, 'effects', ({ id, title, type, isPlaying }) => ({
      id: asId(id), title: asTitle(title), type: asOneOf(type, 'type', ['sfx', 'voice']), isPlaying: asBoolean(isPlaying, 'isPlaying')
    })),
    submix: asSubmix(data.submix)
  }
}

function asBout(value: unknown): Bout {
  const { kind, rounds } = asRecord(value, 'bout')
  return { kind: asOneOf(kind, 'kind', BOUT_KINDS), rounds: asInteger(rounds, 'rounds', 1, 10) }
}

const whisperListeners = new Set<() => void>()

const bridge = createVttBridge({
  parseEvent: parseVttEvent,
  onEvent: (event) => broadcast('vtt:event', event),
  onStatus: (status) => broadcast('vtt:status', status),
  findSound: findWhisperSound,
  onWhispers: () => whisperListeners.forEach((listener) => listener()),
  onWhisperLost: (loss) => broadcast('whisper:lost', loss),
  moduleVersion: vttModuleVersion,
  appVersion: () => app.getVersion()
})

/** The players that listen by the tabletop. */
export const onlineWhispers = {
  ...bridge.whispers,
  onChange: (listener: () => void): void => void whisperListeners.add(listener)
}

/** Off, it still tells the port that it would use. */
function currentStatus(): VttBridgeStatus {
  const status = bridge.status()
  return status.state === 'off' ? { ...status, port: readSettings().vttBridgePort } : status
}

async function configure(value: unknown): Promise<VttBridgeStatus> {
  const { enabled, port, autoCombatMythos, autoChase } = asRecord(value, 'change')
  const before = readSettings()
  saveSettings({
    ...(enabled !== undefined && { vttBridgeEnabled: asBoolean(enabled, 'enabled') }),
    ...(port !== undefined && { vttBridgePort: asPort(port, 'port') }),
    ...(autoCombatMythos !== undefined && { vttAutoCombatMythos: asBoolean(autoCombatMythos, 'autoCombatMythos') }),
    ...(autoChase !== undefined && { vttAutoChase: asBoolean(autoChase, 'autoChase') })
  })
  const { vttBridgeEnabled, vttBridgePort } = readSettings()
  // Turning it on again is how the Keeper tries a port that was in use
  const mustOpen = vttBridgeEnabled && (enabled === true || vttBridgePort !== before.vttBridgePort)
  if (mustOpen) await bridge.start(vttBridgePort, readVttToken())
  else if (!vttBridgeEnabled) await bridge.stop()
  return currentStatus()
}

/** The Keeper left it on the last time. Call it once the database is known to be open. */
export async function resumeVttBridge(): Promise<void> {
  const { vttBridgeEnabled, vttBridgePort } = readSettings()
  if (vttBridgeEnabled && bridge.status().state === 'off') await bridge.start(vttBridgePort, readVttToken())
}

export function registerVttHandlers(): void {
  app.once('will-quit', () => void bridge.stop())

  ipcMain.handle('vtt:getStatus', currentStatus)
  ipcMain.handle('vtt:configure', (_event, change: unknown) => configure(change))
  ipcMain.handle('vtt:copyToken', () => clipboard.writeText(readVttToken()))
  ipcMain.handle('vtt:rotateToken', async () => {
    const token = rotateVttToken()
    clipboard.writeText(token)
    const { state, port } = bridge.status()
    if (state !== 'off') await bridge.start(port, token)
    return currentStatus()
  })
  ipcMain.handle('vtt:publishState', (_event, snapshot: unknown) => bridge.publish(parseVttState(snapshot)))
  ipcMain.handle('vtt:publishLobby', (_event, lobby: unknown) => bridge.publishLobby(parseVttLobby(lobby)))
  ipcMain.handle('vtt:exportModule', async (event): Promise<VttModuleExport> => {
    const parent = await choosePath(event, {
      title: t('vtt.exportTitle'), defaultPath: findFoundryModules(), properties: ['openDirectory', 'createDirectory']
    })
    if (parent === null) return { status: 'canceled' }
    try {
      const folder = writeVttModule(parent)
      return folder === null ? { status: 'refused', message: t('vtt.exportNameTaken') } : { status: 'exported', folder }
    } catch (error) {
      console.error('[VTT] could not write the module', error)
      return { status: 'refused', message: t('vtt.exportFailed') }
    }
  })
}
