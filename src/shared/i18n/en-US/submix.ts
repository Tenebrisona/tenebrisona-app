import type { MessagesLike } from '../types.js'
import type { submix as base } from '../pt-BR/submix.js'

export const submix = {
  group: 'Table mix',
  dialogue: 'Dialogue',
  dialogueLabel: 'Dialogue Mode',
  dialogueTitle: 'Dialogue Mode: lowers only the music while the investigators talk',
  dialogueStatus: 'Dialogue Mode on.',
  open: 'Submix',
  title: 'Table submix',
  openTitle: 'Volumes of the music, the ambience and the effects',
  openLowered: 'Submix: a volume is below 100%',
  openMuted: 'Submix: a channel is muted',
  music: 'Music',
  ambience: 'Ambience',
  sfx: 'Effects',
  mute_music: 'Mute the music',
  mute_ambience: 'Mute the ambience',
  mute_sfx: 'Mute the effects',
  volume_music: 'Volume of the music',
  volume_ambience: 'Volume of the ambience',
  volume_sfx: 'Volume of the effects',
  muted: 'Muted',
  inDialogue: 'Dialogue: lowered',
  restore: 'Restore balance (100%)'
} as const satisfies MessagesLike<typeof base>
