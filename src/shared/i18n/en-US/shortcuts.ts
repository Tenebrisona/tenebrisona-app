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
  effects: 'Play one of the first nine effects in sight',
  scenes: 'Start or cancel one of the first eight scenes',
  cancelScene: 'Cancel the running scene',
  undoLoss: 'Undo the last Sanity loss, in Live and on the Investigators tab',
  nextTrack: 'Next track of the playlist',
  escape: 'Closes the window on top. Outside an investigation, goes back to the main menu.',
  arrowKeys: 'Arrows',
  arrows: 'Left and right change the focused tab in Prep',
  range: '{first} to {last}',
  groupEverywhere: 'Anywhere in the app',
  groupInvestigation: 'In the investigation',
  groupLive: 'Only in Live'
} as const satisfies MessagesLike<typeof base>
