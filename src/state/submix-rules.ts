export const SUBMIX_CHANNELS = ['music', 'ambience', 'sfx'] as const
export type SubmixChannel = (typeof SUBMIX_CHANNELS)[number]

/** About -15 dB: the music is still there, and the voices are over it. */
export const DIALOGUE_MUSIC_FACTOR = 0.18

/** Seconds of each change. A slider follows the finger; the others are heard as a fade. */
export const SUBMIX_RAMPS = { slider: 0.02, mute: 0.25, dialogueOn: 0.45, dialogueOff: 0.6 } as const

export interface SubmixState {
  /** From 0 to 1, and saved. */
  volumes: Readonly<Record<SubmixChannel, number>>
  /** Only for this session, as the dialogue mode: see `resetSubmixSession`. */
  muted: Readonly<Record<SubmixChannel, boolean>>
  /** Lowers only the music, for the investigators to talk. */
  dialogueMode: boolean
}

export const FULL_VOLUMES: SubmixState['volumes'] = { music: 1, ambience: 1, sfx: 1 }
export const NOTHING_MUTED: SubmixState['muted'] = { music: false, ambience: false, sfx: false }

export function effectiveSubmixGain(channel: SubmixChannel, { volumes, muted, dialogueMode }: SubmixState): number {
  if (muted[channel]) return 0
  return volumes[channel] * (channel === 'music' && dialogueMode ? DIALOGUE_MUSIC_FACTOR : 1)
}

/** How long a channel takes from one state to the next. */
export function submixRampSeconds(channel: SubmixChannel, before: SubmixState, now: SubmixState): number {
  if (before.muted[channel] !== now.muted[channel]) return SUBMIX_RAMPS.mute
  if (channel === 'music' && before.dialogueMode !== now.dialogueMode) return now.dialogueMode ? SUBMIX_RAMPS.dialogueOn : SUBMIX_RAMPS.dialogueOff
  return SUBMIX_RAMPS.slider
}

export type ChannelSignal = 'full' | 'lowered' | 'muted'

/** What the Keeper did to one channel. The dialogue mode has a sign of its own. */
export function channelSignal(channel: SubmixChannel, { volumes, muted }: Pick<SubmixState, 'volumes' | 'muted'>): ChannelSignal {
  if (muted[channel]) return 'muted'
  return volumes[channel] < 1 ? 'lowered' : 'full'
}

/** The strongest one of the three, for the button that hides them. */
export function submixSignal(state: Pick<SubmixState, 'volumes' | 'muted'>): ChannelSignal {
  const signals = SUBMIX_CHANNELS.map((channel) => channelSignal(channel, state))
  return signals.includes('muted') ? 'muted' : signals.includes('lowered') ? 'lowered' : 'full'
}
