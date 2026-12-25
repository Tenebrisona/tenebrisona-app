import type { MessagesLike } from '../types.js'
import type { chase as base } from '../pt-BR/chase.js'

export const chase = {
  title: 'Chase',
  style_foot: 'On foot',
  style_vehicle: '1920s vehicle',
  style_underground: 'Underground',
  style_cosmic: 'Cosmic',
  role_flee: 'Escape',
  role_pursue: 'Hunt',
  distance_1: 'At the heels',
  distance_2: 'Close',
  distance_3: 'On the trail',
  distance_4: 'Ahead',
  distance_5: 'Far'
} as const satisfies MessagesLike<typeof base>
