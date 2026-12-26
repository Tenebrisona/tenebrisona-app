import { useState } from 'react'
import { useInvestigatorsStore } from '../../state/investigators.store'
import { createMind, maxSanity, statusOf } from '../../state/sanity-rules'
import { plainName } from '../../state/vtt-rules'
import type { InvestigatorData } from '../../shared/types/ipc'
import type { VttPartyMember } from '../../shared/types/vtt.types'
import Modal from '../../shared/ui/modal/modal'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

type ImportPartyModalProps = {
  /** Who the tabletop has and the investigation does not. */
  strangers: readonly VttPartyMember[]
  onCreate: (data: InvestigatorData) => Promise<void>
  onClose: () => void
}

/** `link` is followed by the id of the investigator. */
type Choice = 'create' | 'skip' | `link:${number}`

const LINK = 'link:'

/** The characters of the virtual tabletop, for the Keeper to say what each one is. Nothing happens before the button. */
export default function ImportPartyModal({ strangers, onCreate, onClose }: ImportPartyModalProps) {
  useLocale()
  const { investigators, linkExternal } = useInvestigatorsStore()
  const [choices, setChoices] = useState<Readonly<Record<string, Choice>>>({})
  const [isSaving, setIsSaving] = useState(false)
  const [hasFailed, setHasFailed] = useState(false)

  const choiceOf = ({ externalId, characterName, sanity }: VttPartyMember): Choice => {
    const chosen = choices[externalId]
    if (chosen) return chosen
    // Somebody here has this name: making another one is only by choice
    const hasNamesake = investigators.some(({ character_name }) => plainName(character_name) === plainName(characterName))
    return hasNamesake || sanity === undefined ? 'skip' : 'create'
  }
  const isTaken = (choice: Choice, by: VttPartyMember) =>
    strangers.some((other) => other.externalId !== by.externalId && choiceOf(other) === choice)
  const chosen = strangers.filter((member) => choiceOf(member) !== 'skip')

  const save = async () => {
    setIsSaving(true)
    setHasFailed(false)
    try {
      for (const member of chosen) {
        const choice = choiceOf(member)
        if (choice.startsWith(LINK)) {
          linkExternal(Number(choice.slice(LINK.length)), member.externalId)
          continue
        }
        const mind = createMind(member.sanity ?? 0, member.mythos)
        await onCreate({
          character_name: member.characterName,
          player_name: member.playerName ?? t('investigations.importedPlayer'),
          status: statusOf(mind, member.isDead === true),
          mind,
          external_id: member.externalId
        })
      }
      onClose()
    } catch (cause) {
      console.error('[ImportParty]', cause)
      setHasFailed(true)
      setIsSaving(false)
    }
  }

  return (
    <Modal title={t('investigations.importTitle')} onClose={onClose}>
      <p>{t('investigations.importText')}</p>
      <ul className="party-list">
        {strangers.map((member) => {
          const { externalId, characterName, sanity, mythos = 0 } = member
          return (
            <li key={externalId}>
              <p>
                <strong>{characterName}</strong>
                <small className="numeric">
                  {sanity === undefined
                    ? t('investigations.importNoSanity')
                    : t('investigations.importFacts', { sanity: Math.min(sanity, maxSanity(mythos)), mythos })}
                </small>
              </p>
              <select
                value={choiceOf(member)}
                disabled={isSaving}
                aria-label={t('investigations.importChoice', { name: characterName })}
                onChange={(e) => setChoices({ ...choices, [externalId]: e.target.value as Choice })}
              >
                <option value="create" disabled={sanity === undefined}>{t('investigations.importCreate')}</option>
                {investigators.map(({ id, character_name }) => (
                  <option key={id} value={`${LINK}${id}`} disabled={isTaken(`${LINK}${id}`, member)}>
                    {t('investigations.importLink', { name: character_name })}
                  </option>
                ))}
                <option value="skip">{t('investigations.importSkip')}</option>
              </select>
            </li>
          )
        })}
      </ul>
      {hasFailed && <p className="message is-error" role="alert">{t('investigations.importFailed')}</p>}
      <div className="actions">
        <button type="button" data-ui-sound="small" onClick={onClose}>{t('common.cancel')}</button>
        <button type="button" data-ui-sound="small" className="is-primary" disabled={isSaving || chosen.length === 0} onClick={() => void save()}>
          {t('investigations.importConfirm')}
        </button>
      </div>
    </Modal>
  )
}
