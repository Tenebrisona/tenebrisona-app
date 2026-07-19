import { useState, useSyncExternalStore } from 'react'
import type { ComponentType, KeyboardEvent } from 'react'
import { PiWarningFill } from 'react-icons/pi'
import { NativeSounds } from '../../audio/NativeSounds'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import NativeSoundsPage from '../native-sounds'
import VoiceStudio from '../voice-studio'
import LibraryPage from './LibraryPage'
import './tabs.css'

type TabId = 'library' | 'native' | 'voices'

const TABS: { id: TabId; label: 'library.tabs' | 'library.tabNative' | 'library.tabVoices'; Page: ComponentType<{ status: HTMLElement | null }> }[] = [
  { id: 'library', label: 'library.tabs', Page: LibraryPage },
  { id: 'native', label: 'library.tabNative', Page: NativeSoundsPage },
  { id: 'voices', label: 'library.tabVoices', Page: VoiceStudio }
]

/** Liber Azathoth — every sound of the app: the ones that the Keeper brings, the ones that it makes, and the voices. */
export default function LiberAzathoth() {
  useLocale()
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
              {id === 'native' && hasProblems && <PiWarningFill className="liber-warning" role="img" aria-label={t('library.tabWarning')} />}
              {t(label)}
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
