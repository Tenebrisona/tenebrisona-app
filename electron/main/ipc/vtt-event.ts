import { CHASE_DISTANCES, CHASE_OUTCOMES, CHASE_ROLES, CHASE_STYLES } from '../../../src/shared/types/chase.types.js'
import type { ChaseDistance } from '../../../src/shared/types/chase.types.js'
import { EXTERNAL_ID_MAX_LENGTH, TITLE_MAX_LENGTH } from '../../../src/shared/types/investigation.types.js'
import { BOUT_KINDS } from '../../../src/shared/types/sanity.types.js'
import type { VttIncomingEvent, VttPartyMember, VttTarget } from '../../../src/shared/types/vtt.types.js'
import { asBoolean, asInteger, asList, asOneOf, asRecord, asText } from './validate.js'

const MAX_PARTY = 50
const MAX_POINTS = 99
const EVENT_TYPES = [
  'party.sync', 'investigator.upsert', 'sanity.loss', 'sanity.gain', 'sanity.int_check', 'sanity.bout', 'sanity.bout_end',
  'sanity.mythos', 'sanity.temporary_end', 'sanity.indefinite_end', 'sanity.day_end', 'investigator.status',
  'roll.push_start', 'roll.push_end', 'mythos.level', 'mythos.vacuum', 'combat.start', 'combat.end',
  'chase.start', 'chase.distance', 'chase.obstacle', 'chase.end', 'scene.play', 'audio.stop_all', 'session.pause'
] as const satisfies readonly VttIncomingEvent['type'][]

const isAbsent = (value: unknown): value is undefined | null => value === undefined || value === null

function asMember(value: unknown): Required<VttTarget> {
  const { externalId, characterName } = asRecord(value, 'member')
  return {
    externalId: asText(externalId, 'externalId', EXTERNAL_ID_MAX_LENGTH),
    characterName: asText(characterName, 'characterName', TITLE_MAX_LENGTH)
  }
}

function asPartyMember(value: unknown): VttPartyMember {
  const { sanity, mythos, isDead, playerName } = asRecord(value, 'member')
  return {
    ...asMember(value),
    ...(!isAbsent(sanity) && { sanity: asInteger(sanity, 'sanity', 0, MAX_POINTS) }),
    ...(!isAbsent(mythos) && { mythos: asInteger(mythos, 'mythos', 0, MAX_POINTS) }),
    ...(!isAbsent(isDead) && { isDead: asBoolean(isDead, 'isDead') }),
    ...(!isAbsent(playerName) && { playerName: asText(playerName, 'playerName', TITLE_MAX_LENGTH) })
  }
}

function asTarget({ externalId, characterName }: Record<string, unknown>): VttTarget {
  if (isAbsent(externalId) && isAbsent(characterName)) throw new TypeError('externalId or characterName is required')
  return {
    ...(!isAbsent(externalId) && { externalId: asText(externalId, 'externalId', EXTERNAL_ID_MAX_LENGTH) }),
    ...(!isAbsent(characterName) && { characterName: asText(characterName, 'characterName', TITLE_MAX_LENGTH) })
  }
}

export const asDistance = (value: unknown): ChaseDistance =>
  asInteger(value, 'distance', CHASE_DISTANCES[0], CHASE_DISTANCES.length) as ChaseDistance

/** One step, or the place where it is now: never both. */
function asMove({ delta, distance }: Record<string, unknown>): { delta: -1 | 1 } | { distance: ChaseDistance } {
  if (isAbsent(delta) === isAbsent(distance)) throw new TypeError('either delta or distance is required')
  if (isAbsent(delta)) return { distance: asDistance(distance) }
  if (delta !== -1 && delta !== 1) throw new TypeError('delta must be -1 or 1')
  return { delta }
}

const asSource = ({ auto }: Record<string, unknown>): { auto?: boolean } => (isAbsent(auto) ? {} : { auto: asBoolean(auto, 'auto') })

/** What a tabletop sent, which is not trusted. Returns only the fields of the contract. */
export function parseVttEvent(value: unknown): VttIncomingEvent {
  const data = asRecord(value, 'event')
  const type = asOneOf(data.type, 'type', EVENT_TYPES)
  switch (type) {
    case 'party.sync':
      return { type, members: asList(data.members, 'members', MAX_PARTY).map(asPartyMember) }
    case 'investigator.upsert':
      return { type, ...asMember(data) }
    case 'sanity.loss':
    case 'sanity.gain':
      return { type, ...asTarget(data), points: asInteger(data.points, 'points', 1, MAX_POINTS) }
    case 'sanity.int_check':
      return { type, ...asTarget(data), passed: asBoolean(data.passed, 'passed') }
    case 'sanity.bout':
      return {
        type,
        ...asTarget(data),
        ...(!isAbsent(data.kind) && { kind: asOneOf(data.kind, 'kind', BOUT_KINDS) }),
        ...(!isAbsent(data.rounds) && { rounds: asInteger(data.rounds, 'rounds', 1, 10) })
      }
    case 'sanity.mythos':
      return { type, ...asTarget(data), mythos: asInteger(data.mythos, 'mythos', 0, MAX_POINTS) }
    case 'investigator.status':
      return { type, ...asTarget(data), isDead: asBoolean(data.isDead, 'isDead') }
    case 'sanity.temporary_end':
    case 'sanity.indefinite_end':
    case 'sanity.day_end':
    case 'sanity.bout_end':
      return { type, ...asTarget(data) }
    case 'roll.push_end':
      return { type, result: isAbsent(data.result) ? null : asOneOf(data.result, 'result', ['success', 'fail']) }
    case 'mythos.level':
      return { type, level: asInteger(data.level, 'level', 1, 3) as 1 | 2 | 3 }
    case 'mythos.vacuum':
      return { type, active: asBoolean(data.active, 'active') }
    case 'chase.start':
      return {
        type,
        ...(!isAbsent(data.role) && { role: asOneOf(data.role, 'role', CHASE_ROLES) }),
        ...(!isAbsent(data.style) && { style: asOneOf(data.style, 'style', CHASE_STYLES) }),
        ...(!isAbsent(data.distance) && { distance: asDistance(data.distance) }),
        ...asSource(data)
      }
    case 'chase.distance':
      return { type, ...asMove(data), ...asSource(data) }
    case 'chase.obstacle':
      return {
        type,
        result: asOneOf(data.result, 'result', ['failed', 'cleared']),
        ...(!isAbsent(data.movesDistance) && { movesDistance: asBoolean(data.movesDistance, 'movesDistance') }),
        ...asSource(data)
      }
    case 'chase.end':
      return { type, outcome: asOneOf(data.outcome, 'outcome', CHASE_OUTCOMES), ...asSource(data) }
    case 'scene.play':
      return {
        type,
        nameOrId: typeof data.nameOrId === 'number'
          ? asInteger(data.nameOrId, 'nameOrId', 1, Number.MAX_SAFE_INTEGER)
          : asText(data.nameOrId, 'nameOrId', TITLE_MAX_LENGTH)
      }
    case 'session.pause':
      return { type, paused: asBoolean(data.paused, 'paused') }
    default:
      return { type }
  }
}
