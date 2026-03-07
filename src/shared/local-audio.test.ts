import { expect, it } from 'vitest'
import { assetUrl, parseAssetUrl } from './local-audio'

it('reads back the id of an asset address', () => {
  expect(parseAssetUrl(assetUrl(42))).toBe(42)
})

it.each([
  'tenebris-asset://asset/../../etc/passwd',
  'tenebris-asset://asset/1/2',
  'tenebris-asset://asset/0',
  'tenebris-asset://other/1',
  'file:///asset/1',
  'not a url'
])('rejects %s', (url) => {
  expect(parseAssetUrl(url)).toBeNull()
})
