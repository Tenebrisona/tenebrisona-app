import { expect, it, vi } from 'vitest'
import { checkForUpdate } from './update-check.js'

const answer = (body: unknown, status = 200) => vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }))

it.each([
  ['v0.1.0', { status: 'up_to_date' }],
  ['v0.0.9', { status: 'up_to_date' }],
  ['v0.1.1', { status: 'update_available', version: '0.1.1' }],
  ['0.10.0', { status: 'update_available', version: '0.10.0' }],
  ['nightly', { status: 'offline_or_unavailable' }],
  [undefined, { status: 'offline_or_unavailable' }]
])('compares the release %s with 0.1.0', async (tag_name, expected) => {
  expect(await checkForUpdate('0.1.0', answer({ tag_name }))).toEqual(expected)
})

it('is unavailable without a network, without a published release or with a strange answer', async () => {
  const unavailable = { status: 'offline_or_unavailable' }
  expect(await checkForUpdate('0.1.0', vi.fn<typeof fetch>().mockRejectedValue(new TypeError('offline')))).toEqual(unavailable)
  expect(await checkForUpdate('0.1.0', answer({ message: 'Not Found' }, 404))).toEqual(unavailable)
  expect(await checkForUpdate('0.1.0', answer(null))).toEqual(unavailable)
})

it('sends nothing about who asks, and gives up after some time', async () => {
  const request = answer({ tag_name: 'v0.1.0' })
  await checkForUpdate('0.1.0', request)
  expect(request.mock.calls[0][0]).toBe('https://api.github.com/repos/Tenebrisona/tenebrisona-app/releases/latest')
  const init = request.mock.calls[0][1]!
  expect(init.headers).toEqual({ Accept: 'application/vnd.github+json', 'User-Agent': 'update-check' })
  expect(init.credentials).toBe('omit')
  expect(init.signal).toBeInstanceOf(AbortSignal)
})
