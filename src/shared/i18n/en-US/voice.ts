import type { MessagesLike } from '../types.js'
import type { voice as base } from '../pt-BR/voice.js'

export const voice = {
  micOff: 'Open the microphone',
  micStarting: 'Opening…',
  micOn: 'Microphone open',
  pressToClose: ' press to close',
  echoDepth: 'Echo depth',
  bubbleSpeed: 'Bubble speed',
  perSecond: '{value} per second',
  panel: "Keeper's voice",
  hint: 'The voice comes out of the speakers transformed. If it howls, wear headphones, move the microphone away from the speakers or lower the voice volume. The microphone stays open when you switch to Live, and closes when you leave the investigation.',
  entity: 'Entity',
  voiceOption: 'Voice: {name}',
  yourVoices: 'Your voices',
  adjust: 'Settings of {name}',
  micFailed: 'The microphone did not open, or was turned off. Check that it is connected and allowed in the system settings.',
  duckingNotSaved: 'The choice is in use, but was not saved. When the app opens again, the previous one returns.',
  ducking: 'Lower the music when I speak',
  duckingOn: '{label}: on',
  duckingOff: '{label}: off',
  micDead: 'The microphone opened, but no sound comes from it. In Windows, under Settings, System, Sound, check which input device is in use and its volume.',
  volume: 'Voice volume',
  volumeNotSaved: 'The volume changed, but was not saved. When the app opens again, the previous one returns.',
  showInLive: 'Show the Voice Modulator in Live',
  choiceNotSaved: 'Could not save the choice. Try again.',
  castAll: 'None marked: Live shows them all.',
  castSome: 'Live shows only the marked ones, besides the voices of the app.',
  castNamed: '{name} in Live'
} as const satisfies MessagesLike<typeof base>
