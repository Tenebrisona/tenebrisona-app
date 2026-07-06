import type { ChangelogSection } from '../../src/shared/types/ipc.js'

/** Reads the Keep a Changelog format: `## [version] - date`, `### group` and `- item`, which may go on in the next lines. */
export function parseChangelog(text: string): ChangelogSection[] {
  const sections: ChangelogSection[] = []
  let canContinue = false
  for (const line of text.split(/\r?\n/)) {
    const version = /^## \[?([^\]\s]+)\]?(?:\s+-\s+(\d{4}-\d{2}-\d{2}))?\s*$/.exec(line)
    const items = sections.at(-1)?.groups.at(-1)?.items
    if (version) sections.push({ version: version[1], date: version[2] ?? null, groups: [] })
    else if (line.startsWith('### ')) sections.at(-1)?.groups.push({ title: line.slice(4).trim(), items: [] })
    else if (line.startsWith('- ')) items?.push(line.slice(2).trim())
    else if (canContinue && /^\s+\S/.test(line) && items?.length) items[items.length - 1] += ` ${line.trim()}`
    canContinue = line.startsWith('- ') || (canContinue && /^\s+\S/.test(line))
  }
  return sections
}
