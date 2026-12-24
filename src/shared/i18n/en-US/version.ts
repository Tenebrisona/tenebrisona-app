import type { MessagesLike } from '../types.js'
import type { version as base } from '../pt-BR/version.js'

export const version = {
  badge: 'Version {version}: see what is new',
  title: 'Version and news',
  current: 'You are using version {version}.',
  development: 'Development copy, running from the source code.',
  check: 'Check for updates',
  checking: 'Checking…',
  upToDate: 'You already have the latest version.',
  unavailable: 'Could not check right now: no internet, or the releases page is not public. The app keeps working as usual.',
  available: 'Version {version} is available.',
  openReleases: 'Open the releases page',
  openFailed: 'Could not open the browser. Try again.',
  news: 'What is new',
  section: 'Version {version}',
  noNews: 'The notes for this version did not come with this copy of the app.',
  technical: 'Technical summary',
  system: 'System',
  graphics: 'Menu background',
  webgl: 'WebGL active',
  canvas2d: 'Simple mode (2D)'
} as const satisfies MessagesLike<typeof base>
