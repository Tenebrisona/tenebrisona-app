import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { findWebCover, searchWebCovers, SearchUnavailable } from './cover-search.js'

const PNG = Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n\0\0\0\rIHDR\0\0\0\x0a\0\0\0\x0a', 'latin1'), Buffer.alloc(9)])
const ID = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const thumb = (id: string) => `https://api.openverse.org/v1/images/${id}/thumb/`
const openverse = (...results: object[]) => Response.json({ results })
const found = (id: string, more = {}) => ({
  id, title: 'Storm', creator: 'Ana', license: 'by-sa', license_version: '4.0', foreign_landing_url: 'https://example.org/1', mature: false, tags: [], ...more
})
const THUMB = 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/S.jpg/500px-S.jpg?utm_source=commons.wikimedia.org'
const commons = (...pages: object[]) => Response.json(pages.length ? { query: { pages } } : { batchcomplete: true })
const page = (index: number, more = {}, details = {}) => ({
  index, title: 'File:Storm at sea.jpg',
  imageinfo: [{
    thumburl: THUMB, descriptionurl: 'https://commons.wikimedia.org/wiki/File:S.jpg',
    extmetadata: { Artist: { value: '<a href="//x">Ana &amp; Bia</a>' }, LicenseShortName: { value: 'CC BY 4.0' }, ...details }, ...more
  }]
})

type Answer = () => Response | Promise<Response>
let answers: { openverse: Answer; commons: Answer; image: Answer }
const request = vi.fn(async (input: unknown, options?: RequestInit) => {
  const { hostname, pathname } = new URL(String(input))
  void options
  if (hostname === 'api.openverse.org' && pathname === '/v1/images/') return answers.openverse()
  if (hostname === 'commons.wikimedia.org') return answers.commons()
  return answers.image()
})
const fetcher = request as unknown as typeof fetch
const asked = () => request.mock.calls.map(([url]) => String(url))

beforeEach(() => {
  request.mockClear()
  answers = { openverse: () => openverse(found(ID)), commons: () => commons(page(1)), image: () => new Response(PNG) }
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

it('takes the first image of Openverse, with who made it', async () => {
  expect(await findWebCover(fetcher, 'thunder storm')).toEqual({
    image: PNG, credit: { title: 'Storm', author: 'Ana', license: 'CC BY-SA 4.0', source_url: 'https://example.org/1' }
  })
  expect(asked()).toEqual([expect.stringMatching(/\?q=thunder\+storm&.*mature=false/), thumb(ID)])
})

it('asks Commons only when Openverse has nothing', async () => {
  answers.openverse = () => openverse()
  expect(await findWebCover(fetcher, 'thunder')).toEqual({
    image: PNG, credit: { title: 'Storm at sea', author: 'Ana & Bia', license: 'CC BY 4.0', source_url: 'https://commons.wikimedia.org/wiki/File:S.jpg' }
  })
  answers.commons = () => commons()
  expect(await findWebCover(fetcher, 'thunder')).toBe('nothing')
})

it('sends nothing about who asks, follows no redirect, and keeps the token to its provider', async () => {
  vi.stubEnv('OPENVERSE_TOKEN', 'secret')
  answers.openverse = () => openverse()
  await findWebCover(fetcher, 'thunder')
  expect(request.mock.calls.map(([, options]) => [options!.redirect, options!.credentials, options!.headers])).toEqual([
    ['error', 'omit', { 'User-Agent': 'cover-art-client/1.0', Authorization: 'Bearer secret' }],
    ['error', 'omit', { 'User-Agent': 'cover-art-client/1.0' }],
    ['error', 'omit', { 'User-Agent': 'cover-art-client/1.0' }]
  ])
})

it.each([
  ['offline', () => Promise.reject(new TypeError('net::ERR_INTERNET_DISCONNECTED'))],
  ['429', () => new Response('', { status: 429 })],
  ['503', () => new Response('', { status: 503 })],
  ['404', () => new Response('', { status: 404 })],
  ['HTML', () => new Response('<html>')],
  ['an error in JSON', () => Response.json({ error: { code: 'ratelimited' } })],
  ['JSON without results', () => Response.json({})]
] satisfies [string, Answer][])('never takes %s for an empty answer', async (_name, answer) => {
  answers.openverse = answer
  await expect(findWebCover(fetcher, 'thunder')).rejects.toThrow(SearchUnavailable)
})

it('gives up after 5 s, even in the middle of an answer', async () => {
  vi.spyOn(AbortSignal, 'timeout').mockImplementationOnce((ms) => {
    expect(ms).toBe(5000)
    return AbortSignal.abort()
  }).mockImplementationOnce(() => {
    const control = new AbortController()
    setTimeout(() => control.abort(), 20)
    return control.signal
  })
  answers.openverse = () => Promise.reject(new DOMException('', 'TimeoutError'))
  await expect(findWebCover(fetcher, 'thunder')).rejects.toThrow(SearchUnavailable)
  answers.openverse = () => new Response(new ReadableStream({ start: (stream) => stream.enqueue(new Uint8Array(10)) }))
  await expect(findWebCover(fetcher, 'thunder')).rejects.toThrow('timed out')
  vi.restoreAllMocks()
})

it('stops a download that is too big, whether it says so or not', async () => {
  let sent = 0
  const endless = () => new Response(new ReadableStream({
    pull: (stream) => {
      sent++
      stream.enqueue(new Uint8Array(1024 * 1024))
    }
  }))
  answers.image = endless
  expect(await findWebCover(fetcher, 'thunder')).toBeNull()
  expect(sent).toBeLessThan(10)
  answers.image = () => new Response(PNG, { headers: { 'content-length': '999999999' } })
  expect(await findWebCover(fetcher, 'thunder')).toBeNull()
})

it('goes to the next result when one is not an image or is gone, and does not call that an empty answer', async () => {
  answers.openverse = () => openverse(found(ID), found(OTHER, { title: 'Second' }))
  const images = [() => new Response('<svg/>'), () => new Response(PNG)]
  answers.image = () => images.shift()!()
  expect(await findWebCover(fetcher, 'thunder')).toMatchObject({ credit: { title: 'Second' } })
  answers.image = () => new Response('', { status: 424 })
  expect(await findWebCover(fetcher, 'thunder')).toBeNull()
})

it('leaves out adult images, and addresses outside of the providers', async () => {
  answers.openverse = () => openverse(found(ID, { mature: true }), found(ID, { title: 'Nude in the rain' }), found(ID, { tags: [{ name: 'erotica' }] }), found('../../secret'))
  answers.commons = () => commons(
    page(1, {}, { Categories: { value: 'Nudity_in_art|Rain' } }),
    page(2, { thumburl: 'https://evil.example/a.jpg' }), page(3, { thumburl: 'http://upload.wikimedia.org/a.jpg' }),
    page(4, { thumburl: 'https://user:x@upload.wikimedia.org/a.jpg' }), page(5, { thumburl: 'https://upload.wikimedia.org:8080/a.jpg' }), page(6, { thumburl: 'file:///c:/a.jpg' })
  )
  expect(await searchWebCovers(fetcher, 'thunder')).toEqual([])
  expect(asked().filter((url) => !/\?/.test(url))).toEqual([])
})

it('completes a search with Commons, and still answers when one provider fails', async () => {
  expect((await searchWebCovers(fetcher, 'thunder')).map(({ credit }) => credit.title)).toEqual(['Storm', 'Storm at sea'])
  answers.openverse = () => new Response('', { status: 429 })
  expect((await searchWebCovers(fetcher, 'thunder')).map(({ credit }) => credit.title)).toEqual(['Storm at sea'])
  answers.commons = () => commons()
  await expect(searchWebCovers(fetcher, 'thunder')).rejects.toThrow(SearchUnavailable)
})
