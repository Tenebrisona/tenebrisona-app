import { common } from './common.js'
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

/** One namespace for each area. A key is `namespace.name`. */
export const ptBR = {
  common, game, shortcuts, investigations, session, sounds, sanity, mythos, voice, timeline, system
} as const
