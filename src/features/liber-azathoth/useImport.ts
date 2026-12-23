import { useState } from 'react'
import { assertEffectLength, EffectTooLongError } from '../../audio/effect-limit'
import type { Asset, AssetType } from '../../shared/types/investigation.types'
import { useAudioStore } from '../../state/audio.store'
import { useAnalysisStore } from './analysis.store'
import { isEffect } from './sounds'

export interface ImportReport {
  added: Asset[]
  /** Files that were already in the library. */
  repeated: Asset[]
  /** File names. */
  tooLong: string[]
  failed: string[]
}

const NOTHING: ImportReport = { added: [], repeated: [], tooLong: [], failed: [] }

async function assertFileFits(file: File): Promise<void> {
  const url = URL.createObjectURL(file)
  try {
    await assertEffectLength(url)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Imports files one at a time and tells what happened to each of them. */
export function useImport() {
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null)
  const [report, setReport] = useState(NOTHING)

  const importFiles = async (files: File[], type: AssetType) => {
    if (progress || files.length === 0) return
    setReport(NOTHING)
    const next: ImportReport = { added: [], repeated: [], tooLong: [], failed: [] }
    for (const [index, file] of files.entries()) {
      setProgress({ current: index + 1, total: files.length })
      try {
        if (isEffect(type)) await assertFileFits(file)
        const { asset, isNew } = await window.api.importAsset({
          title: file.name.replace(/\.[^.]+$/, ''),
          type,
          file_path: window.api.getPathForFile(file)
        })
        if (isNew) {
          next.added.push(asset)
          useAudioStore.getState().addAsset(asset)
          if (!isEffect(asset.type)) useAnalysisStore.getState().enqueue(asset.id)
        } else next.repeated.push(asset)
      } catch (cause) {
        if (cause instanceof EffectTooLongError) next.tooLong.push(file.name)
        else {
          console.error('[Library]', cause)
          next.failed.push(file.name)
        }
      }
    }
    setProgress(null)
    setReport(next)
  }

  const dismiss = (part: keyof ImportReport) => setReport((current) => ({ ...current, [part]: [] }))

  return { progress, report, importFiles, dismiss }
}
