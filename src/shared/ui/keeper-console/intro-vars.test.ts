import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { introPose, INTRO_SECONDS } from '../abyss/intro-timeline'
import { Scene } from '../abyss/scene'
import { introVars } from './intro-vars'

const HIDDEN = { '--console-in': '0', '--console-item-0': '0', '--console-item-1': '0', '--console-item-2': '0', '--console-item-3': '0' }

it.each([['whole', false], ['quick', true]])('has the console and the title at zero in the first pose of the %s opening', (_name, isQuick) => {
  const { intro } = new Scene({ isQuick }).frame
  expect(introVars(intro)).toEqual(HIDDEN)
  expect(intro.title).toBe(0)
})

it('shows everything when the opening is over', () => {
  expect(Object.values(introVars(introPose(INTRO_SECONDS)))).toEqual(['1', '1', '1', '1', '1'])
})

it('opens the window in the color of the backdrop, so that the first paint does not change it', () => {
  const token = /--backdrop: (#[\da-f]{6})/.exec(readFileSync('src/shared/assets/styles/tokens.css', 'utf8'))?.[1]
  expect(token).toBeDefined()
  expect(readFileSync('electron/main/index.ts', 'utf8')).toContain(`backgroundColor: '${token}'`)
})
