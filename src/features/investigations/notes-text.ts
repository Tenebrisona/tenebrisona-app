import { NOTES_MAX_LENGTH } from '../../shared/types/investigation.types'

/** A part of the dossier. A line that starts with `#` opens one, and is its title. */
export interface NotesSection {
  /** Null for what comes before the first title. */
  title: string | null
  body: string
  /** Where it starts in the whole text. */
  start: number
}

const TITLE = /^#+[ \t]*(\S.*)$/

export function notesSections(notes: string): NotesSection[] {
  const sections: NotesSection[] = [{ title: null, body: '', start: 0 }]
  let at = 0
  for (const line of notes.split('\n')) {
    const title = TITLE.exec(line)?.[1].trim()
    if (title) sections.push({ title, body: '', start: at })
    else sections[sections.length - 1].body += `${line}\n`
    at += line.length + 1
  }
  return sections
    .map((section) => ({ ...section, body: section.body.replace(/^\s*\n/, '').trimEnd() }))
    .filter(({ title, body }) => title !== null || body !== '')
}

/** With one more line at the end, under `heading`. Null when it does not fit: nothing is ever cut. */
export function withJot(notes: string, jot: string, heading: string): string | null {
  const text = notes.trimEnd()
  const isUnderHeading = notesSections(text).at(-1)?.title === heading
  const next = isUnderHeading ? `${text}\n${jot}` : `${text}${text && '\n\n'}# ${heading}\n${jot}`
  return next.length <= NOTES_MAX_LENGTH ? next : null
}
