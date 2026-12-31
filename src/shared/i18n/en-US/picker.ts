import type { MessagesLike } from '../types.js'
import type { picker as base } from '../pt-BR/picker.js'

export const picker = {
  secretHint: 'No preview here: the whole table would hear it.',
  search: 'Search by name, tag, note, BPM…',
  favorites: 'Favorites only',
  isFavorite: 'favorite',
  type: 'Type',
  allTypes: 'All types',
  collection: 'Collection',
  allCollections: 'All collections',
  era: 'Era',
  allEras: 'All eras',
  shown: '{shown} of {count} sounds: search for the others',
  listen: 'Listen to {title}',
  stop: 'Stop {title}',
  done: 'Done',
  fieldLabel: '{label}: {value}'
} satisfies MessagesLike<typeof base>
