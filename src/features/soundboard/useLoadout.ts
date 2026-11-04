import { useMemo } from 'react'
import { useAudioStore } from '../../state/audio.store'
import { useCollectionsStore } from '../../state/collections.store'
import { useLoadoutStore } from '../../state/loadout.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import { useScenesStore } from '../../state/scenes.store'
import { resolveSessionLoadout } from '../../state/session-loadout'
import type { SessionLoadout } from '../../state/session-loadout'
import { useInvestigationStore } from '../investigations/investigation.store'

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
