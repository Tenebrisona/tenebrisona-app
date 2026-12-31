import { registerAppHandlers } from './app.ipc.js'
import { registerBackupHandlers } from './backup.ipc.js'
import { registerCollectionHandlers } from './collection.ipc.js'
import { registerCoverHandlers } from './cover.ipc.js'
import { registerDiscordHandlers } from './discord.ipc.js'
import { registerDatabaseHandlers } from './database.ipc.js'
import { registerDiagnosticsHandlers } from './diagnostics.ipc.js'
import { registerGlobalShortcutHandlers } from './global-shortcuts.ipc.js'
import { registerInvestigationHandlers } from './investigation.ipc.js'
import { registerInvestigatorHandlers } from './investigator.ipc.js'
import { registerKeepAwakeHandlers } from './keep-awake.ipc.js'
import { registerLibraryHandlers } from './library.ipc.js'
import { registerLibraryFileHandlers } from './library-files.ipc.js'
import { registerNativeSoundHandlers } from './native-sound.ipc.js'
import { registerPackHandlers } from './pack.ipc.js'
import { registerPsychologicalHandlers } from './psychological.ipc.js'
import { registerSceneHandlers } from './scene.ipc.js'
import { registerAudioHandlers } from './audio.ipc.js'
import { registerSessionLogHandlers } from './session-log.ipc.js'
import { registerSettingsHandlers } from './settings.ipc.js'
import { registerVoicePresetHandlers } from './voice-preset.ipc.js'
import { registerVttHandlers } from './vtt.ipc.js'
import { registerWhisperHandlers } from './whisper.ipc.js'

/** Every channel of the contract in src/shared/types/ipc.ts. */
export function registerIpcHandlers(): void {
  registerAppHandlers()
  registerDatabaseHandlers()
  registerBackupHandlers()
  registerDiagnosticsHandlers()
  registerInvestigationHandlers()
  registerInvestigatorHandlers()
  registerLibraryHandlers()
  registerLibraryFileHandlers()
  registerCollectionHandlers()
  registerCoverHandlers()
  registerNativeSoundHandlers()
  registerPackHandlers()
  registerPsychologicalHandlers()
  registerSceneHandlers()
  registerAudioHandlers()
  registerSessionLogHandlers()
  registerKeepAwakeHandlers()
  registerSettingsHandlers()
  registerGlobalShortcutHandlers()
  registerVoicePresetHandlers()
  registerVttHandlers()
  registerDiscordHandlers()
  registerWhisperHandlers()
}
