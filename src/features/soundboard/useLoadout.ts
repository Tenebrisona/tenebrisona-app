import { useMemo } from 'react'
import { useAudioStore } from '../../state/audio.store'
import { useCollectionsStore } from '../../state/collections.store'
import { useLoadoutStore } from '../../state/loadout.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import { useScenesStore } from '../../state/scenes.store'
import { resolveSessionLoadout } from '../../state/session-loadout'
import type { SessionLoadout } from '../../state/session-loadout'
import { useInvestigationStore } from '../investigations/investigation.store'

/** The same as `useLoadout`, for who is not a component. */
export function readLoadout(): SessionLoadout {
  const { activeInvestigation } = useInvestigationStore.getState()
  const collection = useCollectionsStore.getState().collections.find(({ id }) => id === activeInvestigation?.default_collection_id)
  return resolveSessionLoadout({
    assets: useAudioStore.getState().assets,
    playlists: usePlaylistsStore.getState().playlists,
    scenes: useScenesStore.getState().scenes,
    scope: activeInvestigation?.soundboard_scope ?? 'all',
    chosenIds: useLoadoutStore.getState().assetIds,
    collectionIds: collection ? new Set(collection.asset_ids) : null
  })
}

/** What the Keeper put on the table of the open investigation. */
export function useLoadout(): SessionLoadout {
  const assets = useAudioStore((s) => s.assets)
  const playlists = usePlaylistsStore((s) => s.playlists)
  const scenes = useScenesStore((s) => s.scenes)
  const chosenIds = useLoadoutStore((s) => s.assetIds)
  const scope = useInvestigationStore((s) => s.activeInvestigation?.soundboard_scope ?? 'all')
  const collectionId = useInvestigationStore((s) => s.activeInvestigation?.default_collection_id ?? null)
  const collection = useCollectionsStore((s) => s.collections.find(({ id }) => id === collectionId))
  return useMemo(() => resolveSessionLoadout({
    assets, playlists, scenes, scope, chosenIds, collectionIds: collection ? new Set(collection.asset_ids) : null
  }), [assets, playlists, scenes, scope, chosenIds, collection])
}
