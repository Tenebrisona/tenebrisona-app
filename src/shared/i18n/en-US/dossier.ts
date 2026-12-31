import type { MessagesLike } from '../types.js'
import type { dossier as base } from '../pt-BR/dossier.js'

export const dossier = {
  notes: 'Investigation notes',
  placeholder: 'Clues, names, secrets and what the players already know.',
  saved: 'Saved while you write.',
  saving: 'Saving…',
  notSaved: 'The notes are not saved yet. The app will try again; do not close it before that.',
  titleHint: 'A line that starts with # becomes the title of a section.',
  length: '{count} of {max} characters.',
  sections: 'Sections of the Dossier',
  openLabel: '{title}: Dossier',
  openVacuumLabel: 'Vacuum on. Dossier of {title}',
  close: 'Close the Dossier',
  edit: 'Edit',
  empty: 'Nothing written yet.',
  jot: 'Quick note',
  addJot: 'Add',
  jots: 'Noted live',
  full: 'The Dossier is full, and the note did not fit. Press Edit and delete something first.'
} satisfies MessagesLike<typeof base>
