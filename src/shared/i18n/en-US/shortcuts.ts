import type { MessagesLike } from '../types.js'
import type { shortcuts as base } from '../pt-BR/shortcuts.js'

export const shortcuts = {
  level1: 'Mythos Meter I, Investigation',
  level2: 'Mythos Meter II, Omen',
  level3: 'Mythos Meter III, Encounter',
  vacuum: 'Turn the Vacuum on or off',
  push: 'Push the Roll: hold while the dice roll',
  pushSuccess: 'Successful roll, while R is held',
  pushFail: 'Failed roll, while R is held',
  chaseStart: 'Start the chase',
  chaseCloser: 'Chase: the distance shrinks',
  chaseFarther: 'Chase: the distance grows',
  chaseFailed: 'Chase: stumble or hazard',
  chaseCleared: 'Chase: barrier cleared',
  dialogue: 'Dialogue Mode: lower only the music, or bring it back',
  effects: 'Play one of the first nine effects in sight',
  scenes: 'Start or cancel one of the first nine scenes',
  cancelScene: 'Cancel the running scene',
  undoLoss: 'Undo the last Sanity loss, in Live and on the Investigators tab',
  nextTrack: 'Next track of the playlist',
  escape: 'Closes the window on top. Outside an investigation, goes back to the main menu.',
  arrowKeys: 'Arrows',
  arrows: 'Left and right change the focused tab in Prep',
  range: '{first} to {last}',
  groupEverywhere: 'Anywhere in the app',
  groupLibrary: 'In the sound list of the Liber, with the focus on a button',
  libraryArrows: 'Up and down go to the same button of the previous or next sound',
  libraryPage: 'One screen of sounds up or down',
  libraryEnds: 'First or last sound of the list',
  groupInvestigation: 'In the investigation',
  groupLive: 'Only in Live'
} as const satisfies MessagesLike<typeof base>
