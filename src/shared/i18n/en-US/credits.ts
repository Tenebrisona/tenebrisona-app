import type { MessagesLike } from '../types.js'
import type { credits as base } from '../pt-BR/credits.js'

export const credits = {
  title: 'Credits and licenses',
  music: 'Menu music',
  musicArtist: 'Artist',
  musicAuthor: 'Music and lyrics',
  musicLabel: 'Label',
  listen: 'Listen on Spotify',
  effects: 'Native effects',
  effectsSynthetic: 'Synthesized by the app itself, with no third-party recordings.',
  effectsRecorded: 'Sounds of the app',
  effectsChanged: 'These sounds were cut, filtered and mixed for the app.',
  effectsMixed: 'The other native effects are synthesized by the app itself.',
  effectsOwn: 'Some effects use files that you chose, with no recorded credit.',
  effectsBy: '{author} ({license})',
  icons: 'Icons',
  gameIcons: 'Game-icons.net, under CC BY 3.0',
  phosphor: 'Phosphor Icons, under MIT',
  fonts: 'Typefaces',
  openFonts: 'IM Fell English and Source Sans 3, under the SIL Open Font License',
  titleFont: 'Aon Cari Celtic, by Cari Buziak, in the title',
  technology: 'Technology',
  technologyList: 'Electron, React, Web Audio API and SQLite',
  site: 'Open Game-icons.net',
  license: 'Read CC BY 3.0',
  licenseBy4: 'Read CC BY 4.0',
  phosphorSite: 'Open Phosphor Icons',
  fontsLicense: 'Read the SIL Open Font License',
  openFailed: 'Could not open the browser. Try again.'
} as const satisfies MessagesLike<typeof base>
