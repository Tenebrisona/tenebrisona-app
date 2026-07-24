import type { MessagesLike } from '../types.js'
import type { home as base } from '../pt-BR/home.js'

export const home = {
  epigraph: 'When the stars are right…',
  console: 'Keeper’s console',
  investigations: 'Investigations',
  investigationsHint: 'Campaigns and one-shots',
  library: 'Liber Azathoth',
  libraryHint: 'Your sound library',
  libraryMissing: 'Attention: the file of a sound was not found.',
  libraryProblem: 'Attention: a native effect has a problem with its file.',
  settings: 'Settings',
  settingsHint: 'App preferences',
  quit: 'Quit',
  quitHint: 'Close the app',
  continue: 'Continue',
  openFailed: 'Could not open "{title}". Try again; if it keeps failing, restart the app.',
  openPending:
    '"{title}" was not opened: the last change to the investigators is not saved yet, and opening now would lose it. Keep the app open and try again in a few seconds.',
  music: 'Music',
  musicLabel: 'Menu music',
  musicUnavailable: 'The menu music did not come with this copy of the app.',
  musicNotSaved: 'The music changed, but the choice was not saved. The previous one comes back when the app reopens.',
  translate: 'Translate to {language}',
  languageNotSaved: 'Could not save the language, so the previous one is still in use. Try again.',
  quitFailed: 'Could not quit. Close the app window instead.'
} as const satisfies MessagesLike<typeof base>
