/**
 * How a sound moves around the head of who listens, as plain numbers. The app and the phones of the players follow the same ones.
 *
 * In meters, as in Web Audio: x > 0 is the right, y > 0 is above, and z > 0 is behind the head.
 */

export const SPATIAL_PATHS = ['off', 'pass_behind', 'orbit', 'stalk_nape', 'retreat', 'overhead', 'corners'] as const
export type SpatialPath = (typeof SPATIAL_PATHS)[number]
export type MovingPath = Exclude<SpatialPath, 'off'>
export const MOVING_PATHS = SPATIAL_PATHS.filter((path) => path !== 'off')

export interface SpatialMotion {
  spatial_path: SpatialPath
  /** From 0 to 1: how wide the way is, how close it comes, and how much the air takes from what is far. */
  spatial_depth: number
  /** Of a loop, how fast it goes around. Of a shot, how much of the way it does before it ends. */
  spatial_speed: number
}

export const NO_MOTION: Readonly<SpatialMotion> = { spatial_path: 'off', spatial_depth: 0.7, spatial_speed: 1 }

export const SPATIAL_RANGES = {
  spatial_depth: { min: 0, max: 1 },
  spatial_speed: { min: 0.2, max: 3 }
} as const

/** What the panner does with the distance. The gain of a trajectory counts on it. */
export const SPATIAL_DISTANCE = { distanceModel: 'inverse', refDistance: 1, maxDistance: 20, rolloffFactor: 0.85 } as const

export interface TrajectoryOptions {
  /** From 0 to 1. */
  depth: number
  /** Only for a shot: a loop has it in the length of its cycle. */
  speed: number
  /** -1 comes from the left, and 1 from the right. In `stalk_nape`, it is the ear. */
  side: -1 | 1
  /** From 0 to 1, for a way that has more than one. */
  seed?: number
  /** The end meets the beginning. */
  isLoop?: boolean
}

export interface TrajectoryPoint {
  x: number
  y: number
  z: number
  /** Of a low-pass: what is left after the air. */
  airCutoffHz: number
  /** After the panner: gives back most of what the distance and the ears take. */
  gainCompensation: number
}

const OPEN_AIR_HZ = 20_000
const FAR_AIR_HZ = 1100
/** From here on, the air takes nothing more. */
const FAR_METERS = 6
/** Of a sound beside the head. Measured in Chromium, both ears together lose about 3 dB, and the nearest one alone almost nothing. */
export const EARS_GAIN = 1.25
/** The highest peak of the nearest ear over the one of the file, with the gain above. Only a sound full of highs gets there. */
export const SPATIAL_LIFT = 2

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const mix = (from: number, to: number, amount: number) => from + (to - from) * amount
/** From one distance to another as it is heard: in ratios. */
const mixDistance = (from: number, to: number, amount: number) => from * (to / from) ** amount
const smooth = (amount: number) => amount * amount * (3 - 2 * amount)
/** There and back: 0, 1 and 0 again at 2. */
const bounce = (turns: number) => 1 - Math.abs(1 - (turns % 2))

/** From one side to the other. A slow one does the middle of the way, where it matters; a fast one also comes back. */
const crossing = (progress: number, { speed, isLoop }: TrajectoryOptions) =>
  isLoop ? bounce(progress * 2) : speed >= 1 ? bounce(progress * speed) : 0.5 + (progress - 0.5) * speed
/** From the beginning to the end of the way. A shot always gets there: a slow one at the last moment, a fast one early. */
const reach = (progress: number, { speed, isLoop }: TrajectoryOptions) =>
  isLoop ? smooth(bounce(progress * 2)) : speed >= 1 ? Math.min(1, progress * speed) : progress ** (1 / speed)

type Place = [x: number, y: number, z: number]

/** `angle` is from the nape to the ear, and past it to the front, in degrees. */
function around(side: number, angle: number, distance: number): Place {
  const radians = (angle * Math.PI) / 180
  return [side * Math.sin(radians) * distance, 0, Math.cos(radians) * distance]
}

/** The most legs that a shot has room for in its points. */
const MAX_LEGS = 8
/** Part of a leg that it takes to move. The rest, it waits in the corner. */
const LEAP = 0.6

function corner(progress: number, { depth, speed, side, seed = 0, isLoop }: TrajectoryOptions): Place {
  const width = mix(0.9, 2.2, depth)
  const height = mix(0.8, 1.6, depth)
  const corners: Place[] = [[side, 1, 1], [-side, 1, 1], [side, 1, -1], [-side, 1, -1]]
  const legs = isLoop ? 4 : clamp(Math.round(4 * speed), 1, MAX_LEGS)
  const place = progress * legs
  const leg = Math.min(legs - 1, Math.floor(place))
  const first = leg + (seed < 0.5 ? 0 : 2)
  const amount = smooth(Math.min(1, (place - leg) / LEAP))
  const [from, to] = [corners[first % 4], corners[(first + 1) % 4]]
  return [mix(from[0], to[0], amount) * width, height, mix(from[2], to[2], amount) * width]
}

const PLACES: Record<MovingPath, (progress: number, options: TrajectoryOptions) => Place> = {
  pass_behind(progress, options) {
    const { depth, side } = options
    const across = 1 - 2 * crossing(progress, options)
    // Closer to the nape than to the ears
    return [side * across * mix(1, 3, depth), 0, mix(1.1, 0.4, depth) + 0.3 * across ** 2]
  },
  orbit(progress, { depth, speed, side, isLoop }) {
    const angle = progress * (isLoop ? 1 : speed) * 2 * Math.PI
    const [across, back] = [Math.cos(angle), Math.sin(angle)]
    const radius = mix(1, 1.8, depth)
    return [side * across * radius, 0, back * radius * (back > 0 ? 0.8 : 1.3)]
  },
  stalk_nape(progress, options) {
    const { depth, side } = options
    const near = reach(progress, options)
    return around(side, 65 * near ** 2, mixDistance(mix(2, 5.6, depth), mix(0.9, 0.12, depth), near))
  },
  retreat(progress, options) {
    const { depth, side } = options
    const away = reach(progress, options) ** 0.7
    return around(side, mix(110, 155, away), mixDistance(mix(0.9, 0.3, depth), mix(2.5, 6, depth), away))
  },
  overhead(progress, options) {
    const { depth, side } = options
    const across = 1 - 2 * crossing(progress, options)
    return [side * across * mix(0.8, 2.2, depth), 2, -across * mix(0.5, 1.6, depth)]
  },
  corners: corner
}

const distanceGain = (distance: number) => 1 / (1 + SPATIAL_DISTANCE.rolloffFactor * (Math.max(1, distance) - 1))
/** What is wanted of the distance: far is softer, but still there at a noisy table. */
const wantedGain = (distance: number) => Math.max(1, distance) ** -0.5

/** Where the sound is at a moment of its way, from 0 to 1, and what the way there does to it. */
export function sampleTrajectory(path: MovingPath, progress01: number, options: TrajectoryOptions): TrajectoryPoint {
  const depth = clamp(options.depth, SPATIAL_RANGES.spatial_depth.min, SPATIAL_RANGES.spatial_depth.max)
  const speed = clamp(options.speed, SPATIAL_RANGES.spatial_speed.min, SPATIAL_RANGES.spatial_speed.max)
  const [x, y, z] = PLACES[path](clamp(progress01, 0, 1), { ...options, depth, speed })
  const distance = Math.hypot(x, y, z)
  const air = depth * clamp((distance - 1) / (FAR_METERS - 1), 0, 1)
  return {
    x, y, z,
    airCutoffHz: OPEN_AIR_HZ * (FAR_AIR_HZ / OPEN_AIR_HZ) ** air,
    gainCompensation: (EARS_GAIN * wantedGain(distance)) / distanceGain(distance)
  }
}

/** Straight lines between this many points follow the whole way of a shot. */
export const TRAJECTORY_POINTS = 32

/** The way of a shot, from its beginning to its end, in equal times. */
export const shotTrajectory = (path: MovingPath, options: TrajectoryOptions): TrajectoryPoint[] =>
  Array.from({ length: TRAJECTORY_POINTS }, (_, i) => sampleTrajectory(path, i / (TRAJECTORY_POINTS - 1), options))

/** Seconds of one cycle of a loop at speed 1: around the head, or there and back. */
const CYCLE_SECONDS: Record<MovingPath, number> = { pass_behind: 14, orbit: 12, stalk_nape: 20, retreat: 16, overhead: 12, corners: 16 }

export const cycleSeconds = (path: MovingPath, speed: number): number => CYCLE_SECONDS[path] / speed

/** What gives a side to a sound that has none: `drawn` goes from -1 to 1, and is the same at the table and in a phone. */
export const trajectorySide = (pan: number, drawn: number): Pick<TrajectoryOptions, 'side' | 'seed'> =>
  ({ side: (pan || drawn) < 0 ? -1 : 1, seed: Math.abs(drawn) })

/** A way for a sound that has none, around a room. Never very fast: it is a place, and not an attack. */
export function drawMotion(random: () => number): SpatialMotion {
  const spatial_path = MOVING_PATHS[Math.min(MOVING_PATHS.length - 1, Math.floor(random() * MOVING_PATHS.length))]
  return { spatial_path, spatial_depth: mix(0.5, 0.9, random()), spatial_speed: mix(0.7, 1.2, random()) }
}
