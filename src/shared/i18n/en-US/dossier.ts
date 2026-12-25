import type { MessagesLike } from '../types.js'
import type { dossier as base } from '../pt-BR/dossier.js'

export const dossier = {
  notes: 'Investigation notes',
  placeholder: 'Clues, names, secrets and what the players already know.',
  saved: 'Saved while you write.',
  saving: 'Saving…',
  notSaved: 'The notes are not saved yet. The app will try again; do not close it before that.'
} satisfies MessagesLike<typeof base>
