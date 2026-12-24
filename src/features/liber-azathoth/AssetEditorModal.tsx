import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { PiPlayFill, PiStopFill } from 'react-icons/pi'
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
import { isTrimmed } from '../../shared/trim'
import type { AssetSound } from '../../shared/asset-sound'
import type { Asset, AssetType } from '../../shared/types/investigation.types'
import type { AssetUpdate } from '../../shared/types/ipc'
import Modal from '../../shared/ui/modal/modal'
import CutTrack from './CutTrack'
import CoverEditor from './CoverEditor'
import HarmonyEditor from './HarmonyEditor'
import SoundShaping from './SoundShaping'
import TagEditor from './TagEditor'
import { useAnalysisStore } from './analysis.store'
import { addTags, changedSound, formatTime, moveHandle, parseBpm, parseTime, soundOf, toCut, toTrim } from './editor'
import type { Cut, CutSide } from './editor'
import { ASSET_TYPES, isEffect, typeLabel } from './sounds'

/** How much is played before the end, to check the loop seam or the ending. */
const TAIL_MS = 2000

type FileState = PreviewFile | 'unreadable'

const percentage = (progress: number) => `${Math.floor(progress * 100)}%`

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
  const [typed, setTyped] = useState<Partial<Record<CutSide, string>>>({})
  const [badTime, setBadTime] = useState(false)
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
  const playButton = useRef<HTMLButtonElement>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)
  const id = useId()

  const loops = !isEffect(type)
  const changesKind = isEffect(type) !== isEffect(asset.type)
  const read = file !== 'unreadable' && file.duration !== undefined ? { ...file, duration: file.duration } : null
  const isTooLong = changesKind && !loops && read !== null && read.duration > MAX_DECODED_SECONDS
  const duration = read ? Math.round(read.duration * 1000) : 0
  const cut = read ? (edited ?? toCut(asset, duration)) : null
  const isDrawing = read !== null && read.peaks !== null && read.progress < 1
  const trim = edited ? toTrim(edited, duration) : { start_ms: asset.start_ms, end_ms: asset.end_ms }
  const known = listTags(assets)
  const cutChanged = trim.start_ms !== asset.start_ms || trim.end_ms !== asset.end_ms
  const soundChange = changedSound(asset, sound)
  const soundChanged = Object.keys(soundChange).length > 0
  const isDirty =
    cutChanged || soundChanged || Object.keys(typed).length > 0 || type !== asset.type || tagText.trim() !== '' ||
    JSON.stringify(tags) !== JSON.stringify(asset.tags) || bpmText !== savedBpm || musicalKey !== asset.key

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

  const draftWith = (nextSound: AssetSound): Asset => ({ ...asset, ...trim, ...nextSound, type: isTooLong ? asset.type : type })

  const changeSound = (next: AssetSound) => {
    setSound(next)
    AssetPreview.update(draftWith(next))
  }

  const play = async (from?: number) => {
    const request = ++playRequest.current
    setPlayFailed(false)
    setPlaying(false)
    try {
      await AssetPreview.play(draftWith(sound), from === undefined ? undefined : from / 1000)
      if (request === playRequest.current) setPlaying(true)
    } catch (cause) {
      if (request !== playRequest.current) return
      console.error('[Library]', cause)
      setPlayFailed(true)
    }
  }

  const togglePlay = () => (playing ? stop() : void play())

  const changeCut = (next: Cut) => {
    setTyped({})
    setBadTime(false)
    if (cut && next.start === cut.start && next.end === cut.end) return
    stop()
    setEdited(next)
  }

  const commitTime = (side: CutSide) => {
    const text = typed[side]
    if (text === undefined || !cut) return
    const value = parseTime(text)
    if (value === null) setBadTime(true)
    else changeCut(moveHandle(cut, side, value, duration))
  }

  const setHere = (side: CutSide) => {
    const seconds = AssetPreview.position()
    if (seconds === null || !cut) return
    changeCut(moveHandle(cut, side, seconds * 1000, duration))
    stop()
    playButton.current?.focus() // this button is about to be disabled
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
    if (saving || isTooLong) return
    if (Object.keys(typed).length > 0) {
      setBadTime(true)
      return
    }
    // Text still in the field counts, unless the field is out of sight
    const added = loops ? { tags } : addTags(tags, tagText, known)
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

    const harmonyChanged = bpm !== asset.bpm || musicalKey !== asset.key
    const typeChanged = type !== asset.type
    const tagsChanged = JSON.stringify(added.tags) !== JSON.stringify(asset.tags)
    if (!cutChanged && !soundChanged && !tagsChanged && !harmonyChanged && !typeChanged) {
      onClose()
      return
    }
    const change: AssetUpdate = cutChanged ? { ...soundChange, ...trim } : { ...soundChange }
    if (tagsChanged) change.tags = added.tags
    if (bpm !== asset.bpm) change.bpm = bpm
    if (musicalKey !== asset.key) change.key = musicalKey
    if (typeChanged) change.type = type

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
    if (harmonyChanged) useAnalysisStore.getState().cancel(asset.id)
    try {
      await window.api.updateAsset(asset.id, change)
      updateAsset(asset.id, change)
      // Loops and one-shots have different controls and buses
      if (typeChanged) AssetPlayer.forget(asset.id)
      else if (cutChanged) AssetPlayer.applyTrim({ ...asset, ...sound, ...trim, tags: added.tags })
      else if (soundChanged) AssetPlayer.applySound({ ...asset, ...sound, tags: added.tags })
      onClose()
    } catch (cause) {
      console.error('[Library]', cause)
      setSaveError(t('editor.saveFailed'))
      setSaving(false)
    }
  }

  const close = () => {
    if (saving) return
    // The browser closes the dialog on a second Esc no matter what, so that one means yes
    if (isDirty && !isLeaving) setIsLeaving(true)
    else onClose()
  }

  const timeField = (side: CutSide, label: string, current: Cut) => (
    <div className="field">
      <label htmlFor={`${id}-${side}`}>{label}</label>
      <input
        id={`${id}-${side}`}
        type="text"
        value={typed[side] ?? formatTime(current[side])}
        autoComplete="off"
        aria-invalid={badTime && typed[side] !== undefined}
        aria-describedby={badTime ? `${id}-time-error` : undefined}
        onChange={(e) => {
          setTyped({ ...typed, [side]: e.target.value })
          setBadTime(false)
        }}
        onBlur={() => commitTime(side)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return
          e.preventDefault()
          commitTime(side)
        }}
      />
    </div>
  )

  return (
    <Modal title={t('editor.title', { title: asset.title })} onClose={close}>
      <form className="library-editor" onSubmit={(e) => void submit(e)} noValidate>
        <section className="library-cut" aria-label={t('editor.cut')}>
          {file !== 'unreadable' && !read && (
            <div className="hint library-loading">
              <p role="status">{t('editor.reading')}</p>
              {file.progress > 0 && <p aria-hidden="true">{percentage(file.progress)}</p>}
            </div>
          )}
          {file === 'unreadable' && (
            <p className="message is-error" role="alert">
              {t('editor.unreadable')}
            </p>
          )}
          {read && cut && (
            <>
              <CutTrack
                peaks={read.peaks ?? null}
                duration={duration}
                cut={cut}
                position={position}
                onChange={changeCut}
                onListenFrom={(ms) => void play(ms)}
              />
              <div className="library-times">
                {timeField('start', t('editor.start'), cut)}
                {timeField('end', t('editor.end'), cut)}
                <p className="hint">{t('editor.fileLength', { time: formatTime(duration) })}</p>
                {isDrawing && <p className="hint library-drawing">{t('editor.drawing', { percent: percentage(read.progress) })}</p>}
              </div>
              {badTime && (
                <p id={`${id}-time-error`} className="library-field-error" role="alert">
                  {t('editor.badTime')}
                </p>
              )}
              <div className="library-transport">
                <button ref={playButton} type="button" onClick={togglePlay}>
                  {playing ? <PiStopFill aria-hidden="true" /> : <PiPlayFill aria-hidden="true" />}
                  {playing ? t('editor.stop') : t('editor.listen')}
                </button>
                <button type="button" onClick={() => void play(Math.max(cut.start, cut.end - TAIL_MS))}>
                  {loops ? t('editor.listenSeam') : t('editor.listenEnd')}
                </button>
                <button type="button" disabled={!playing} onClick={() => setHere('start')}>{t('editor.startHere')}</button>
                <button type="button" disabled={!playing} onClick={() => setHere('end')}>{t('editor.endHere')}</button>
                <button
                  type="button"
                  disabled={!isTrimmed(trim)}
                  onClick={() => {
                    changeCut({ start: 0, end: duration })
                    playButton.current?.focus()
                  }}
                >
                  {t('editor.wholeAudio')}
                </button>
              </div>
              {playFailed && <p className="message is-error" role="alert">{t('editor.playFailed')}</p>}
            </>
          )}
          <p className="hint">{t('editor.originalHint')}</p>
        </section>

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

          {!loops && (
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
          )}
        </div>

        <CoverEditor asset={asset} />
        <SoundShaping
          sound={sound}
          isEffect={!loops}
          isPlaying={playing}
          onListen={read ? togglePlay : null}
          onChange={changeSound}
        />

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
              <button ref={cancelButton} type="button" data-ui-sound="small" onClick={close} disabled={saving}>{t('common.cancel')}</button>
              <button type="submit" data-ui-sound="small" className="is-primary" disabled={saving || isTooLong}>{t('editor.save')}</button>
            </div>
          )}
        </div>
      </form>
    </Modal>
  )
}
