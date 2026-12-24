import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { PiCopyFill, PiPlusBold, PiTrashFill } from 'react-icons/pi'
import { useVoiceLibrary } from '../../audio/useVoiceLibrary'
import { VoiceModulator } from '../../audio/VoiceModulator'
import { copyVoice, customVoiceId, isCopyExact, newVoice, VOICE_PRESETS } from '../../audio/voice-presets'
import type { Voice } from '../../audio/voice-presets'
import type { CustomVoiceData } from '../../shared/voice-presets'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { useVoicesStore } from '../../state/voices.store'
import DeleteVoiceModal from './DeleteVoiceModal'
import VoiceEditor from './VoiceEditor'
import VoiceTest from './VoiceTest'
import './voice-studio.css'

const NATIVE: readonly Voice[] = VOICE_PRESETS

/**
 * VoiceStudio — creates and edits the voices of the Keeper, heard while they
 * change. Leaving it closes the microphone and forgets the recording, and the
 * voice chosen for the session is still the same.
 */
export default function VoiceStudio() {
  useLocale()
  const own = useVoiceLibrary()
  const { status, voices, broken, hasSaveError, load, add, change, flush, remove } = useVoicesStore()
  const [selectedId, setSelectedId] = useState(NATIVE[0].id)
  const [deleting, setDeleting] = useState<{ id: number; name: string } | null>(null)
  const [failed, setFailed] = useState(false)
  const [isAdding, setIsAdding] = useState(false)
  const editorRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const selected = [...NATIVE, ...own].find(({ id }) => id === selectedId) ?? NATIVE[0]
  const saved = voices.find(({ id }) => customVoiceId(id) === selected.id)

  useEffect(() => VoiceModulator.audit(selected), [selected])
  useEffect(() => () => {
    VoiceModulator.stop()
    VoiceModulator.discardTake()
    VoiceModulator.audit(null)
    void useVoicesStore.getState().flush()
  }, [])

  const create = async (make: (taken: string[]) => CustomVoiceData) => {
    setIsAdding(true)
    setFailed(false)
    try {
      const voice = await add(make([...NATIVE, ...voices].map(({ name }) => name)))
      // On the page before the next line, which looks for it there
      flushSync(() => setSelectedId(customVoiceId(voice.id)))
      // The name is what comes next, and the new voice may be out of view in the list
      listRef.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' })
      const name = editorRef.current?.querySelector<HTMLInputElement>('input[type="text"]')
      name?.focus()
      name?.select()
    } catch (cause) {
      console.error('[VoiceStudio]', cause)
      setFailed(true)
    } finally {
      setIsAdding(false)
    }
  }

  const choice = ({ id, name }: Voice) => (
    <button key={id} type="button" aria-pressed={selected.id === id} onClick={() => setSelectedId(id)}>{name}</button>
  )

  return (
    <div className="feature-voice-studio">
      <div className="studio-voices" ref={listRef}>
        <button type="button" className="is-primary" disabled={isAdding || status !== 'ready'} onClick={() => void create(newVoice)}>
          <PiPlusBold aria-hidden="true" />
          {t('voiceStudio.newVoice')}
        </button>
        <div className="studio-list" role="group" aria-labelledby="studio-own">
          <h3 id="studio-own">{t('voiceStudio.yours')}</h3>
          {own.map(choice)}
          {status === 'ready' && own.length === 0 && <p className="hint">{t('voiceStudio.noneYet')}</p>}
          {broken.map(({ id, name }) => (
            <div key={id} className="studio-broken">
              <span>{t('voiceStudio.brokenSettings', { name })}</span>
              <button type="button" className="is-icon is-quiet is-danger" aria-label={t('voiceStudio.deleteOf', { name })} onClick={() => setDeleting({ id, name })}>
                <PiTrashFill aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
        <div className="studio-list" role="group" aria-labelledby="studio-native">
          <h3 id="studio-native">{t('voiceStudio.natives')}</h3>
          {NATIVE.map(choice)}
        </div>
      </div>

      <div className="studio-voice" ref={editorRef}>
        <div className="studio-heading">
          <h3>{selected.name}</h3>
          <button type="button" disabled={isAdding || status !== 'ready'} onClick={() => void create((taken) => copyVoice(selected, taken))}>
            <PiCopyFill aria-hidden="true" />
            {t('voiceStudio.duplicate')}
          </button>
          {saved && (
            <button type="button" className="is-quiet is-danger" onClick={() => setDeleting({ id: saved.id, name: saved.name })}>
              <PiTrashFill aria-hidden="true" />
              {t('voiceStudio.delete')}
            </button>
          )}
        </div>
        <VoiceTest />
        <div className="studio-scroll">
          {status === 'error' && (
            <div className="message is-error studio-notice" role="alert">
              <p>{t('voiceStudio.loadFailed')}</p>
              <button type="button" onClick={() => void load()}>{t('common.retry')}</button>
            </div>
          )}
          {failed && <p className="message is-error" role="alert">{t('voiceStudio.createFailed')}</p>}
          {hasSaveError && (
            <div className="message is-error studio-notice" role="alert">
              <p>{t('voiceStudio.unsaved')}</p>
              <button type="button" onClick={() => void flush()}>{t('voiceStudio.saveAgain')}</button>
            </div>
          )}
          {saved
            ? <VoiceEditor key={saved.id} voice={saved} onChange={(next) => change(saved.id, next)} />
            : <p className="hint">{t(isCopyExact(selected) ? 'voiceStudio.nativeFixed' : 'voiceStudio.nativeNear')}</p>}
        </div>
      </div>

      {deleting && (
        <DeleteVoiceModal
          name={deleting.name}
          onConfirm={async () => {
            await remove(deleting.id)
            // The button that opened the dialog is gone
            requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus())
          }}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  )
}
