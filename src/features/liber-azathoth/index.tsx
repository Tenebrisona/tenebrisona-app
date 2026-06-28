import { useState, useSyncExternalStore } from 'react'
import type { KeyboardEvent } from 'react'
import { PiWarningFill } from 'react-icons/pi'
import { NativeSounds } from '../../audio/NativeSounds'
import NativeSoundsPage from '../native-sounds'
import LibraryPage from './LibraryPage'
import './tabs.css'

const TABS = [
  { id: 'library', label: 'Biblioteca', Page: LibraryPage },
  { id: 'native', label: 'Efeitos Nativos', Page: NativeSoundsPage }
] as const
type TabId = (typeof TABS)[number]['id']

/** Liber Azathoth — every sound of the app: the ones that the Keeper brings, and the ones that it makes. */
export default function LiberAzathoth() {
  const [tab, setTab] = useState<TabId>('library')
  /** Where the open page says its count, beside the tabs. */
  const [status, setStatus] = useState<HTMLElement | null>(null)
  const hasProblems = useSyncExternalStore(NativeSounds.subscribeProblems, () => NativeSounds.getProblems().size > 0)
  const { Page } = TABS.find(({ id }) => id === tab)!

  const moveTab = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!step) return
    const next = TABS[(TABS.findIndex(({ id }) => id === tab) + step + TABS.length) % TABS.length].id
    setTab(next)
    document.getElementById(`liber-tab-${next}`)?.focus()
  }

  return (
    <div className="feature-library">
      <header>
        <h2>Liber Azathoth</h2>
        <div className="liber-tabs" role="tablist" aria-label="Liber Azathoth" onKeyDown={moveTab}>
          {TABS.map(({ id, label }) => (
            <button
              key={id}
              id={`liber-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={tab === id}
              aria-controls="liber-tabpanel"
              tabIndex={tab === id ? 0 : -1}
              onClick={() => setTab(id)}
            >
              {id === 'native' && hasProblems && <PiWarningFill className="liber-warning" role="img" aria-label="Atenção:" />}
              {label}
            </button>
          ))}
        </div>
        <div className="liber-status" ref={setStatus} />
      </header>
      <div id="liber-tabpanel" className="liber-page" role="tabpanel" aria-labelledby={`liber-tab-${tab}`} tabIndex={-1}>
        <Page status={status} />
      </div>
    </div>
  )
}
