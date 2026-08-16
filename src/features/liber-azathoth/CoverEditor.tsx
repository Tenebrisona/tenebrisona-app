import { useEffect, useId, useRef, useState } from 'react'
import { useAudioStore } from '../../state/audio.store'
import { coverQuery } from '../../shared/cover-query'
import { t, tn } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { Asset, CoverCredit } from '../../shared/types/investigation.types'
import { COVER_QUERY_MAX_LENGTH } from '../../shared/types/ipc'
import type { AssetCover, CoverCandidate, CoverSearchResult } from '../../shared/types/ipc'
import SoundCover from './SoundCover'

const describe = ({ title, author }: CoverCredit) =>
  t('editor.coverBy', { title: title || t('editor.coverUntitled'), author: author || t('editor.coverUnknownAuthor') })

type Search = { status: 'idle' } | { status: 'searching' } | (CoverSearchResult & { query: string })
type Notice = { text: string; isError?: boolean }

/** The image of a sound. Each change is saved at once, apart from the rest of the editor. */
export default function CoverEditor({ asset: opened }: { asset: Asset }) {
  useLocale()
  // A cover may be found while the editor is open
  const asset = useAudioStore((s) => s.assets.find(({ id }) => id === opened.id)) ?? opened
  const updateAsset = useAudioStore((s) => s.updateAsset)
  const [isOpen, setIsOpen] = useState(false)
  const [query, setQuery] = useState(() => coverQuery(opened.title))
  const [search, setSearch] = useState<Search>({ status: 'idle' })
  const [isBusy, setIsBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  /** Tells a late answer that there is a newer search. */
  const turn = useRef(0)
  const panel = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const openButton = useRef<HTMLButtonElement>(null)
  const id = useId()

  useEffect(() => {
    if (isOpen) field.current?.focus()
  }, [isOpen])

  // The answer comes under the field, where the buttons of the editor would cover it
  useEffect(() => {
    panel.current?.scrollIntoView({ block: 'nearest' })
  }, [isOpen, search])

  const run = async () => {
    const text = query.trim()
    if (!text) return field.current?.focus()
    const request = ++turn.current
    setNotice(null)
    setSearch({ status: 'searching' })
    const result = await window.api.searchCovers(text).catch((cause): CoverSearchResult => {
      console.error('[Library]', cause)
      return { status: 'unavailable' }
    })
    if (request === turn.current) setSearch({ ...result, query: text })
  }

  /** The focused button may have just left the page. */
  const keepFocus = () => requestAnimationFrame(() => {
    if (!document.activeElement || document.activeElement === document.body || document.activeElement.tagName === 'DIALOG') openButton.current?.focus()
  })

  const close = () => {
    turn.current++
    setIsOpen(false)
    setSearch({ status: 'idle' })
    keepFocus()
  }

  /** `change` returns null when there is nothing to save. */
  const save = async (change: () => Promise<AssetCover | null>, done: string) => {
    if (isBusy) return
    setIsBusy(true)
    setNotice(null)
    try {
      const cover = await change()
      if (!cover) return
      updateAsset(asset.id, cover)
      setNotice({ text: done })
      close()
    } catch (cause) {
      console.error('[Library]', cause)
      setNotice({ text: t('editor.coverFailed'), isError: true })
    } finally {
      setIsBusy(false)
    }
  }

  const choose = ({ id: candidateId }: CoverCandidate) => save(() => window.api.chooseCover(asset.id, candidateId), t('editor.coverSaved'))
  const upload = () => save(async () => {
    const result = await window.api.uploadCover(asset.id)
    if (result.status === 'refused') setNotice({ text: result.message, isError: true })
    return result.status === 'saved' ? result.cover : null
  }, t('editor.coverSaved'))

  const { cover_source: source, cover_credit: credit } = asset
  const origin = { embedded: 'editor.coverEmbedded', folder: 'editor.coverFolder', upload: 'editor.coverUpload' } as const

  return (
    <section className="cover-editor" aria-labelledby={`${id}-title`}>
      <SoundCover asset={asset} />
      <div className="cover-facts">
        <h4 id={`${id}-title`}>{t('editor.cover')}</h4>
        {source === 'web' && credit ? (
          <p className="cover-credit">
            {describe(credit)}. {credit.license && `${t('editor.coverLicense', { license: credit.license })}. `}
            <span className="hint">{credit.source_url}</span>
          </p>
        ) : (
          <p>{source === 'embedded' || source === 'folder' || source === 'upload' ? t(origin[source]) : t('editor.coverEmpty')}</p>
        )}
        <div className="cover-actions">
          <button ref={openButton} type="button" aria-expanded={isOpen} aria-disabled={isBusy} onClick={() => (isOpen ? close() : setIsOpen(true))}>
            {t('editor.coverSearch')}
          </button>
          <button type="button" aria-disabled={isBusy} onClick={() => void upload()}>{t('editor.coverUploadButton')}</button>
          {asset.cover_file !== null && (
            <button type="button" className="is-quiet is-danger" aria-disabled={isBusy} onClick={() => void save(() => window.api.removeCover(asset.id), t('editor.coverRemoved'))}>
              {t('editor.coverRemove')}
            </button>
          )}
        </div>
        <p className="hint">{t('editor.coverHint')}</p>
      </div>
      {notice && <p className={`message cover-wide ${notice.isError ? 'is-error' : 'is-success'}`} role={notice.isError ? 'alert' : 'status'}>{notice.text}</p>}

      {isOpen && (
        <div ref={panel} className="cover-search cover-wide">
          <div className="field">
            <label htmlFor={`${id}-query`}>{t('editor.coverQuery')}</label>
            <div className="cover-query">
              <input
                ref={field}
                id={`${id}-query`}
                type="text"
                value={query}
                maxLength={COVER_QUERY_MAX_LENGTH}
                autoComplete="off"
                aria-describedby={`${id}-hint`}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return
                  // Enter would save the editor
                  e.preventDefault()
                  void run()
                }}
              />
              <button type="button" onClick={() => void run()}>{t('editor.coverGo')}</button>
            </div>
          </div>
          <p id={`${id}-hint`} className="hint">{t('editor.coverQueryHint')}</p>
          <p className="cover-status" role="status">
            {search.status === 'searching' && t('editor.coverSearching')}
            {search.status === 'nothing' && t('editor.coverNothing', { query: search.query })}
            {search.status === 'unavailable' && t('editor.coverUnavailable')}
            {search.status === 'found' && tn('editor.coverFound', search.candidates.length)}
          </p>
          {search.status === 'found' && (
            <ul className="cover-results" aria-label={t('editor.coverResults')}>
              {search.candidates.map((candidate) => {
                const name = [describe(candidate.credit), candidate.credit.license].filter(Boolean).join('. ')
                return (
                  <li key={candidate.id}>
                    <button type="button" aria-label={name} title={name} aria-disabled={isBusy} onClick={() => void choose(candidate)}>
                      <img src={candidate.thumbnail} alt="" decoding="async" draggable={false} />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
