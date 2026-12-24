import { useEffect, useState } from 'react'
import type { Collection } from '../../shared/asset-metadata'
import { useCollectionsStore } from '../../state/collections.store'

export interface AssetCollections {
  status: 'loading' | 'ready' | 'error'
  collections: Collection[]
  /** The ones that have the sound, in the draft. */
  chosen: ReadonlySet<number>
  isDirty: boolean
  toggle: (id: number) => void
  save: () => Promise<void>
}

/** The collections of one sound, which are saved with the editor. */
export function useAssetCollections(assetId: number): AssetCollections {
  const [status, setStatus] = useState<AssetCollections['status']>('loading')
  const collections = useCollectionsStore((s) => s.collections)
  const load = useCollectionsStore((s) => s.load)
  /** Only what the Keeper touched, so that the rest stays as it is. */
  const [changes, setChanges] = useState<ReadonlyMap<number, boolean>>(new Map())

  useEffect(() => {
    let cancelled = false
    load().then(
      () => !cancelled && setStatus('ready'),
      (cause) => {
        console.error('[Library]', cause)
        if (!cancelled) setStatus('error')
      }
    )
    return () => {
      cancelled = true
    }
  }, [load])

  const has = ({ asset_ids }: Collection) => asset_ids.includes(assetId)
  const chosen = new Set(collections.filter((one) => changes.get(one.id) ?? has(one)).map(({ id }) => id))

  return {
    status,
    collections,
    chosen,
    isDirty: collections.some((one) => chosen.has(one.id) !== has(one)),
    toggle: (id) => setChanges(new Map(changes).set(id, !chosen.has(id))),
    save: async () => {
      const changed = collections.filter((one) => chosen.has(one.id) !== has(one))
      if (changed.length === 0) return
      // The list is replaced whole, so it starts from what the database has now
      await load()
      for (const now of useCollectionsStore.getState().collections) {
        if (!changed.some(({ id }) => id === now.id)) continue
        const others = now.asset_ids.filter((id) => id !== assetId)
        await window.api.setCollectionAssets(now.id, chosen.has(now.id) ? [...others, assetId] : others)
      }
      await load()
    }
  }
}
