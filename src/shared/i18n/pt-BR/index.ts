import { common } from './common.js'
import { home } from './home.js'
import { settings } from './settings.js'
import { credits } from './credits.js'
import { version } from './version.js'
import { game } from './game.js'
import { shortcuts } from './shortcuts.js'
import { investigations } from './investigations.js'
import { session } from './session.js'
import { sounds } from './sounds.js'
import { sanity } from './sanity.js'
import { mythos } from './mythos.js'
import { voice } from './voice.js'
import { timeline } from './timeline.js'
import { system } from './system.js'
import { library } from './library.js'
import { editor } from './editor.js'
import { nativeSounds } from './nativeSounds.js'
import { psychological } from './psychological.js'
import { voiceStudio } from './voiceStudio.js'
import { grimoire } from './grimoire.js'
import { dossier } from './dossier.js'
import { ready } from './ready.js'
import { live } from './live.js'
import { loadout } from './loadout.js'
import { scenes } from './scenes.js'
import { picker } from './picker.js'
import { devices } from './devices.js'
import { vtt } from './vtt.js'
import { chase } from './chase.js'
import { whispers } from './whispers.js'
import { seat } from './seat.js'

/** One namespace for each area. A key is `namespace.name`. */
export const ptBR = {
  common, home, settings, credits, version, game, shortcuts, investigations, session, sounds,
  sanity, mythos, voice, timeline, system, library, editor, nativeSounds, psychological, voiceStudio, grimoire,
  picker, scenes, loadout, live, ready, dossier, devices, vtt, whispers, seat, chase
} as const
