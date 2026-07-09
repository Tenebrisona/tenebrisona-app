import { common } from './common.js'
import { library } from './library.js'
import { editor } from './editor.js'
import { nativeSounds } from './nativeSounds.js'
import { voiceStudio } from './voiceStudio.js'

/** One namespace for each area. A key is `namespace.name`. */
export const ptBR = { common, library, editor, nativeSounds, voiceStudio } as const
