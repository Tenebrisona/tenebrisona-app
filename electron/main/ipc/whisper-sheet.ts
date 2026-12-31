import { MAX_HELD_ROUNDS } from '../../../src/shared/types/vital.types.js'
import type { PhoneSheet } from '../../../src/shared/types/whisper.types.js'
import { asBoolean, asId, asInteger, asList, asOneOf, asRecord, asText } from './validate.js'

const MAX_SHEETS = 200
const MAX_SANITY = 99

/** What the renderer wants the phones to show. A text of one investigator never reaches the page of another: each has its own. */
export const parsePhoneSheets = (value: unknown): PhoneSheet[] =>
  asList(value, 'sheets', MAX_SHEETS).map((item) => {
    const sheet = asRecord(item, 'sheet')
    const points = (name: 'sanity' | 'maxSanity' | 'mythos') => asInteger(sheet[name], name, 0, MAX_SANITY)
    const vital = sheet.vital === null ? null : asRecord(sheet.vital, 'vital')
    const bout = sheet.bout === null ? null : asRecord(sheet.bout, 'bout')
    return {
      investigatorId: asId(sheet.investigatorId, 'investigatorId'),
      playerName: asText(sheet.playerName, 'playerName'),
      sanity: points('sanity'),
      maxSanity: points('maxSanity'),
      mythos: points('mythos'),
      threshold: asOneOf(sheet.threshold, 'threshold', ['normal', 'stressed', 'broken', 'abyss']),
      phase: asOneOf(sheet.phase, 'phase', ['sane', 'int_check', 'bout_due', 'bout', 'latent', 'permanent']),
      insanity: sheet.insanity === null ? null : asOneOf(sheet.insanity, 'insanity', ['temporary', 'indefinite']),
      bout: bout && { label: asText(bout.label, 'label'), line: asText(bout.line, 'line'), rounds: asInteger(bout.rounds, 'rounds', 1, 10), omen: asInteger(bout.omen, 'omen', 1, 10) },
      vital: vital && {
        isDying: asBoolean(vital.isDying, 'isDying'), heldRounds: asInteger(vital.heldRounds, 'heldRounds', 0, MAX_HELD_ROUNDS), bpm: asInteger(vital.bpm, 'bpm', 20, 240)
      },
      isDead: asBoolean(sheet.isDead, 'isDead'),
      canLose: asBoolean(sheet.canLose, 'canLose'),
      canGain: asBoolean(sheet.canGain, 'canGain'),
      canEdit: asBoolean(sheet.canEdit, 'canEdit'),
      canWrite: asBoolean(sheet.canWrite, 'canWrite')
    }
  })
