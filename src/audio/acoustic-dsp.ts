import { createAcoustics } from '../shared/acoustics'

/** The ones of the app. Their buffers are made once. */
export const { createMachine, createRoom, recordNoise, rectifierCurve, ROOM_DISTANCE, ROOM_SECONDS } = createAcoustics()
