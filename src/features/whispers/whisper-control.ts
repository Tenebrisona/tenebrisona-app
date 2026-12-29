import { boutLabel } from '../../shared/game-labels'
import { listenerOf, sendWhisper, useWhisperStore } from '../../state/whisper.store'
import type { Asset, Investigator } from '../../shared/types/investigation.types'
import type { BoutKind } from '../../shared/types/sanity.types'
import { useSessionLogStore } from '../investigations/session-log.store'

/** As long as the blow that opens a bout. */
const BOUT_SECONDS = 8

/**
 * A sound that the virtual tabletop asked for, only for this investigator. When nobody listens or confirms, it is not
 * played: on the table it would give the secret away.
 */
export async function whisperTo({ id, character_name: name, investigation_id }: Investigator, cue: { bout: BoutKind } | { asset: Asset }): Promise<void> {
  if (!listenerOf(useWhisperStore.getState(), id)) return
  const { cueId } = await sendWhisper(id, 'asset' in cue ? { kind: 'asset', assetId: cue.asset.id } : { kind: 'bout', bout: cue.bout, seconds: BOUT_SECONDS })
  if (cueId === null) return
  const title = 'asset' in cue ? cue.asset.title : boutLabel(cue.bout)
  useSessionLogStore.getState().addEntry(investigation_id, 'whisper_sent', { investigatorId: id, name, title })
}
