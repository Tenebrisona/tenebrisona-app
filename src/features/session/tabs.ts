/** The tabs of Preparo, in order. */
export const TABS = ['investigators', 'sounds', 'playlists', 'scenes', 'tension', 'voice', 'dossier', 'timeline'] as const
export type TabId = (typeof TABS)[number]
