import type { Scene } from '../shared/types/investigation.types'
import type { VttIncomingEvent, VttTarget } from '../shared/types/vtt.types'
import type { MythosLevel } from '../shared/types/audio.types'
import { useInvestigatorsStore } from './investigators.store'
import { useMythosStore } from './mythos.store'
import { maxSanity } from './sanity-rules'
import { useScenesStore } from './scenes.store'
import { useVttStore } from './vtt.store'
import { findTarget, plainName, toSanityEvent, toSnapshot } from './vtt-rules'

const COMBAT_LEVEL: MythosLevel = 2

/** The level from before the combat, while the combat is what holds the Meter. The session screen may close and open meanwhile. */
let calmLevel: MythosLevel | null = null

export interface VttLinkOptions {
  /** What the button of the scene does when it is not running. */
  playScene: (scene: Scene) => void
  /** What "Parar tudo" does. */
  stopAll: () => void
  /** Whether a combat may change the Mythos Meter. */
  followsCombat: () => boolean
  random?: () => number
}

/** Who was not imported yet keeps the Sanity of the sheet. */
function followParty(event: VttIncomingEvent): void {
  if (event.type !== 'sanity.loss' && event.type !== 'sanity.gain') return
  const change = event.type === 'sanity.loss' ? -event.points : event.points
  useVttStore.setState(({ party }) => ({
    party: party.map((member) => (member.externalId === event.externalId && member.sanity !== undefined
      ? { ...member, sanity: Math.min(maxSanity(0), Math.max(0, member.sanity + change)) }
      : member))
  }))
}

/**
 * Takes the events of the virtual tabletop to the same stores that the buttons use, so
 * that the history of Ctrl+Z, the timeline and the sound see a click of the Keeper.
 */
export function createVttLink({ playScene, stopAll, followsCombat, random }: VttLinkOptions): (event: VttIncomingEvent) => void {
  /** Finds who it is, and remembers the actor for when the name changes. */
  const resolve = (target: VttTarget) => {
    const found = findTarget(useInvestigatorsStore.getState().investigators, target)
    if (found && target.externalId !== undefined && found.external_id !== target.externalId) {
      useInvestigatorsStore.getState().linkExternal(found.id, target.externalId)
    }
    return found
  }

  return (event) => {
    const { dispatch, level } = useMythosStore.getState()
    switch (event.type) {
      case 'party.sync':
        useVttStore.setState({ party: event.members })
        for (const member of event.members) {
          if (resolve(member)) continue
          // The actor was made again in the tabletop, with another id: the old one is in no member
          const orphans = useInvestigatorsStore.getState().investigators.map((investigator) =>
            event.members.some(({ externalId }) => externalId === investigator.external_id) ? investigator : { ...investigator, external_id: null })
          const found = findTarget(orphans, member)
          if (found) useInvestigatorsStore.getState().linkExternal(found.id, member.externalId)
        }
        return
      case 'investigator.upsert':
        resolve(event)
        return
      case 'sanity.loss':
      case 'sanity.gain':
      case 'sanity.int_check':
      case 'sanity.bout':
      case 'sanity.bout_end': {
        followParty(event)
        const investigator = resolve(event)
        const change = toSanityEvent(event, random)
        if (investigator && change) useInvestigatorsStore.getState().dispatchSanity(investigator.id, change)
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
      case 'scene.play': {
        const { scenes } = useScenesStore.getState()
        const wanted = event.nameOrId
        const scene = scenes.find(({ id, name }) => (typeof wanted === 'number' ? id === wanted : plainName(name) === plainName(wanted)))
        if (scene) playScene(scene)
        return
      }
      case 'audio.stop_all':
        return stopAll()
    }
  }
}

/** Sends the state of the session at once and after each change, until the answer is called. Then the bridge refuses events. */
export function publishSession(publish: typeof window.api.publishVttState): () => void {
  let isQueued = false
  let isOver = false
  const send = () => {
    isQueued = false
    if (isOver) return
    const snapshot = toSnapshot(useInvestigatorsStore.getState(), useMythosStore.getState())
    publish(snapshot).catch((error: unknown) => console.error('[VTT]', error))
  }
  // One event changes two stores, and it is a single change for the tabletop
  const queue = () => {
    if (isQueued) return
    isQueued = true
    queueMicrotask(send)
  }
  const unsubscribe = [useInvestigatorsStore.subscribe(queue), useMythosStore.subscribe(queue)]
  queue()
  return () => {
    isOver = true
    unsubscribe.forEach((stop) => stop())
    publish(null).catch((error: unknown) => console.error('[VTT]', error))
  }
}
