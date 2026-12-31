import { useEffect, useId, useRef, useState } from 'react'
import { useAudioStore } from '../../state/audio.store'
import { coverQuery } from '../../shared/cover-query'
import { t, tn } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { Asset, CoverCredit } from '../../shared/types/investigation.types'
import { COVER_QUERY_MAX_LENGTH, COVER_STYLES, MAX_COVER_PAGE } from '../../shared/types/ipc'
import type { AssetCover, CoverCandidate, CoverSearchResult, CoverStyle, CoverUploadResult } from '../../shared/types/ipc'
import SoundCover from './SoundCover'
import { COVER_IMAGE_TYPES, COVER_MOOD_WORDS, addCandidates, coverSearchText, imageProblem } from './cover-search'

const describe = ({ title, author }: CoverCredit) =>
  t('editor.coverBy', { title: title || t('editor.coverUntitled'), author: author || t('editor.coverUnknownAuthor') })

/** The museums say it in English. The names of the other licenses are the same in every language. */
const licenseOf = ({ license }: CoverCredit) => (license === 'Public domain' ? t('editor.coverV2.publicDomain') : license)

const STYLE_LABELS = { all: 'editor.coverV2.all', photo: 'editor.coverV2.photo', art: 'editor.coverV2.art' } as const

type Search =
  | { status: 'idle' }
  | { status: 'searching' }
  | { status: 'nothing' | 'unavailable'; query: string }
  | {
    status: 'found'
    query: string
    style: CoverStyle
    candidates: CoverCandidate[]
    page: number
    /** `end` when a page brought nothing new. */
    more: 'ready' | 'loading' | 'failed' | 'end'
  }
type Notice = { text: string; isError?: boolean }

type CoverEditorProps = {
  asset: Asset
  /** As it is in the editor, maybe not saved yet. */
  title: string
  /** The Keeper changed the image; it is only kept when the editor is saved. */
  onChanged: () => void
  /** While an image is on its way the editor cannot be left, or it would arrive after. */
  onBusy: (isBusy: boolean) => void
}

/** The image of a sound. Each change shows at once, and leaving the editor without saving takes it back. */
export default function CoverEditor({ asset: opened, title, onChanged, onBusy }: CoverEditorProps) {
  useLocale()
  // A cover may be found while the editor is open
  const asset = useAudioStore((s) => s.assets.find(({ id }) => id === opened.id)) ?? opened
  const updateAsset = useAudioStore((s) => s.updateAsset)
  const [isOpen, setIsOpen] = useState(false)
  /** Null until the Keeper writes in the field: until then it follows the title. */
  const [typedQuery, setTypedQuery] = useState<string | null>(null)
  const query = typedQuery ?? coverQuery(title)
  const [style, setStyle] = useState<CoverStyle>('all')
  const [hasMood, setHasMood] = useState(false)
  const [search, setSearch] = useState<Search>({ status: 'idle' })
  const [isBusy, setIsBusy] = useState(false)
  const [isDropping, setIsDropping] = useState(false)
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
  const status = search.status
  useEffect(() => {
    panel.current?.scrollIntoView({ block: 'nearest' })
  }, [isOpen, status])

  const ask = (text: string, options: { style: CoverStyle; page: number }) =>
    window.api.searchCovers(text, options).catch((cause): CoverSearchResult => {
      console.error('[Library]', cause)
      return { status: 'unavailable' }
    })

  const run = async (nextStyle = style, mood = hasMood) => {
    const text = coverSearchText(query, mood)
    if (!text) return field.current?.focus()
    const request = ++turn.current
    setNotice(null)
    setSearch({ status: 'searching' })
    const result = await ask(text, { style: nextStyle, page: 1 })
    if (request !== turn.current) return
    setSearch(result.status === 'found'
      ? { status: 'found', query: text, style: nextStyle, candidates: result.candidates, page: 1, more: 'ready' }
      : { status: result.status, query: text })
  }

  const loadMore = async () => {
    if (search.status !== 'found' || search.more === 'loading') return
    const request = ++turn.current
    const page = search.page + 1
    setSearch({ ...search, more: 'loading' })
    const result = await ask(search.query, { style: search.style, page })
    if (request !== turn.current) return
    if (result.status === 'unavailable') return setSearch({ ...search, more: 'failed' })
    const candidates = addCandidates(search.candidates, result.status === 'found' ? result.candidates : [])
    const isEnd = candidates.length === search.candidates.length
    setSearch({ ...search, candidates, page, more: isEnd ? 'end' : 'ready' })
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
    onBusy(true)
    setNotice(null)
    try {
      const cover = await change()
      if (!cover) return
      updateAsset(asset.id, cover)
      onChanged()
      setNotice({ text: done })
      if (isOpen) close()
      else keepFocus()
    } catch (cause) {
      console.error('[Library]', cause)
      setNotice({ text: t('editor.coverFailed'), isError: true })
    } finally {
      setIsBusy(false)
      onBusy(false)
    }
  }

  const taken = (result: CoverUploadResult): AssetCover | null => {
    if (result.status === 'refused') setNotice({ text: result.message, isError: true })
    return result.status === 'saved' ? result.cover : null
  }

  const choose = ({ id: candidateId }: CoverCandidate) => save(() => window.api.chooseCover(asset.id, candidateId), t('editor.coverV2.changed'))
  const upload = () => save(async () => taken(await window.api.uploadCover(asset.id)), t('editor.coverV2.changed'))

  /** An image that was dropped or pasted. */
  const take = (file: File) => {
    const problem = imageProblem(file)
    if (problem) return setNotice({ text: t(problem === 'type' ? 'editor.coverV2.badType' : 'editor.coverV2.tooBig'), isError: true })
    void save(async () => taken(await window.api.setCoverFromBytes(asset.id, new Uint8Array(await file.arrayBuffer()))), t('editor.coverV2.changed'))
  }

  const { cover_source: source, cover_credit: credit } = asset
  const origin = { embedded: 'editor.coverEmbedded', folder: 'editor.coverFolder', upload: 'editor.coverUpload' } as const

  return (
    <section
      className={`cover-editor${isDropping ? ' is-dropping' : ''}`}
      aria-labelledby={`${id}-title`}
      // Takes the focus on a click, so that Ctrl+V has somewhere to land
      tabIndex={-1}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
        setIsDropping(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsDropping(false)
      }}
      onDrop={(e) => {
        setIsDropping(false)
        const file = e.dataTransfer.files[0]
        if (!file) return
        e.preventDefault()
        take(file)
      }}
      onPaste={(e) => {
        // Text fields keep their own paste
        if ((e.target as HTMLElement).matches('input, textarea')) return
        const file = [...e.clipboardData.files].find(({ type }) => COVER_IMAGE_TYPES.includes(type)) ?? e.clipboardData.files[0]
        if (!file) return
        e.preventDefault()
        take(file)
      }}
    >
      <SoundCover asset={asset} />
      <div className="cover-facts">
        <h4 id={`${id}-title`}>{t('editor.cover')}</h4>
        {source === 'web' && credit ? (
          <p className="cover-credit">
            {describe(credit)}. {credit.license && `${t('editor.coverLicense', { license: licenseOf(credit) })}. `}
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
        <p className="hint">{t('editor.coverV2.hint')}</p>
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
                onChange={(e) => setTypedQuery(e.target.value)}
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
          <div className="cover-filters">
            <div className="segments" role="group" aria-label={t('editor.coverV2.styles')}>
              {COVER_STYLES.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={value === style}
                  onClick={() => {
                    if (value === style) return
                    setStyle(value)
                    if (status !== 'idle') void run(value)
                  }}
                >
                  {t(STYLE_LABELS[value])}
                </button>
              ))}
            </div>
            <label className="cover-mood">
              <input
                type="checkbox"
                checked={hasMood}
                onChange={(e) => {
                  setHasMood(e.target.checked)
                  if (status !== 'idle') void run(style, e.target.checked)
                }}
              />
              {t('editor.coverV2.mood')}
            </label>
          </div>
          <p id={`${id}-hint`} className="hint">
            {t('editor.coverQueryHint')}
            {hasMood && ` ${t('editor.coverV2.moodHint', { words: COVER_MOOD_WORDS })}`}
          </p>
          <p className="cover-status" role="status">
            {search.status === 'searching' && t('editor.coverSearching')}
            {search.status === 'nothing' && t('editor.coverNothing', { query: search.query })}
            {search.status === 'unavailable' && t('editor.coverUnavailable')}
            {search.status === 'found' && tn('editor.coverFound', search.candidates.length)}
          </p>
          {search.status === 'found' && (
            <ul className="cover-results" aria-label={t('editor.coverResults')}>
              {search.candidates.map((candidate) => {
                const name = [describe(candidate.credit), licenseOf(candidate.credit)].filter(Boolean).join('. ')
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
          {search.status === 'found' && search.more !== 'end' && search.page < MAX_COVER_PAGE && (
            <button type="button" className="cover-more" aria-disabled={search.more === 'loading'} onClick={() => void loadMore()}>
              {t(search.more === 'loading' ? 'editor.coverV2.searchingMore' : 'editor.coverV2.more')}
            </button>
          )}
          {search.status === 'found' && search.more === 'failed' && <p className="message is-error" role="alert">{t('editor.coverUnavailable')}</p>}
        </div>
      )}
    </section>
  )
}
