import { common } from './common.js'
import { credits } from './credits.js'
import { home } from './home.js'
import { settings } from './settings.js'
import { version } from './version.js'

/** One namespace for each area. A key is `namespace.name`. */
export const ptBR = { common, credits, home, settings, version } as const
