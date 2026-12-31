import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { AssetPlayer } from '../../audio/AssetPlayer'
import { AssetPreview } from '../../audio/AssetPreview'
import type { PreviewFile } from '../../audio/AssetPreview'
import { MAX_DECODED_SECONDS } from '../../audio/AssetSource'
import { assertEffectLength, EffectTooLongError } from '../../audio/effect-limit'
import { useAudioStore } from '../../state/audio.store'
import { formatNumber, t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { assetUrl } from '../../shared/local-audio'
import { listTags } from '../../shared/tags'
import type { AssetSound } from '../../shared/asset-sound'
import type { Asset, AssetType } from '../../shared/types/investigation.types'
import Modal from '../../shared/ui/modal/modal'
import CoverEditor from './CoverEditor'
import CutSection from './CutSection'
import type { TimeField } from './CutSection'
import EditorIdentity from './EditorIdentity'
import GrimoireCard from './GrimoireCard'
import HarmonyEditor from './HarmonyEditor'
import SoundShaping from './SoundShaping'
import TagEditor from './TagEditor'
import VolumeLevel from './VolumeLevel'
import type { Measured } from './VolumeLevel'
import { useAnalysisStore } from './analysis.store'
import { buildUpdate, cardOf, clampIntro, keptIntro } from './card-draft'
import type { CardDraft } from './card-draft'
import { addTags, moveHandle, parseBpm, parseTime, soundOf, toCut, toTrim } from './editor'
import type { Cut, CutSide } from './editor'
import { ASSET_TYPES, isEffect, typeLabel } from '../../shared/sounds'
import { useAssetCollections } from './useAssetCollections'
import { useCoverEdit } from './useCoverEdit'
import './grimoire-card.css'

type FileState = PreviewFile | 'unreadable'

/** Brings what already sounds up to what was saved. */
function applyToPlayer(asset: Asset, change: ReturnType<typeof buildUpdate>): void {
  const next: Asset = { ...asset, ...change }
  // Loops and one-shots have different controls and buses
  if (next.type !== asset.type) return AssetPlayer.forget(asset.id)
  const restarts = ['start_ms', 'intro_end_ms', 'linked_voice_preset_id'] as const
  if (restarts.some((key) => key in change)) AssetPlayer.applyTrim(next)
  else if (Object.keys(soundOf(asset)).some((key) => key in change)) AssetPlayer.applySound(next)
  if (change.volume !== undefined) AssetPlayer.setVolume(asset.id, change.volume)
}

type AssetEditorModalProps = {
  asset: Asset
  onClose: () => void
}

export default function AssetEditorModal({ asset, onClose }: AssetEditorModalProps) {
  useLocale()
  const assets = useAudioStore((s) => s.assets)
  const updateAsset = useAudioStore((s) => s.updateAsset)
  const [file, setFile] = useState<FileState>({ progress: 0 })
  /** Null until the user changes the cut. */
  const [edited, setEdited] = useState<Cut | null>(null)
  /** What is being typed in the time fields; kept while it is not a valid time. */
  const [typed, setTyped] = useState<Partial<Record<TimeField, string>>>({})
  const [timeError, setTimeError] = useState<'time' | 'intro' | null>(null)
  const [card, setCard] = useState<CardDraft>(() => cardOf(asset))
  const [isTitleMissing, setIsTitleMissing] = useState(false)
  /** As chosen; it only counts while the cut has room for it. */
  const [intro, setIntro] = useState(asset.intro_end_ms)
  const [measured, setMeasured] = useState<Measured | null>(null)
  const [isCoverChanged, setIsCoverChanged] = useState(false)
  const [isCoverBusy, setIsCoverBusy] = useState(false)
  const collections = useAssetCollections(asset.id)
  const keepCover = useCoverEdit(asset.id)
  const [tags, setTags] = useState(asset.tags)
  const [tagText, setTagText] = useState('')
  const [tagError, setTagError] = useState<string | null>(null)
  const savedBpm = asset.bpm === null ? '' : formatNumber(asset.bpm)
  const [bpmText, setBpmText] = useState(savedBpm)
  const [badBpm, setBadBpm] = useState(false)
  const [musicalKey, setMusicalKey] = useState(asset.key)
  const [type, setType] = useState(asset.type)
  const [sound, setSound] = useState<AssetSound>(() => soundOf(asset))
  const [playing, setPlaying] = useState(false)
  const [position, setPosition] = useState<number | null>(null)
  const [playFailed, setPlayFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  /** Asking whether to throw the changes away. */
  const [isLeaving, setIsLeaving] = useState(false)
  /** Tells a late `play` that it was stopped or replaced. */
  const playRequest = useRef(0)
  const cancelButton = useRef<HTMLButtonElement>(null)
  const id = useId()

  const loops = !isEffect(type)
  const changesKind = isEffect(type) !== isEffect(asset.type)
  const read = file !== 'unreadable' && file.duration !== undefined ? { ...file, duration: file.duration } : null
  const isTooLong = changesKind && !loops && read !== null && read.duration > MAX_DECODED_SECONDS
  const duration = read ? Math.round(read.duration * 1000) : 0
  const cut = read ? (edited ?? toCut(asset, duration)) : null
  const trim = edited ? toTrim(edited, duration) : { start_ms: asset.start_ms, end_ms: asset.end_ms }
  const known = listTags(assets)
  const keptEnd = keptIntro(trim, intro)
  const levelled = measured && measured.start_ms === trim.start_ms && measured.end_ms === trim.end_ms ? measured : null
  const current = { card, trim, sound, type, tags, key: musicalKey, intro: keptEnd, levelled }
  const isDirty =
    Object.keys(buildUpdate(asset, { ...current, bpm: asset.bpm })).length > 0 || Object.keys(typed).length > 0 || tagText.trim() !== '' ||
    bpmText !== savedBpm || isCoverChanged || collections.isDirty

  useEffect(() => {
    let cancelled = false
    const requests = playRequest
    AssetPreview.open(asset, (next) => {
      if (!cancelled) setFile(next)
    }).catch((cause) => {
      if (cancelled) return
      console.error('[Library]', cause)
      setFile('unreadable')
    })
    return () => {
      cancelled = true
      requests.current++
      AssetPreview.close()
    }
  }, [asset])

  useEffect(() => {
    if (!playing) return
    let frame = 0
    const follow = () => {
      const seconds = AssetPreview.position()
      if (seconds === null) {
        setPlaying(false)
        setPosition(null)
        return
      }
      setPosition(seconds * 1000)
      frame = requestAnimationFrame(follow)
    }
    frame = requestAnimationFrame(follow)
    return () => cancelAnimationFrame(frame)
  }, [playing])

  const stop = () => {
    playRequest.current++
    AssetPreview.stop()
    setPlaying(false)
    setPosition(null)
  }

  /** The sound as it would be saved, to be heard and measured. */
  const draftWith = (change: Partial<Asset> = {}): Asset => ({
    ...asset, ...trim, ...sound, type: isTooLong ? asset.type : type, intro_end_ms: keptEnd,
    linked_voice_preset_id: card.linked_voice_preset_id, volume: levelled?.volume ?? asset.volume, ...change
  })

  const changeSound = (next: AssetSound) => {
    setSound(next)
    AssetPreview.update(draftWith(next))
  }

  const changeCard = (change: Partial<CardDraft>) => {
    setCard({ ...card, ...change })
    if (change.title !== undefined) setIsTitleMissing(false)
    if (change.linked_voice_preset_id !== undefined) AssetPreview.update(draftWith({ linked_voice_preset_id: change.linked_voice_preset_id }))
  }

  const play = async (from?: number) => {
    const request = ++playRequest.current
    setPlayFailed(false)
    setPlaying(false)
    try {
      await AssetPreview.play(draftWith(), from === undefined ? undefined : from / 1000)
      if (request === playRequest.current) setPlaying(true)
    } catch (cause) {
      if (request !== playRequest.current) return
      console.error('[Library]', cause)
      setPlayFailed(true)
    }
  }

  const togglePlay = () => (playing ? stop() : void play())

  const clearTyped = () => {
    setTyped({})
    setTimeError(null)
  }

  const changeCut = (next: Cut) => {
    clearTyped()
    if (cut && next.start === cut.start && next.end === cut.end) return
    stop()
    setEdited(next)
  }

  const changeIntro = (ms: number | null) => {
    clearTyped()
    setIntro(ms)
    AssetPreview.update(draftWith({ intro_end_ms: ms }))
  }

  const commitTime = (field: TimeField) => {
    const text = typed[field]
    if (text === undefined || !cut) return
    if (field === 'intro' && text.trim() === '') return changeIntro(null)
    const value = parseTime(text)
    if (value === null) setTimeError('time')
    else if (field !== 'intro') changeCut(moveHandle(cut, field, value, duration))
    // Not moved to fit: the Keeper typed a time, and another one would be a guess
    else if (value !== clampIntro(cut, value)) setTimeError('intro')
    else changeIntro(value)
  }

  const setHere = (side: CutSide) => {
    const seconds = AssetPreview.position()
    if (seconds === null || !cut) return
    changeCut(moveHandle(cut, side, seconds * 1000, duration))
    stop()
  }

  const addTag = (text: string) => {
    const result = addTags(tags, text, known)
    if ('error' in result) {
      setTagText(text)
      setTagError(result.error)
      return
    }
    setTags(result.tags)
    setTagText('')
    setTagError(null)
  }

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (saving || isCoverBusy || isTooLong) return
    if (Object.keys(typed).length > 0) {
      setTimeError(typed.intro === undefined ? 'time' : 'intro')
      return
    }
    if (card.title.trim() === '') {
      setIsTitleMissing(true)
      document.getElementById(`${id}-title`)?.focus()
      return
    }
    // Text still in the field counts
    const added = addTags(tags, tagText, known)
    if ('error' in added) {
      setTagError(added.error)
      return
    }

    const typedBpm = parseBpm(bpmText)
    const bpm = typedBpm === undefined && !loops ? asset.bpm : typedBpm
    if (bpm === undefined) {
      setBadBpm(true)
      return
    }

    const change = buildUpdate(asset, { ...current, tags: added.tags, bpm })
    const hasChange = Object.keys(change).length > 0
    if (!hasChange && !collections.isDirty) {
      await keepCover()
      onClose()
      return
    }

    stop()
    setSaveError(null)
    setSaving(true)
    if (changesKind && !loops && !read) {
      try {
        await assertEffectLength(assetUrl(asset.id))
      } catch (cause) {
        console.error('[Library]', cause)
        setSaveError(
          cause instanceof EffectTooLongError
            ? t('editor.effectTooLong')
            : t('editor.typeUnchecked')
        )
        setSaving(false)
        return
      }
    }
    // What the Keeper writes wins over an analysis that is still running
    if (change.bpm !== undefined || change.key !== undefined) useAnalysisStore.getState().cancel(asset.id)
    try {
      if (hasChange) {
        await window.api.updateAsset(asset.id, change)
        // The levels were the ones of the old cut, and the database forgets them too
        updateAsset(asset.id, 'start_ms' in change ? { measured_lufs: null, peak_db: null, ...change } : change)
        applyToPlayer(asset, change)
      }
      await collections.save()
      await keepCover()
      onClose()
    } catch (cause) {
      console.error('[Library]', cause)
      setSaveError(t('editor.saveFailed'))
      setSaving(false)
    }
  }

  const close = () => {
    if (saving || isCoverBusy) return
    // The browser closes the dialog on a second Esc no matter what, so that one means yes
    if (isDirty && !isLeaving) setIsLeaving(true)
    else onClose()
  }

  return (
    <Modal title={t('editor.title', { title: asset.title })} onClose={close}>
      <form className="library-editor" onSubmit={(e) => void submit(e)} noValidate>
        <EditorIdentity
          card={card}
          originalName={asset.original_filename}
          isTitleMissing={isTitleMissing}
          titleId={`${id}-title`}
          onChange={changeCard}
        />
        <CutSection
          read={read}
          isUnreadable={file === 'unreadable'}
          progress={file === 'unreadable' ? 0 : file.progress}
          duration={duration}
          cut={cut}
          intro={keptEnd}
          isIntroLost={intro !== null && keptEnd === null}
          loops={loops}
          playing={playing}
          playFailed={playFailed}
          position={position}
          typed={typed}
          error={timeError}
          onType={(field, text) => {
            setTyped({ ...typed, [field]: text })
            setTimeError(null)
          }}
          onCommit={commitTime}
          onCut={changeCut}
          onIntro={changeIntro}
          onPlay={(from) => void play(from)}
          onStop={stop}
          onHere={setHere}
          heard={() => {
            const seconds = AssetPreview.position()
            return seconds === null ? null : seconds * 1000
          }}
        />
        <div className="library-details">
          <div className="field">
            <label htmlFor={`${id}-type`}>{t('editor.type')}</label>
            <select
              id={`${id}-type`}
              value={type}
              aria-invalid={isTooLong}
              aria-describedby={changesKind ? `${id}-type-note` : undefined}
              onChange={(e) => {
                stop()
                setType(e.target.value as AssetType)
              }}
            >
              {ASSET_TYPES.map((value) => <option key={value} value={value}>{typeLabel(value)}</option>)}
            </select>
          </div>
          {loops && (
            <HarmonyEditor
              bpm={bpmText}
              musicalKey={musicalKey}
              isBpmInvalid={badBpm}
              onBpm={(text) => {
                setBpmText(text)
                setBadBpm(false)
              }}
              onKey={setMusicalKey}
            />
          )}

          <div className={`editor-tags${loops ? ' is-wide' : ''}`}>
            <TagEditor
              tags={tags}
              known={known}
              text={tagText}
              error={tagError}
              onText={(text) => {
                setTagText(text)
                setTagError(null)
              }}
              onAdd={addTag}
              onRemove={(tag) => {
                setTags(tags.filter((other) => other !== tag))
                setTagError(null)
              }}
            />
          </div>
        </div>

        <CoverEditor asset={asset} title={card.title} onChanged={() => setIsCoverChanged(true)} onBusy={setIsCoverBusy} />
        <SoundShaping
          sound={sound}
          isEffect={!loops}
          isPlaying={playing}
          onListen={read ? togglePlay : null}
          onChange={changeSound}
        />
        {read && <VolumeLevel draft={draftWith()} savedVolume={asset.volume} measured={measured} onMeasured={(next) => {
          setMeasured(next)
          AssetPreview.update(draftWith({ volume: next.volume }))
        }} />}
        <GrimoireCard assetId={asset.id} type={type} card={card} credit={asset.credit} collections={collections} onChange={changeCard} />

        <div className="library-footer">
          {changesKind && !isLeaving && (
            <p id={`${id}-type-note`} className={isTooLong ? 'library-field-error' : 'hint'} role={isTooLong ? 'alert' : 'status'}>
              {isTooLong
                ? t('editor.effectTooLongChoose')
                : t('editor.typeInScenes')}
            </p>
          )}
          {saveError && <p className="message is-error" role="alert">{saveError}</p>}
          {isLeaving ? (
            // The key keeps React from turning the clicked button into the submit one, which would save
            <div key="leaving" className="actions" role="alert">
              <p>{t('editor.discardQuestion')}</p>
              <button
                type="button"
                data-ui-sound="small"
                autoFocus
                onClick={() => {
                  setIsLeaving(false)
                  requestAnimationFrame(() => cancelButton.current?.focus())
                }}
              >
                {t('editor.keepEditing')}
              </button>
              <button type="button" data-ui-sound="small" className="is-danger" onClick={onClose}>{t('editor.discard')}</button>
            </div>
          ) : (
            <div key="editing" className="actions">
              <button ref={cancelButton} type="button" data-ui-sound="small" onClick={close} disabled={saving || isCoverBusy}>{t('common.cancel')}</button>
              <button type="submit" data-ui-sound="small" className="is-primary" disabled={saving || isCoverBusy || isTooLong}>{t('editor.save')}</button>
            </div>
          )}
        </div>
      </form>
    </Modal>
  )
}
