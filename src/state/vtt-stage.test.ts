import { expect, it } from 'vitest'
import type { Asset, Playlist, Scene } from '../shared/types/investigation.types'
import { FULL_VOLUMES, NOTHING_MUTED } from './submix-rules'
import { MAX_STAGE_ITEMS, toStage } from './vtt-stage'
import type { StageSources } from './vtt-stage'

const asset = (id: number, type: Asset['type'], is_native_only: 0 | 1 = 0) => ({ id, type, title: `Som ${id}`, volume: 0.5, is_native_only, file_path: 'C:/segredo.ogg' }) as Asset
const [music, rain, scream, line, other, internal] = [
  asset(1, 'music'), asset(2, 'ambience'), asset(3, 'sfx'), asset(4, 'voice'), asset(5, 'ambience'), asset(6, 'music', 1)
]
const atmosphere = { id: 7, name: 'Porão', kind: 'continuous', stings: [{}], notes: 'segredo' } as unknown as Scene
const sequence = { id: 8, name: 'Queda', kind: 'sequential', steps: [] } as unknown as Scene
const SOURCES: StageSources = {
  investigation: { id: 1, title: 'A Casa' }, isLive: true, isPaused: true,
  assets: [music, rain, scream, line, other, internal],
  playlists: [{ id: 1, name: 'Calma' }, { id: 2, name: 'Tensão' }] as Playlist[],
  scenes: [atmosphere, sequence],
  loadout: { loops: [rain, music], effects: [line, scream] },
  playingIds: new Set([2, 3, 5, 6]),
  playback: { playlistId: 2, asset: music },
  runningSceneId: 8, atmosphereId: null, hasStings: false,
  volume: { master: 0.9, volumes: { ...FULL_VOLUMES, sfx: 0.3 }, muted: { ...NOTHING_MUTED, music: true }, dialogueMode: true }
}

it('tells what is on the table and what is on, in the order of the Keeper, and no file nor note', () => {
  const stage = toStage(SOURCES)
  expect(stage).toEqual({
    investigation: { id: 1, title: 'A Casa' }, isLive: true, isPaused: true,
    scenes: [
      { id: 7, name: 'Porão', kind: 'continuous', isActive: false, hasStings: true }, { id: 8, name: 'Queda', kind: 'sequential', isActive: true, hasStings: false }
    ],
    playlists: [{ id: 1, name: 'Calma', isPlaying: false, currentTrack: null }, { id: 2, name: 'Tensão', isPlaying: true, currentTrack: 'Som 1' }],
    // The rain of another scene is not in the repertoire, and a sound of the app is not of the library
    loops: [
      { id: 2, title: 'Som 2', type: 'ambience', isPlaying: true, volume: 0.5 }, { id: 1, title: 'Som 1', type: 'music', isPlaying: false, volume: 0.5 },
      { id: 5, title: 'Som 5', type: 'ambience', isPlaying: true, volume: 0.5 }
    ],
    effects: [{ id: 4, title: 'Som 4', type: 'voice', isPlaying: false }, { id: 3, title: 'Som 3', type: 'sfx', isPlaying: true }],
    submix: { master: 0.9, music: 1, ambience: 1, sfx: 0.3, musicMuted: true, ambienceMuted: false, sfxMuted: false, dialogueMode: true }
  })
  expect(JSON.stringify(stage)).not.toContain('segredo')
})

it('asks the atmosphere that is on whether a sting may strike now', () => {
  const stings = (hasStings: boolean) => toStage({ ...SOURCES, atmosphereId: 7, hasStings }).scenes[0]
  expect(stings(false)).toMatchObject({ isActive: true, hasStings: false })
  expect(stings(true)).toMatchObject({ isActive: true, hasStings: true })
})

it('keeps a huge library short, and never leaves out what plays', () => {
  const effects = Array.from({ length: MAX_STAGE_ITEMS * 2 }, (_, i) => asset(100 + i, 'sfx'))
  const last = effects.at(-1)!
  const listed = toStage({ ...SOURCES, loadout: { loops: [], effects }, playingIds: new Set([last.id]) }).effects
  expect(listed).toHaveLength(MAX_STAGE_ITEMS)
  expect(listed.slice(-2).map(({ id }) => id)).toEqual([100 + MAX_STAGE_ITEMS - 2, last.id])
})
