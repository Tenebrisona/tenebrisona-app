import type { MessagesLike } from '../types.js'
import type { settings as base } from '../pt-BR/settings.js'

export const settings = {
  title: 'Settings',
  choiceNotSaved: 'Could not save the choice, so the previous one is still in use. Try again.',
  changeNotSaved: 'The change is in use, but was not saved. The previous one comes back when the app reopens.',

  sound: 'Sound',
  masterVolume: 'Main volume',
  masterVolumeHint: 'For everything the app plays. It is the same control as in the session.',
  masterVolumeNotSaved: 'The volume changed, but was not saved. The previous one comes back when the app reopens.',
  menuMusic: 'Play music on the home screen',
  menuMusicHint: 'The volume below is only for it, before the main volume.',
  menuMusicUnavailable: 'The menu music did not come with this copy of the app.',
  menuMusicVolume: 'Menu music volume',
  uiSounds: 'Interface sounds',
  uiSoundsHint: 'The clicks of the menu, tabs, filters and dialogs. Never heard in Live mode.',

  ducking: 'Music and voice',
  duckingToggle: 'Lower the music when I speak into the microphone',
  duckingReduction: 'How much the music goes down',
  duckingThreshold: 'Volume that counts as speech',
  duckingHint:
    'If the music does not go down, lower the volume that counts as speech. If it goes down when nobody speaks, raise it. Effects and madness sounds do not change.',
  duckingNotSaved: 'The adjustment is in use, but was not saved. The previous one comes back when the app reopens.',

  library: 'Library',
  copyImports: 'Copy imported files to the app folder',
  copyImportsHint:
    'Moving or deleting the source file will not silence the sound. The copy takes disk space, and the original does not change. Applies to what you import from now on.',

  language: 'Language',

  motion: 'Animations',
  motionAuto: 'Automatic',
  motionAutoHint: 'Follow the animation effects of Windows.',
  motionFull: 'Full',
  motionFullHint: 'On even if Windows asks for less.',
  motionReduced: 'Reduced',
  motionReducedHint: 'The screen stays still and sharp.',
  grain: 'Analog texture',
  grainHint: 'Film grain and dark edges behind the home screen.',

  diagnostics: 'Diagnostics',
  background: 'Menu background',
  webgl: 'WebGL active',
  canvas2d: 'Simple mode (2D)',
  webglRefused: 'The graphics card did not accept the full background.',
  webglLost: 'The connection to the graphics card was lost. The full background returns if it recovers.',
  backgroundStill: 'Still, because animations are reduced.',
  backgroundPaused: 'Paused while a module is open.',
  backgroundFps: 'Last reading on the menu: {fps} frames per second.',
  motionBySystem: 'Reduced by Windows',
  motionByYou: 'Reduced by you',
  motionOn: 'On',
  motionBySystemHint: 'To turn them on in this app only, choose Full.',
  database: 'Database',
  databaseOpen: 'Open',
  databaseUnreadable: 'Did not open: the file is damaged or in use',
  databaseBackup: 'Did not open: the backup is missing',
  databaseMigration: 'Did not open: the update failed',
  technical: 'Technical details',
  gpu: 'Graphics card: {name}',

  shortcuts: 'Keyboard shortcuts',
  shortcutsMode: 'Letter and number shortcuts',
  shortcutsOn: 'Single key',
  shortcutsOnHint: 'Letters and numbers work on their own.',
  shortcutsAlt: 'With Alt',
  shortcutsAltHint: 'Letters and numbers only with Alt. Good if you dictate or bump the keyboard.',
  shortcutsOff: 'Off',
  shortcutsOffHint: 'Letters and numbers do nothing. F1 to F8 and Esc still work.',
  shortcutsRest: 'The keys rest while you type or while a dialog is open.',
  homeShortcuts: 'On the home screen',
  homeMusic: 'Turn the menu music on or off',
  homeArrows: 'The left and right arrows move through the console seals.'
} as const satisfies MessagesLike<typeof base>
