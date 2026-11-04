import type { MessagesLike } from '../types.js'
import type { devices as base } from '../pt-BR/devices.js'

export const devices = {
  title: 'Audio devices',
  table: 'Table output or virtual cable',
  systemDefault: 'System default',
  output: 'Output {number}',
  input: 'Microphone {number}',
  gone: 'Chosen device (disconnected)',
  monitor: 'Keeper headphones',
  sameAsTable: 'Same output as the table',
  monitorHint: 'With separate headphones, your own live voice does not come back in them.',
  monitorVolume: 'Headphones volume',
  liveVoice: 'Hear my live voice in the headphones (only for testing)',
  liveVoiceHint: 'Needs headphones other than the table output.',
  test: 'Test outputs',
  testFailed: 'The test did not play. Check the devices and try again.',
  mic: 'Keeper microphone',
  callTitle: 'For Discord or OBS to hear the app:',
  callStep1: 'Choose a virtual audio cable as the table output.',
  callStep2: 'In Discord or OBS, use the same cable as the audio input.',
  tableLost: 'The table output is gone. Sound uses the system default until it returns.',
  monitorLost: 'The Keeper headphones are gone. They stay silent until they return.',
  micLost: 'The chosen microphone is gone. The system default takes its place until it returns.'
} as const satisfies MessagesLike<typeof base>
