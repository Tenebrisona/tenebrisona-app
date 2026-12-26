import { app, clipboard, ipcMain } from 'electron'
import { createVttBridge } from '../../services/vtt-bridge.service.js'
import { findFoundryModules, vttModuleVersion, writeVttModule } from '../../services/vtt-module.service.js'
import { readVttToken, rotateVttToken } from '../../services/vtt-token.js'
import { t } from '../../../src/shared/i18n/index.js'
import { CHASE_ROLES, CHASE_STYLES } from '../../../src/shared/types/chase.types.js'
import { SCENE_KINDS, TITLE_MAX_LENGTH } from '../../../src/shared/types/investigation.types.js'
import type { VttBridgeStatus, VttModuleExport, VttStateSnapshot } from '../../../src/shared/types/vtt.types.js'
import { broadcast } from '../broadcast.js'
import { findWhisperSound } from './whisper-cue.js'
import { choosePath } from './dialogs.js'
import { readSettings, saveSettings } from './settings.ipc.js'
import { asBoolean, asInteger, asList, asOneOf, asPort, asRecord, asText, asId } from './validate.js'
import { asDistance, parseVttEvent } from './vtt-event.js'

const PHASES = ['sane', 'int_check', 'bout_due', 'bout', 'latent', 'permanent'] as const
const THRESHOLDS = ['normal', 'stressed', 'broken', 'abyss'] as const
const MAX_INVESTIGATORS = 200
const MAX_ROUND = 99
const MAX_SCENES = 1000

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
        isDead: asBoolean(investigator.isDead, 'isDead'),
        phase: asOneOf(investigator.phase, 'phase', PHASES)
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
    scenes: asList(data.scenes, 'scenes', MAX_SCENES).map((item) => {
      const scene = asRecord(item, 'scene')
      return { id: asId(scene.id), name: asText(scene.name, 'name', TITLE_MAX_LENGTH), kind: asOneOf(scene.kind, 'kind', SCENE_KINDS) }
    })
  }
}

const whisperListeners = new Set<() => void>()

const bridge = createVttBridge({
  parseEvent: parseVttEvent,
  onEvent: (event) => broadcast('vtt:event', event),
  onStatus: (status) => broadcast('vtt:status', status),
  findSound: findWhisperSound,
  onWhispers: () => whisperListeners.forEach((listener) => listener()),
  onWhisperLost: (loss) => broadcast('whisper:lost', loss),
  moduleVersion: vttModuleVersion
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
