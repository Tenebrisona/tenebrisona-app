import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Investigator } from '../../../src/shared/types/investigation.types.js'
import type { InvestigatorData } from '../../../src/shared/types/ipc.js'
import type { Mind } from '../../../src/shared/types/sanity.types.js'

type Handler = (event: unknown, ...args: unknown[]) => unknown
const { handlers, userData } = vi.hoisted(() => ({ handlers: new Map<string, Handler>(), userData: { path: '' } }))
vi.mock('electron', () => ({
  app: { getPath: () => userData.path },
  ipcMain: { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) }
}))

const { closeDb, getDb } = await import('../../services/db/connection.js')
const { registerInvestigatorHandlers } = await import('./investigator.ipc.js')
registerInvestigatorHandlers()

const invoke = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args)
const list = () => invoke('investigator:getByInvestigation', 1) as Investigator[]
const mind = (data: Partial<Mind> = {}): Mind => ({
  sanity: 80, mythos: 0, dayStart: 80, dayLoss: 0, phase: { name: 'sane' }, ...data
})
const data = (changes: Partial<InvestigatorData> = {}): InvestigatorData => ({
  player_name: 'Ana', character_name: 'Harvey Walters', status: 'alive', mind: mind(), ...changes
})
const create = () => invoke('investigator:create', { investigation_id: 1, ...data() }) as Investigator

/** Uses a real file, closed and opened again between steps. */
beforeEach(() => {
  userData.path = mkdtempSync(join(tmpdir(), 'tenebrisona-investigators-'))
  getDb().exec("INSERT INTO investigations (title, type) VALUES ('A', 'campaign')")
})
afterEach(() => {
  closeDb()
  rmSync(userData.path, { recursive: true, force: true })
})

describe('investigator channels', () => {
  it('keeps the changes after the app is opened again, until the investigator is deleted', () => {
    const { id } = create()
    expect(list()).toEqual([{ id, investigation_id: 1, in_session: 1, sanity: 80, external_id: null, vital: 'well', held_rounds: 0, ...data() }])

    invoke('investigator:update', id, data({ mind: mind({ sanity: 70, dayLoss: 10 }) }))
    closeDb()
    expect(list()).toMatchObject([{ id, sanity: 70, mind: { sanity: 70, dayStart: 80, dayLoss: 10 } }])

    invoke('investigator:delete', id)
    closeDb()
    expect(list()).toEqual([])
    expect(() => invoke('investigator:update', id, data())).toThrow(`investigator ${id} not found`)
    expect(() => invoke('investigator:delete', id)).toThrow('not found')
  })

  it('keeps who is dying until it is told otherwise', () => {
    const { id } = create()
    invoke('investigator:update', id, data({ vital: 'dying', held_rounds: 3 }))
    invoke('investigator:update', id, data())
    closeDb()
    expect(list()).toMatchObject([{ vital: 'dying', held_rounds: 3 }])
    for (const wrong of [{ vital: 'undead' }, { held_rounds: -1 }, { held_rounds: 1.5 }, { held_rounds: 100 }]) {
      expect(() => invoke('investigator:update', id, { ...data(), ...wrong })).toThrow(TypeError)
    }
  })

  it('keeps the actor of the virtual tabletop until it is told another one', () => {
    const { id } = invoke('investigator:create', { investigation_id: 1, ...data({ external_id: 'actor-1' }) }) as Investigator
    invoke('investigator:update', id, data({ character_name: 'Other name' }))
    closeDb()
    expect(list()).toMatchObject([{ character_name: 'Other name', external_id: 'actor-1' }])
    invoke('investigator:update', id, data({ external_id: null }))
    expect(list()).toMatchObject([{ external_id: null }])
    for (const external_id of ['', 'x'.repeat(101), 7] as string[]) {
      expect(() => invoke('investigator:update', id, data({ external_id }))).toThrow('external_id')
    }
  })

  it.each<Mind['phase']>([
    { name: 'sane' },
    { name: 'int_check' },
    { name: 'bout_due', insanity: { type: 'temporary', hours: 7 } },
    { name: 'bout', insanity: { type: 'indefinite' }, bout: { kind: 'paranoia', rounds: 4 } },
    { name: 'latent', insanity: { type: 'indefinite' } }
  ])('keeps the phase $name with all its data', (phase) => {
    const { id } = create()
    const saved = mind({ sanity: 41, mythos: 12, dayStart: 50, dayLoss: 9, phase })
    invoke('investigator:update', id, data({ status: 'insane', mind: saved }))
    closeDb()
    expect(list()[0]).toMatchObject({ status: 'insane', mind: saved })
  })

  it('changes only the chosen investigator', () => {
    const [a, b] = [create(), create()]
    invoke('investigator:update', b.id, data({ character_name: 'Outra' }))
    expect(list().map((item) => item.character_name)).toEqual([a.character_name, 'Outra'])
  })

  it('refuses invalid data and keeps what was saved', () => {
    const { id } = create()
    const refuse = (changes: object, message: string) =>
      expect(() => invoke('investigator:update', id, { ...data(), ...changes })).toThrow(message)
    refuse({ character_name: ' ' }, 'character_name')
    refuse({ status: 'zombie' }, 'status')
    refuse({ mind: undefined }, 'mind')
    refuse({ mind: mind({ sanity: 100 }) }, 'sanity')
    refuse({ mind: mind({ sanity: 80, mythos: 20 }) }, 'sanity')
    refuse({ mind: mind({ sanity: 0 }) }, 'permanent')
    refuse({ mind: mind({ phase: { name: 'permanent' } }) }, 'permanent')
    refuse({ mind: { ...mind(), phase: { name: 'latent' } } }, 'insanity')
    refuse({ mind: { ...mind(), phase: { name: 'bout', insanity: { type: 'indefinite' }, bout: { kind: 'x', rounds: 1 } } } }, 'kind')
    expect(list()).toMatchObject([data()])
  })

  it('refuses an investigator of an investigation that does not exist', () => {
    expect(() => invoke('investigator:create', { ...data(), investigation_id: 99 })).toThrow('FOREIGN KEY')
  })
})
