import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { PiPencilSimpleFill, PiXBold } from 'react-icons/pi'
import type { Investigation } from '../../shared/types/investigation.types'
import { notesSections, withJot } from '../investigations/notes-text'
import { useNotesStore } from '../investigations/notes.store'
import { useSessionLogStore } from '../investigations/session-log.store'
import Notices from '../soundboard/Notices'
import type { Notice } from '../soundboard/Notices'
import { useAtmosphere, useScenePlayer } from '../soundboard/scene-player'
import NotesEditor from './NotesEditor'
import NotesIndex from './NotesIndex'
import { formatDate, t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import './dossier.css'

export const LIVE_DOSSIER_ID = 'live-dossier'
const JOT_MAX_LENGTH = 300

type LiveDossierProps = {
  investigation: Investigation
  /** The ones of the stage, which it covers. */
  notices: Notice[]
  /** The quick note that is not in the dossier yet. It outlives the panel. */
  jot: string
  onJot: (jot: string) => void
  onClose: () => void
}

/**
 * LiveDossier — the notes over the stage of Ao Vivo. The Sanity and the tension stay in sight and in
 * reach, and so do the keys of the session: the text is only read, until the Keeper asks to edit it.
 */
export default function LiveDossier({ investigation, notices, jot, onJot, onClose }: LiveDossierProps) {
  useLocale()
  const { id, notes } = investigation
  const text = useNotesStore((s) => s.drafts[id]) ?? notes
  const hasSaveError = useNotesStore((s) => s.hasSaveError)
  const [isEditing, setIsEditing] = useState(false)
  const [isFull, setIsFull] = useState(false)
  const reader = useRef<HTMLDivElement>(null)
  const cameFrom = useRef<Element | null>(null)
  const sections = notesSections(text)

  useEffect(() => {
    cameFrom.current ??= document.activeElement
    reader.current?.focus()
    return () => {
      // A click outside has already chosen where the focus goes
      if (document.activeElement !== document.body) return
      const opener = document.querySelector<HTMLElement>('.session-dossier')
      const last = cameFrom.current
      if (last instanceof HTMLElement && last.isConnected && last !== document.body) last.focus()
      else opener?.focus()
    }
  }, [])

  // Before the keys of the session: this Esc must not cancel the scene that is on
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      // It closes what is on top first
      if (document.querySelector('dialog[open], [popover="auto"]:popover-open')) return
      event.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', onKeyDown, { capture: true })
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true })
  }, [onClose])

  const save = (event: FormEvent) => {
    event.preventDefault()
    const line = jot.trim()
    if (!line) return
    const now = new Date()
    const time = formatDate(now, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    const next = withJot(text, `[${time}] ${line}`, t('dossier.jots'))
    setIsFull(next === null)
    if (next === null) return
    useNotesStore.getState().write(id, next)
    void useNotesStore.getState().flush()
    // The timeline tells it too, among what was heard and lost at that moment
    useSessionLogStore.getState().addEntry(id, 'note_jotted', { text: line }, now)
    onJot('')
    // Out of the field, so that the next key is of the session again
    reader.current?.focus()
    requestAnimationFrame(() => reader.current?.scrollTo({ top: reader.current.scrollHeight }))
  }

  return (
    <section id={LIVE_DOSSIER_ID} className="live-dossier" aria-labelledby={`${LIVE_DOSSIER_ID}-title`}>
      <header>
        <h3 id={`${LIVE_DOSSIER_ID}-title`}>{t('session.tab_dossier')}</h3>
        <button type="button" aria-pressed={isEditing} onClick={() => setIsEditing(!isEditing)}>
          <PiPencilSimpleFill aria-hidden="true" />{t('dossier.edit')}
        </button>
        <button type="button" className="is-icon is-quiet" aria-label={t('dossier.close')} title={t('dossier.close')} onClick={onClose}>
          <PiXBold aria-hidden="true" />
        </button>
      </header>
      <Notices notices={notices} />
      <SceneNotes />
      {isEditing ? <NotesEditor investigation={investigation} isFocused /> : (
        <>
          <NotesIndex
            sections={sections}
            onOpen={({ start }) => reader.current?.querySelector(`[data-start="${start}"]`)?.scrollIntoView({ block: 'start' })}
          />
          <div ref={reader} className="dossier-reader" role="group" aria-label={t('dossier.notes')} tabIndex={0}>
            {sections.length === 0 && <p className="hint">{t('dossier.empty')}</p>}
            {sections.map(({ title, body, start }) => (
              <div key={start} data-start={start}>
                {title !== null && <h4>{title}</h4>}
                {body && <p>{body}</p>}
              </div>
            ))}
          </div>
          {hasSaveError && <p className="message is-error" role="alert">{t('dossier.notSaved')}</p>}
          {isFull && <p className="message is-error" role="alert">{t('dossier.full')}</p>}
          <form className="dossier-jot" onSubmit={save}>
            <input
              type="text"
              value={jot}
              maxLength={JOT_MAX_LENGTH}
              autoComplete="off"
              aria-label={t('dossier.jot')}
              placeholder={t('dossier.jot')}
              onChange={(e) => onJot(e.target.value)}
            />
            <button type="submit">{t('dossier.addJot')}</button>
          </form>
        </>
      )}
    </section>
  )
}

/** What the Keeper wrote about the scenes that are on. */
function SceneNotes() {
  const { scene } = useAtmosphere()
  const running = useScenePlayer((s) => s.running?.scene)
  const scenes = [running, scene].flatMap((one) => (one?.notes ? [one] : []))
  if (scenes.length === 0) return null
  return (
    <dl className="dossier-scenes">
      {scenes.map(({ id, name, notes }) => <div key={id}><dt>{name}</dt><dd>{notes}</dd></div>)}
    </dl>
  )
}
