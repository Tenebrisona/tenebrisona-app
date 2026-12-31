import type { Asset, Investigator, Scene } from '../shared/types/investigation.types'
import type { BoutKind } from '../shared/types/sanity.types'
import type { VttIncomingEvent, VttStage, VttTarget } from '../shared/types/vtt.types'
import { selectEffects, selectLibrary, useAudioStore } from './audio.store'
import { boutFromRoll, rollD10 } from './bout-table'
import type { MythosLevel } from '../shared/types/audio.types'
import type { ChaseOutcome } from '../shared/types/chase.types'
import type { ChaseEvent } from './chase-rules'
import { useChaseStore } from './chase.store'
import { useInvestigatorsStore } from './investigators.store'
import { useMythosStore } from './mythos.store'
import { usePlaylistsStore } from './playlists.store'
import { useScenesStore } from './scenes.store'
import { saveMasterVolume, saveSubmixVolume, toggleDialogueMode, toggleSubmixMute, useVolumeStore } from './volume.store'
import { useVttStore } from './vtt.store'
import { alignEvents, findTarget, followSheet, plainName, toSanityEvents, toSnapshot } from './vtt-rules'
import { listenerOf, useWhisperStore } from './whisper.store'

const COMBAT_LEVEL: MythosLevel = 2
/** Dragging a volume, or a sound that starts and ends, changes the stage many times in a second. */
const STAGE_MS = 100

/** The level from before the combat, while the combat is what holds the Meter. The session screen may close and open meanwhile. */
let calmLevel: MythosLevel | null = null

export interface VttLinkOptions {
  /** What the button of the scene does when it is not running. */
  playScene: (scene: Scene) => void
  /** Stops the scene with this id, if it is on. Without one, the sequence and the atmosphere. */
  stopScene: (id?: number) => void
  /** What the button of the sting does. */
  strikeSting: (assetId?: number) => void
  togglePlaylist: (id: number) => void
  nextTrack: () => void
  toggleLoop: (asset: Asset) => void
  setLoopVolume: (asset: Asset, volume: number) => void
  fireEffect: (asset: Asset) => void
  /** Never on the table, not even when nobody listens. */
  whisper: (investigator: Investigator, cue: { bout: BoutKind } | { asset: Asset }) => void
  /** Creates who is only in the tabletop. */
  importStrangers: () => void
  /** What "Parar tudo" does. */
  stopAll: () => void
  /** Whether a combat may change the Mythos Meter. */
  followsCombat: () => boolean
  /** What "Iniciar Perseguição" does, with its music. */
  startChase: (options: Pick<Extract<ChaseEvent, { type: 'chase_started' }>, 'role' | 'style' | 'distance'>) => void
  /** What the buttons that end the chase do. */
  endChase: (outcome: ChaseOutcome) => void
  /** Whether the chase tracker of the tabletop moves the chase. */
  followsChase: () => boolean
  /** What the pause button of Ao Vivo does. */
  setPaused: (isPaused: boolean) => void
  random?: () => number
}

const failed = (error: unknown) => console.error('[VTT]', error)
/** A sound that the Keeper may use: the ones that only serve the app are not in the library. */
const findAsset = (id: number, select: (assets: readonly Asset[]) => Asset[]) =>
  select(selectLibrary(useAudioStore.getState().assets)).find((asset) => asset.id === id)
const selectLoops = (assets: readonly Asset[]) => assets.filter(({ type }) => type === 'music' || type === 'ambience')

function followParty(event: VttIncomingEvent & VttTarget): void {
  useVttStore.setState(({ party }) => ({
    party: party.map((member) => (member.externalId === event.externalId ? followSheet(member, event) : member))
  }))
}

/**
 * Takes the events of the virtual tabletop to the same stores that the buttons use, so
 * that the history of Ctrl+Z, the timeline and the sound see a click of the Keeper.
 */
export function createVttLink({
  playScene, stopScene, strikeSting, togglePlaylist, nextTrack, toggleLoop, setLoopVolume, fireEffect, whisper, importStrangers,
  stopAll, followsCombat, startChase, endChase, followsChase, setPaused, random
}: VttLinkOptions): (event: VttIncomingEvent) => void {
  /** Finds who it is, and remembers the actor for when the name changes. */
  const resolve = (target: VttTarget) => {
    const found = findTarget(useInvestigatorsStore.getState().investigators, target)
    if (found && target.externalId !== undefined && found.external_id !== target.externalId) {
      useInvestigatorsStore.getState().linkExternal(found.id, target.externalId)
    }
    return found
  }

  return (event) => {
    if ('auto' in event && event.auto && !followsChase()) return
    const { dispatch, level } = useMythosStore.getState()
    switch (event.type) {
      case 'party.sync':
        useVttStore.setState({ party: event.members })
        for (const member of event.members) {
          const paired = resolve(member)
          // Never the other way around: the Keeper may have marked a death only in the app
          if (paired && member.isDead) useInvestigatorsStore.getState().setDead(paired.id, true)
          if (paired) {
            // A loss that only the app knows still counts for the day
            const dayLoss = Math.max(member.dayLoss ?? 0, paired.mind.dayLoss)
            useInvestigatorsStore.getState().dispatchSanity(paired.id, alignEvents({ ...member, dayLoss }, random, paired.mind.phase.name))
            continue
          }
          // The actor was made again in the tabletop, with another id: the old one is in no member
          const orphans = useInvestigatorsStore.getState().investigators.map((investigator) =>
            event.members.some(({ externalId }) => externalId === investigator.external_id) ? investigator : { ...investigator, external_id: null })
          const found = findTarget(orphans, member)
          if (found) useInvestigatorsStore.getState().linkExternal(found.id, member.externalId)
        }
        return
      case 'party.import_strangers':
        return importStrangers()
      case 'investigator.link':
        // Who had this character before loses it: one character is one investigator
        useInvestigatorsStore.getState().linkExternal(event.id, event.externalId)
        return
      case 'investigator.upsert':
        resolve(event)
        return
      case 'investigator.sync':
      case 'sanity.loss':
      case 'sanity.gain':
      case 'sanity.int_check':
      case 'sanity.bout':
      case 'sanity.bout_end':
      case 'sanity.mythos':
      case 'sanity.temporary_start':
      case 'sanity.temporary_end':
      case 'sanity.indefinite_start':
      case 'sanity.indefinite_end':
      case 'sanity.day_end': {
        followParty(event)
        const investigator = resolve(event)
        if (investigator) useInvestigatorsStore.getState().dispatchSanity(investigator.id, toSanityEvents(event, investigator.mind, random))
        return
      }
      case 'investigator.status': {
        followParty(event)
        const investigator = resolve(event)
        if (investigator) useInvestigatorsStore.getState().setDead(investigator.id, event.isDead)
        return
      }
      case 'roll.push_start':
        return dispatch({ type: 'push_started' })
      case 'roll.push_end':
        return dispatch({ type: 'push_ended', result: event.result })
      case 'mythos.level':
        return dispatch({ type: 'level_set', level: event.level })
      case 'mythos.vacuum':
        return dispatch({ type: event.active ? 'vacuum_started' : 'vacuum_ended' })
      case 'combat.start':
        // A second combat at the same time: the first one already knows the level to give back
        if (calmLevel !== null && level === COMBAT_LEVEL) return
        calmLevel = null
        // A silence of the Keeper is worth more than an automatic event
        if (!followsCombat() || level >= COMBAT_LEVEL || useMythosStore.getState().isVacuum) return
        calmLevel = level
        return dispatch({ type: 'level_set', level: COMBAT_LEVEL })
      case 'combat.end': {
        const before = calmLevel
        calmLevel = null
        // The Keeper chose another level meanwhile, or made a silence: that is what counts
        if (before === null || level !== COMBAT_LEVEL || useMythosStore.getState().isVacuum) return
        return dispatch({ type: 'level_set', level: before })
      }
      case 'chase.start':
        return startChase({ role: event.role, style: event.style, distance: event.distance })
      case 'chase.distance':
        return useChaseStore.getState().dispatch({
          type: 'distance_changed', ...('delta' in event ? { delta: event.delta } : { distance: event.distance })
        })
      case 'chase.obstacle':
        return useChaseStore.getState().dispatch({
          type: event.result === 'failed' ? 'obstacle_failed' : 'obstacle_cleared', movesDistance: event.movesDistance
        })
      case 'chase.end':
        return endChase(event.outcome)
      case 'scene.play': {
        const { scenes } = useScenesStore.getState()
        const wanted = event.nameOrId
        const scene = scenes.find(({ id, name }) => (typeof wanted === 'number' ? id === wanted : plainName(name) === plainName(wanted)))
        if (scene) playScene(scene)
        return
      }
      case 'scene.stop':
        return stopScene(event.id)
      case 'scene.sting':
        return strikeSting(event.assetId)
      case 'playlist.toggle':
        if (usePlaylistsStore.getState().playlists.some(({ id }) => id === event.id)) togglePlaylist(event.id)
        return
      case 'playlist.next':
        return nextTrack()
      case 'loop.toggle':
      case 'loop.volume': {
        const asset = findAsset(event.id, selectLoops)
        if (!asset) return
        return event.type === 'loop.toggle' ? toggleLoop(asset) : setLoopVolume(asset, event.volume)
      }
      case 'effect.fire': {
        const asset = findAsset(event.id, selectEffects)
        if (asset) fireEffect(asset)
        return
      }
      case 'submix.dialogue':
        if (event.active !== useVolumeStore.getState().dialogueMode) toggleDialogueMode()
        return
      case 'submix.mute':
        if (event.muted !== useVolumeStore.getState().muted[event.channel]) toggleSubmixMute(event.channel)
        return
      case 'submix.volume':
        return void (event.channel === 'master' ? saveMasterVolume(event.volume) : saveSubmixVolume(event.channel, event.volume)).catch(failed)
      case 'whisper.cue': {
        const investigator = resolve(event)
        if (!investigator) return
        if (event.kind === 'asset') {
          const asset = findAsset(event.assetId, (assets) => [...assets])
          if (asset) whisper(investigator, { asset })
          return
        }
        const { phase } = investigator.mind
        return whisper(investigator, { bout: event.bout ?? (phase.name === 'bout' ? phase.bout.kind : boutFromRoll(rollD10(random))) })
      }
      case 'audio.stop_all':
        return stopAll()
      case 'session.pause':
        return setPaused(event.paused)
      // The app takes this one, with or without a session
      case 'investigation.open':
        return
    }
  }
}

export interface StageSource {
  read: () => VttStage
  subscribe: (listener: () => void) => () => void
}

/** Sends the state of the session at once and after each change, until the answer is called. Then the bridge refuses events. */
export function publishSession(publish: typeof window.api.publishVttState, stage: StageSource): () => void {
  let isQueued = false
  let stageTimer: ReturnType<typeof setTimeout> | undefined
  let isOver = false
  const send = () => {
    isQueued = false
    if (isOver) return
    clearTimeout(stageTimer)
    stageTimer = undefined
    const whispers = useWhisperStore.getState()
    const snapshot = toSnapshot(
      useInvestigatorsStore.getState(), useMythosStore.getState(), useChaseStore.getState(), stage.read(), (id) => listenerOf(whispers, id) !== undefined
    )
    publish(snapshot).catch(failed)
  }
  // One event may change several stores, and it is a single change for the tabletop
  const queue = () => {
    if (isQueued) return
    isQueued = true
    queueMicrotask(send)
  }
  const queueStage = () => { stageTimer ??= setTimeout(send, STAGE_MS) }
  const unsubscribe = [
    ...[useInvestigatorsStore, useMythosStore, useChaseStore, useWhisperStore].map((store) => store.subscribe(queue)), stage.subscribe(queueStage)
  ]
  queue()
  return () => {
    isOver = true
    clearTimeout(stageTimer)
    unsubscribe.forEach((stop) => stop())
    publish(null).catch(failed)
  }
}
