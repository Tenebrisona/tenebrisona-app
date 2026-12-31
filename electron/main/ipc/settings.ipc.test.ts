import Database from 'better-sqlite3'
import { beforeEach, expect, it, vi } from 'vitest'
import { runMigrations } from '../../services/db/migrations/index.js'

type Handler = (event: unknown, ...args: unknown[]) => unknown
const { handlers, connection } = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  connection: {} as { db: Database.Database }
}))

vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) }
}))
vi.mock('../../services/db/connection.js', () => ({ getDb: () => connection.db }))

const { registerSettingsHandlers } = await import('./settings.ipc.js')
registerSettingsHandlers()
const invoke = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args)

beforeEach(() => {
  connection.db = new Database(':memory:')
  runMigrations(connection.db)
})

it('follows the system until the user chooses', () => {
  expect(invoke('settings:get')).toEqual({
    motion: 'auto', masterVolume: 1, voiceVolume: 1, musicVolume: 1, ambienceVolume: 1, sfxVolume: 1, singleKeyShortcuts: 'on',
    globalShortcuts: 'off', voiceDuckingEnabled: true, voiceDuckingThresholdDb: -45, voiceDuckingReductionDb: 9, copyImportsToLibrary: false,
    groupSanityMode: 'average', locale: 'pt-BR', menuMusicEnabled: true, menuMusicVolume: 0.6, uiSoundsEnabled: true,
    analogGrainEnabled: true, checkUpdatesOnOpen: true, lastInvestigationId: null,
    tableSinkId: '', monitorSinkId: null, monitorVolume: 1, monitorLiveVoice: false, micDeviceId: '',
    vttBridgeEnabled: false, vttBridgePort: 6768, vttAutoCombatMythos: false, vttAutoChase: true,
    discordStreamVolume: 1, discordIncludeLiveVoice: false, discordMuteLocalTable: false, discordAutoConnect: false,
    discordLastGuildId: '', discordLastChannelId: '',
    whisperLanPort: 0, whisperDefaultRouting: 'private', whisperPlayersEdit: true
  })
})

it('keeps the general volume', () => {
  invoke('settings:update', { masterVolume: 0 })
  expect(invoke('settings:get')).toMatchObject({ masterVolume: 0 })
  for (const masterVolume of [1.01, -1, NaN, '1']) {
    expect(() => invoke('settings:update', { masterVolume })).toThrow('masterVolume')
  }
  connection.db.prepare("UPDATE settings SET value = 'loud' WHERE key = 'masterVolume'").run()
  expect(invoke('settings:get')).toMatchObject({ masterVolume: 1 })
})

it('keeps the volume of the music, of the ambiences and of the effects, each on its own', () => {
  invoke('settings:update', { musicVolume: 0.4, sfxVolume: 0 })
  expect(invoke('settings:get')).toMatchObject({ musicVolume: 0.4, ambienceVolume: 1, sfxVolume: 0, masterVolume: 1 })
  for (const name of ['musicVolume', 'ambienceVolume', 'sfxVolume']) {
    for (const value of [1.01, -0.1, NaN, '1', null]) expect(() => invoke('settings:update', { [name]: value }), name).toThrow(name)
  }
  connection.db.prepare("UPDATE settings SET value = 'loud' WHERE key = 'music_volume'").run()
  expect(invoke('settings:get')).toMatchObject({ musicVolume: 1, sfxVolume: 0 })
})

it('has no place for a mute or for the dialogue mode, which end with the session', () => {
  invoke('settings:update', { musicMuted: true, dialogueMode: true })
  expect(connection.db.prepare('SELECT * FROM settings').all()).toEqual([])
})

it('keeps what the sound of the group follows, and ignores a value it does not know', () => {
  invoke('settings:update', { groupSanityMode: 'worst' })
  expect(invoke('settings:get')).toMatchObject({ groupSanityMode: 'worst' })
  for (const groupSanityMode of ['best', '', 1, null]) {
    expect(() => invoke('settings:update', { groupSanityMode })).toThrow('groupSanityMode')
  }
  connection.db.prepare("UPDATE settings SET value = 'best' WHERE key = 'group_sanity_mode'").run()
  expect(invoke('settings:get')).toMatchObject({ groupSanityMode: 'average' })
})

it('keeps the volume of the voice, which can pass 100%', () => {
  invoke('settings:update', { voiceVolume: 2.5 })
  expect(invoke('settings:get')).toMatchObject({ masterVolume: 1, voiceVolume: 2.5 })
  for (const voiceVolume of [4.01, -1, NaN, '1']) {
    expect(() => invoke('settings:update', { voiceVolume })).toThrow('voiceVolume')
  }
})

it('keeps the last choice', () => {
  invoke('settings:update', { motion: 'full' })
  invoke('settings:update', { motion: 'reduced' })
  invoke('settings:update', {})
  expect(invoke('settings:get')).toMatchObject({ motion: 'reduced' })
})

it('rejects unknown values and ignores one already stored', () => {
  expect(() => invoke('settings:update', { motion: 'fast' })).toThrow('motion')
  expect(() => invoke('settings:update', null)).toThrow('settings')
  connection.db.prepare("INSERT INTO settings (key, value) VALUES ('motion', 'fast')").run()
  expect(invoke('settings:get')).toMatchObject({ motion: 'auto' })
})

it('changes nothing when one of the values is invalid', () => {
  invoke('settings:update', { motion: 'reduced', masterVolume: 0.5 })
  expect(() => invoke('settings:update', { motion: 'full', masterVolume: 2 })).toThrow('masterVolume')
  expect(() => invoke('settings:update', { motion: 'x', masterVolume: 1 })).toThrow('motion')
  expect(invoke('settings:get')).toMatchObject({ motion: 'reduced', masterVolume: 0.5, voiceVolume: 1 })
})

it('keeps the shortcuts, the ducking and the copy of imports, under the names of the table', () => {
  const chosen = {
    singleKeyShortcuts: 'alt', voiceDuckingEnabled: false, voiceDuckingThresholdDb: -20, voiceDuckingReductionDb: 0,
    copyImportsToLibrary: true
  }
  invoke('settings:update', chosen)
  expect(invoke('settings:get')).toMatchObject(chosen)
  expect(connection.db.prepare('SELECT key, value FROM settings ORDER BY key').raw().all()).toEqual([
    ['copy_imports_to_library', 'true'], ['single_key_shortcuts', 'alt'], ['voice_ducking_enabled', 'false'],
    ['voice_ducking_reduction_db', '0'], ['voice_ducking_threshold_db', '-20']
  ])
})

it('refuses new settings out of range, and ignores stored ones that cannot be read', () => {
  for (const [name, values] of Object.entries({
    singleKeyShortcuts: ['ctrl', true], voiceDuckingEnabled: ['true', 1, null], copyImportsToLibrary: [0, 'yes'],
    voiceDuckingThresholdDb: [-61, -19, '-45', NaN], voiceDuckingReductionDb: [-1, 25, null]
  })) {
    for (const value of values) expect(() => invoke('settings:update', { motion: 'full', [name]: value }), name).toThrow(name)
  }
  expect(connection.db.prepare('SELECT * FROM settings').all()).toEqual([])
  connection.db.exec(`INSERT INTO settings (key, value) VALUES
    ('voice_ducking_enabled', '1'), ('voice_ducking_reduction_db', ''), ('single_key_shortcuts', 'x')`)
  expect(invoke('settings:get')).toMatchObject({ voiceDuckingEnabled: true, voiceDuckingReductionDb: 9, singleKeyShortcuts: 'on' })
})

it('keeps the menu settings, and refuses what they cannot be', () => {
  const chosen = { locale: 'en-US', menuMusicEnabled: false, menuMusicVolume: 0.25, uiSoundsEnabled: false, analogGrainEnabled: false, lastInvestigationId: 7 }
  invoke('settings:update', chosen)
  expect(invoke('settings:get')).toMatchObject(chosen)
  invoke('settings:update', { lastInvestigationId: null, locale: 'pt-BR' })
  expect(invoke('settings:get')).toMatchObject({ lastInvestigationId: null, locale: 'pt-BR' })
  for (const wrong of [{ locale: 'xx' }, { menuMusicVolume: 1.1 }, { lastInvestigationId: 0 }, { lastInvestigationId: '7' }, { uiSoundsEnabled: 1 }]) {
    expect(() => invoke('settings:update', wrong), JSON.stringify(wrong)).toThrow(TypeError)
  }
})

it('keeps the devices of the sound, with a monitor that can be off or be the default of the system', () => {
  const chosen = { tableSinkId: 'cable', monitorSinkId: '', monitorVolume: 0.4, monitorLiveVoice: true, micDeviceId: 'usb' }
  invoke('settings:update', chosen)
  expect(invoke('settings:get')).toMatchObject(chosen)
  invoke('settings:update', { monitorSinkId: null })
  expect(invoke('settings:get')).toMatchObject({ monitorSinkId: null })
  for (const wrong of [{ tableSinkId: null }, { micDeviceId: 'x'.repeat(501) }, { monitorSinkId: 1 }, { monitorVolume: 1.1 }, { monitorLiveVoice: 1 }]) {
    expect(() => invoke('settings:update', wrong), JSON.stringify(wrong)).toThrow(TypeError)
  }
})

it('keeps the ports, and only the one of the whispers can be any', () => {
  invoke('settings:update', { vttBridgePort: 7000, whisperLanPort: 7001, whisperDefaultRouting: 'both' })
  expect(invoke('settings:get')).toMatchObject({ vttBridgePort: 7000, whisperLanPort: 7001, whisperDefaultRouting: 'both' })
  invoke('settings:update', { whisperLanPort: 0 })
  expect(invoke('settings:get')).toMatchObject({ whisperLanPort: 0 })
  for (const wrong of [{ vttBridgePort: 0 }, { vttBridgePort: 80 }, { vttBridgePort: 65_536 }, { whisperLanPort: 1023 }, { whisperLanPort: 1024.5 }, { whisperDefaultRouting: 'all' }]) {
    expect(() => invoke('settings:update', wrong), JSON.stringify(wrong)).toThrow(TypeError)
  }
})

it('never gives the secret of the bridge to the page', () => {
  connection.db.prepare("INSERT INTO settings (key, value) VALUES ('vtt_token', 'secret')").run()
  expect(JSON.stringify(invoke('settings:get'))).not.toContain('secret')
})

it('keeps how the bot of Discord sounds, and where it was heard last', () => {
  const chosen = {
    discordStreamVolume: 0.5, discordIncludeLiveVoice: true, discordMuteLocalTable: true, discordAutoConnect: true,
    discordLastGuildId: '123456789012345678', discordLastChannelId: '223456789012345678'
  }
  invoke('settings:update', chosen)
  expect(invoke('settings:get')).toMatchObject(chosen)
  for (const [name, value] of [['discordStreamVolume', 1.1], ['discordMuteLocalTable', 1], ['discordLastGuildId', '12'], ['discordLastChannelId', 'https://x']]) {
    expect(() => invoke('settings:update', { [name as string]: value }), String(name)).toThrow(String(name))
  }
})
