import { t } from '../../shared/i18n'
import type { InvestigatorData } from '../../shared/types/ipc'
import type { VttPartyMember } from '../../shared/types/vtt.types'
import { useInvestigatorsStore } from '../../state/investigators.store'
import { statusOf } from '../../state/sanity-rules'
import { useVttStore } from '../../state/vtt.store'
import { importableOf, mindOfMember } from '../../state/vtt-rules'
import { useInvestigationStore } from './investigation.store'

/** A character of the tabletop, as an investigator who is not here yet. */
export function toInvestigator(member: VttPartyMember): InvestigatorData {
  const mind = mindOfMember(member)
  return {
    character_name: member.characterName,
    player_name: member.playerName ?? t('investigations.importedPlayer'),
    status: statusOf(mind, member.isDead === true),
    mind,
    external_id: member.externalId
  }
}

let isImporting = false

/** What the button of the tabletop does: everybody who needs no choice of the Keeper. The others wait for the list of Preparo. */
export async function importStrangers(investigationId: number): Promise<void> {
  if (isImporting) return
  isImporting = true
  try {
    for (const { externalId } of importableOf(useVttStore.getState().party, useInvestigatorsStore.getState().investigators)) {
      // Each one is asked for again: the sheet, or the group, may have changed while the one before was saved
      const member = importableOf(useVttStore.getState().party, useInvestigatorsStore.getState().investigators).find((one) => one.externalId === externalId)
      if (!member) continue
      const created = await window.api.createInvestigator({ investigation_id: investigationId, ...toInvestigator(member) })
      if (useInvestigationStore.getState().activeInvestigation?.id !== investigationId) return
      useInvestigatorsStore.getState().addInvestigator(created)
    }
  } catch (error) {
    console.error('[ImportParty]', error)
  } finally {
    isImporting = false
  }
}
