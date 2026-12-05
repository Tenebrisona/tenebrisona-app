import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as search from './cover-search.js'
import type { Provider, Web, WebRequest } from './cover-search.js'
import type { CoverSearchOptions } from '../../src/shared/types/ipc.js'

const { Cooldown, COOLDOWN_MS, SearchBusy, SearchUnavailable } = search

const sized = (width: number, height = width) => {
  const head = Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n\0\0\0\rIHDR', 'latin1'), Buffer.alloc(17)])
  head.writeUInt32BE(width, 16)
  head.writeUInt32BE(height, 20)
  return head
}
const PNG = sized(500)
const ID = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const thumb = (id: string) => `https://api.openverse.org/v1/images/${id}/thumb/`
const openverse = (...results: object[]) => Response.json({ results })
const found = (id: string, more = {}) => ({
  id, title: 'Storm', creator: 'Ana', license: 'by-sa', license_version: '4.0', foreign_landing_url: 'https://example.org/1', mature: false, tags: [],
  width: 1000, height: 800, ...more
})
const THUMB = 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/S.jpg/500px-S.jpg?utm_source=commons.wikimedia.org'
const commons = (...pages: object[]) => Response.json(pages.length ? { query: { pages } } : { batchcomplete: true })
const page = (index: number, more = {}, details = {}, title = 'File:Storm at sea.jpg') => ({
  index, title,
  imageinfo: [{
    thumburl: THUMB, descriptionurl: 'https://commons.wikimedia.org/wiki/File:S.jpg', mime: 'image/jpeg', width: 1000, height: 800,
    extmetadata: { Artist: { value: '<a href="//x">Ana &amp; Bia</a>' }, LicenseShortName: { value: 'CC BY 4.0' }, ...details }, ...more
  }]
})
const moved = (location: string, status = 302) => new Response(null, { status, headers: { location } })

type Answer = (url: string) => Response | Promise<Response>
let answers: Record<'openverse' | 'commons' | 'chicago' | 'met' | 'pexels' | 'pixabay' | 'musicbrainz' | 'image', Answer>
const HOSTS: Record<string, keyof typeof answers> = {
  'api.openverse.org': 'openverse', 'commons.wikimedia.org': 'commons', 'api.artic.edu': 'chicago', 'collectionapi.metmuseum.org': 'met',
  'api.pexels.com': 'pexels', 'pixabay.com': 'pixabay', 'musicbrainz.org': 'musicbrainz'
}
const request = vi.fn<WebRequest>(async (url) => {
  const { hostname, pathname } = new URL(url)
  return answers[pathname.endsWith('/thumb/') ? 'image' : (HOSTS[hostname] ?? 'image')](url)
})
let now = 0
let keys: Partial<Record<string, string>>
let web: Web
let empty: Set<Provider>
const findWebCover = (query = 'thunder', style?: 'art' | 'photo') => search.findWebCover(web, query, empty, style)
const searchWebCovers = (query = 'thunder', options?: CoverSearchOptions) => search.searchWebCovers(web, query, options)
const titles = async (options?: CoverSearchOptions) => (await searchWebCovers('thunder', options)).map(({ credit }) => credit.title)
const BUSY = () => Response.json({ error: { code: 'cirrussearch-too-busy-error', info: 'Search is currently too busy.' } })
const asked = () => request.mock.calls.map(([url]) => url)
const isOut = (name: Provider) => web.out.has(name)

beforeEach(() => {
  request.mockClear()
  now = 0
  keys = {}
  web = { request, keyOf: (provider) => keys[provider] ?? null, out: new Cooldown(() => now) }
  empty = new Set()
  answers = {
    openverse: () => openverse(found(ID)), commons: () => commons(page(1)), chicago: () => Response.json({ data: [] }),
    met: () => Response.json({ total: 0, objectIDs: null }), pexels: () => Response.json({ photos: [] }), pixabay: () => Response.json({ hits: [] }),
    musicbrainz: () => Response.json({ releases: [] }), image: () => new Response(PNG)
  }
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

it('takes the first image of Openverse, with who made it', async () => {
  expect(await findWebCover('thunder storm')).toEqual({
    image: PNG, credit: { title: 'Storm', author: 'Ana', license: 'CC BY-SA 4.0', source_url: 'https://example.org/1' }
  })
  expect(asked()).toEqual([expect.stringMatching(/\?q=thunder\+storm&.*mature=false/), thumb(ID)])
})

it('asks the next one only when the one before has nothing, and Commons before the museums', async () => {
  answers.openverse = () => openverse()
  expect(await findWebCover()).toEqual({
    image: PNG, credit: { title: 'Storm at sea', author: 'Ana & Bia', license: 'CC BY 4.0', source_url: 'https://commons.wikimedia.org/wiki/File:S.jpg' }
  })
  answers.commons = () => commons()
  empty.clear()
  request.mockClear()
  expect(await findWebCover()).toBe('nothing')
  expect(asked().map((url) => new URL(url).hostname)).toEqual(['api.openverse.org', 'commons.wikimedia.org', 'api.artic.edu', 'collectionapi.metmuseum.org'])
})

describe('redirects', () => {
  const only = (id = ID) => openverse(found(id))

  it('follows one that stays with the provider, up to three times', async () => {
    answers.commons = () => commons(page(1))
    answers.openverse = () => openverse()
    const hops = [moved('https://upload.wikimedia.org/a.jpg', 301), moved('/b.jpg', 307), moved('http://thumb.wikimedia.org/c.jpg', 308), new Response(PNG)]
    answers.image = () => hops.shift()!
    expect(await findWebCover()).toMatchObject({ image: PNG })
    expect(asked().slice(2)).toEqual([THUMB, 'https://upload.wikimedia.org/a.jpg', 'https://upload.wikimedia.org/b.jpg', 'https://thumb.wikimedia.org/c.jpg'])
    answers.image = () => moved('https://upload.wikimedia.org/again.jpg')
    empty.clear()
    request.mockClear()
    expect(await findWebCover()).toBeNull()
    expect(asked().filter((url) => url.includes('again'))).toHaveLength(3)
  })

  it.each([
    'https://evil.example/a.jpg', 'https://127.0.0.1/a.jpg', 'https://[::1]/a.jpg', 'https://user:x@api.openverse.org/a.jpg', 'https://api.openverse.org:8443/a.jpg',
    'file:///etc/passwd', 'https://api.openverse.org.evil.example/a.jpg', 'https://upload.wikimedia.org/a.jpg'
  ])('never asks %s, and only loses that image', async (target) => {
    answers.openverse = () => openverse(found(ID), found(OTHER, { title: 'Second' }))
    answers.image = (url) => (url === thumb(ID) ? moved(target) : new Response(PNG))
    expect(await findWebCover()).toMatchObject({ credit: { title: 'Second' } })
    expect(asked()).toEqual([expect.stringContaining('/v1/images/?'), thumb(ID), thumb(OTHER)])
    expect(isOut('openverse')).toBe(false)
  })

  it('never takes a secret to another host', async () => {
    vi.stubEnv('OPENVERSE_TOKEN', 'secret')
    answers.openverse = (url) => (url.includes('again') ? only() : moved('https://api.openverse.org/again'))
    await findWebCover()
    expect(request.mock.calls.map(([, { headers }]) => headers)).toEqual([{ Authorization: 'Bearer secret' }, { Authorization: 'Bearer secret' }, {}])
    request.mockClear()
    answers.openverse = () => moved('https://commons.wikimedia.org/x')
    await findWebCover()
    expect(request.mock.calls.filter(([, { headers }]) => headers.Authorization)).toHaveLength(1)
  })
})

it.each([
  ['offline', () => Promise.reject(new TypeError('net::ERR_INTERNET_DISCONNECTED'))],
  ['429', () => new Response('', { status: 429 })],
  ['503', () => new Response('', { status: 503 })],
  ['404', () => new Response('', { status: 404 })],
  ['a redirect to somewhere else', () => moved('https://evil.example/')],
  ['HTML', () => new Response('<html>')],
  ['an error in JSON', () => Response.json({ error: { code: 'ratelimited' } })],
  ['JSON without results', () => Response.json({})]
] satisfies [string, Answer][])('takes only the search that failed out, for 10 minutes, and never takes %s for an empty answer', async (_name, answer) => {
  answers.openverse = answer
  expect(await findWebCover()).toMatchObject({ credit: { title: 'Storm at sea' } })
  expect([isOut('openverse'), isOut('commons')]).toEqual([true, false])
  answers.commons = () => commons()
  request.mockClear()
  expect(await findWebCover()).toBeNull()
  expect(asked().some((url) => url.includes('openverse'))).toBe(false)

  now = COOLDOWN_MS - 1
  expect(isOut('openverse')).toBe(true)
  now = COOLDOWN_MS
  answers.openverse = () => openverse(found(ID))
  expect(await findWebCover()).toMatchObject({ credit: { title: 'Storm' } })
})

it('knows when everybody is out', async () => {
  for (const name of ['openverse', 'commons', 'chicago', 'met'] as const) answers[name] = () => new Response('', { status: 503 })
  expect(await findWebCover()).toBeNull()
  expect(search.areAllOut(web)).toBe(true)
  keys = { pexels: 'k' }
  expect(search.areAllOut(web)).toBe(false)
})

it.each([
  ['404', () => new Response('', { status: 404 })],
  ['403', () => new Response('', { status: 403 })],
  ['429', () => new Response('', { status: 429 })],
  ['503', () => new Response('', { status: 503 })],
  ['no answer', () => Promise.reject(new DOMException('', 'TimeoutError'))],
  ['another format', () => new Response('<svg/>')]
] satisfies [string, Answer][])('an image that fails (%s) says nothing about its provider or about the others', async (_name, answer) => {
  answers.openverse = () => openverse(found(ID), found(OTHER, { title: 'Second' }))
  answers.image = (url) => (url === thumb(ID) ? (answer as Answer)(url) : new Response(PNG))
  expect(await findWebCover()).toMatchObject({ credit: { title: 'Second' } })
  expect(isOut('openverse')).toBe(false)
  // With all of them gone, the next provider is asked, and nobody says that there is nothing
  answers.image = answer
  answers.commons = () => commons()
  expect(await findWebCover()).toBeNull()
  expect(isOut('openverse')).toBe(false)
})

describe('a provider that says when to come back', () => {
  const pause = (value: string, status = 429) => () => new Response('', { status, headers: { 'retry-after': value } })
  const HOUR = 60 * 60 * 1000

  it.each([
    ['seconds, in a 429', '120', 429, 120_000],
    ['seconds, in a 503', '1800', 503, 1_800_000],
    ['more than a day', '999999', 429, 24 * HOUR],
    ['no wait at all', '0', 429, 1000],
    ['a date', 'Fri, 01 Jan 2027 01:00:00 GMT', 503, HOUR],
    ['a date in the past', 'Thu, 31 Dec 2026 23:00:00 GMT', 503, 1000],
    ['nothing that can be read', 'soon', 429, COOLDOWN_MS],
    ['a number that is not one', '-5', 429, COOLDOWN_MS]
  ])('is left alone for as long as it asked: %s', async (_name, value, status, wait) => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2027, 0, 1))
    answers.openverse = pause(value, status)
    await findWebCover()
    now = wait - 1
    expect(isOut('openverse')).toBe(true)
    now = wait
    expect(isOut('openverse')).toBe(false)
  })

  it('is not asked for its other images', async () => {
    answers.openverse = () => openverse(found(ID), found(OTHER))
    answers.image = (url) => (url === thumb(ID) ? pause('60')() : new Response(PNG))
    expect(await findWebCover()).toMatchObject({ credit: { title: 'Storm at sea' } })
    expect(asked()).not.toContain(thumb(OTHER))
    expect([isOut('openverse'), isOut('commons')]).toEqual([true, false])
  })

  it('may be the one that knows the records', async () => {
    answers.musicbrainz = pause('30', 503)
    expect(await search.findAlbumCover(web, { artist: 'Ana', album: 'Storm' })).toBeNull()
    now = 29_999
    expect(isOut('musicbrainz')).toBe(true)
    now = 30_000
    expect(isOut('musicbrainz')).toBe(false)
  })
})

it('tells a busy provider from one that failed, and does not ask again who had nothing', async () => {
  answers.openverse = () => openverse()
  answers.commons = BUSY
  await expect(findWebCover()).rejects.toThrow(SearchBusy)
  expect(isOut('commons')).toBe(false)
  expect([...empty]).toEqual(['openverse', 'chicago', 'met'])
  request.mockClear()
  answers.commons = () => commons()
  expect(await findWebCover()).toBe('nothing')
  expect(asked()).toHaveLength(1)
})

it('gives up after 5 s, even in the middle of an answer', async () => {
  const timeout = vi.spyOn(AbortSignal, 'timeout')
  answers.commons = () => commons()
  answers.openverse = () => Promise.reject(new DOMException('', 'TimeoutError'))
  await findWebCover()
  expect(timeout).toHaveBeenCalledWith(5000)
  expect(isOut('openverse')).toBe(true)

  web.out.delete('openverse')
  timeout.mockImplementationOnce(() => {
    const control = new AbortController()
    setTimeout(() => control.abort(), 20)
    return control.signal
  })
  answers.openverse = () => new Response(new ReadableStream({ start: (stream) => stream.enqueue(new Uint8Array(10)) }))
  await findWebCover()
  expect(isOut('openverse')).toBe(true)
})

it('stops a download that is too big, whether it says so or not', async () => {
  let sent = 0
  answers.commons = () => commons()
  answers.image = () => new Response(new ReadableStream({
    pull: (stream) => {
      sent++
      stream.enqueue(new Uint8Array(1024 * 1024))
    }
  }))
  expect(await findWebCover()).toBeNull()
  expect(sent).toBeLessThan(10)
  answers.image = () => new Response(PNG, { headers: { 'content-length': '999999999' } })
  expect(await findWebCover()).toBeNull()
})

it('leaves out adult images, and addresses outside of the providers', async () => {
  answers.openverse = () => openverse(found(ID, { mature: true }), found(ID, { title: 'Nude in the rain' }), found(ID, { tags: [{ name: 'erotica' }] }), found('../../secret'))
  answers.commons = () => commons(
    page(1, {}, { Categories: { value: 'Nudity_in_art|Rain' } }),
    page(2, { thumburl: 'https://evil.example/a.jpg' }), page(3, { thumburl: 'http://upload.wikimedia.org/a.jpg' }),
    page(4, { thumburl: 'https://user:x@upload.wikimedia.org/a.jpg' }), page(5, { thumburl: 'https://upload.wikimedia.org:8080/a.jpg' }), page(6, { thumburl: 'file:///c:/a.jpg' })
  )
  expect(await findWebCover()).toBeNull()
  expect(asked().filter((url) => !/\?|objects/.test(url))).toEqual([])
})

describe('what is not a good picture', () => {
  it.each([[179, 1000], [1000, 400], [400, 1000]])('leaves out an original of %i x %i', async (width, height) => {
    answers.openverse = () => openverse(found(ID, { width, height }))
    answers.commons = () => commons(page(1, { width, height }))
    expect(await findWebCover()).toBe('nothing')
    expect(await searchWebCovers()).toEqual([])
  })

  it('accepts the small thumbnail of a large original, and measures the image when nobody says the size', async () => {
    answers.image = () => new Response(sized(150))
    expect(await findWebCover()).not.toBeNull()
    answers.openverse = () => openverse(found(ID, { width: null, height: undefined }))
    answers.commons = () => commons()
    expect(await findWebCover()).toBeNull()
    answers.image = () => new Response(sized(180))
    expect(await findWebCover()).toMatchObject({ credit: { title: 'Storm' } })
  })

  it.each([
    ['File:Map of the storm.jpg', ''], ['File:Storm_diagram.jpg', ''], ['File:Storm.jpg', 'Weather|Coats of arms of Brazil'], ['File:Storm.jpg', 'Scans of books'],
    ['File:Storm signatures.jpg', '']
  ])('leaves out what informs, when nobody chooses: %s (%s)', async (title, categories) => {
    answers.openverse = () => openverse()
    answers.commons = () => commons(page(1, {}, { Categories: { value: categories } }, title))
    expect(await findWebCover()).toBe('nothing')
    // The Keeper may want a map
    expect(await titles()).toHaveLength(1)
  })

  it.each([
    ['File:Photograph of a storm.jpg', 'Black and white photographs'], ['File:Tablelands.jpg', 'Pages with maps|Files with coordinates missing SDC location'], ['File:Homepageant.jpg', '']
  ])('does not take %s (%s) for one of them', async (title, categories) => {
    answers.openverse = () => openverse()
    answers.commons = () => commons(page(1, {}, { Categories: { value: categories } }, title))
    expect(await findWebCover()).toMatchObject({ image: PNG })
  })

  it('takes only photographs of Commons, when nobody chooses', async () => {
    answers.openverse = () => openverse()
    for (const [mime, isGood] of [['image/png', false], ['image/gif', false], ['image/tiff', false], ['image/webp', true]] as const) {
      empty.clear()
      answers.commons = () => commons(page(1, { mime }))
      expect(await findWebCover() !== 'nothing', mime).toBe(isGood)
    }
  })
})

describe('the museums', () => {
  const work = (more = {}) => ({
    id: 7, title: 'The Door', artist_title: 'Ana', image_id: ID, is_public_domain: true, thumbnail: { width: 3000, height: 2000, alt_text: 'A door' }, term_titles: ['oil'], ...more
  })
  const object = (id: number, more = {}) => ({
    objectID: id, title: 'Gate', artistDisplayName: 'Bia', isPublicDomain: true, primaryImageSmall: `https://images.metmuseum.org/CRDImages/x/web-large/${id}.jpg`, tags: null, ...more
  })

  it('uses the public domain of Chicago, in a width that it keeps ready', async () => {
    answers.chicago = () => Response.json({ data: [work({ is_public_domain: false }), work({ image_id: '../x' }), work({ thumbnail: { width: 3000, height: 2000, alt_text: 'Nude woman' } }), work()] })
    expect(await findWebCover('door', 'art')).toEqual({
      image: PNG, credit: { title: 'The Door', author: 'Ana', license: 'Public domain', source_url: 'https://www.artic.edu/artworks/7' }
    })
    expect(new URL(asked()[0]).searchParams.get('query[term][is_public_domain]')).toBe('true')
    expect(asked().slice(1)).toEqual([`https://www.artic.edu/iiif/2/${ID}/full/600,/0/default.jpg`])
    answers.chicago = () => Response.json({ data: [work({ thumbnail: { width: 450, height: 450 } })] })
    await findWebCover('door', 'art')
    expect(asked().at(-1)).toContain('/full/400,/')
  })

  it('checks each object of the Met, and asks for few of them', async () => {
    const objects: Record<string, object> = {
      1: object(1, { isPublicDomain: false }), 2: object(2, { primaryImageSmall: '' }), 3: object(3, { tags: [{ term: 'Female Nudes' }] }), 4: object(4)
    }
    answers.met = (url) => {
      const id = /objects\/(\d+)$/.exec(url)?.[1]
      if (!id) return Response.json({ total: 50, objectIDs: [1, 2, 3, 4, 5, 6, 7, 8, 9] })
      return id in objects ? Response.json(objects[id]) : new Response('', { status: 404 })
    }
    expect(await findWebCover('door', 'art')).toEqual({
      image: PNG, credit: { title: 'Gate', author: 'Bia', license: 'Public domain', source_url: 'https://www.metmuseum.org/art/collection/search/4' }
    })
    expect(asked().filter((url) => url.includes('/objects/'))).toHaveLength(6)
    expect(asked().at(-1)).toContain('images.metmuseum.org')
    expect(isOut('met')).toBe(false)
  })
})

describe('the providers with a key', () => {
  const photo = { url: 'https://www.pexels.com/photo/1', alt: 'Rain', photographer: 'Ana', width: 4000, height: 3000, src: { large: 'https://images.pexels.com/1.jpeg' } }
  const hit = { pageURL: 'https://pixabay.com/photos/1', tags: 'rain, night', user: 'Bia', webformatURL: 'https://pixabay.com/get/1_640.jpg', imageWidth: 4000, imageHeight: 3000 }

  it('come first, and are not asked without one', async () => {
    answers.pexels = () => Response.json({ photos: [photo] })
    answers.pixabay = () => Response.json({ hits: [hit] })
    await findWebCover()
    expect(asked().some((url) => /pexels|pixabay/.test(url))).toBe(false)
    request.mockClear()
    keys = { pexels: 'pex-key', pixabay: 'pix-key' }
    expect(await findWebCover()).toMatchObject({ credit: { title: 'Rain', author: 'Ana', license: 'Pexels License', source_url: photo.url } })
    expect(request.mock.calls.map(([url, { headers }]) => [new URL(url).hostname, headers])).toEqual([
      ['api.pexels.com', { Authorization: 'pex-key' }], ['images.pexels.com', {}]
    ])
    keys = { pixabay: 'pix-key' }
    answers.image = answers.pixabay = (url) => (url.includes('/api/') ? Response.json({ hits: [hit] }) : new Response(PNG))
    expect(await findWebCover()).toMatchObject({ credit: { title: 'rain, night', author: 'Bia', license: 'Pixabay Content License' } })
  })

  it('never put a key in an error', async () => {
    keys = { pixabay: 'pix-key' }
    answers.pixabay = (url) => Promise.reject(new TypeError(`Failed to load ${url}`))
    for (const name of ['openverse', 'commons'] as const) answers[name] = () => new Response('', { status: 503 })
    const error = await searchWebCovers('rain', { style: 'photo' }).catch((cause: unknown) => cause) as Error
    expect(error).toBeInstanceOf(SearchUnavailable)
    expect(`${error.stack} ${String(error.cause)}`).not.toContain('pix-key')
    // A wrong key only takes its own provider out
    answers.pixabay = () => new Response('[ERROR 400] Invalid or missing API key', { status: 400 })
    answers.openverse = () => openverse(found(ID))
    now = COOLDOWN_MS
    expect(await titles({ style: 'photo' })).toEqual(['Storm'])
    expect([isOut('pixabay'), isOut('openverse')]).toEqual([true, false])
  })
})

describe('for the Keeper to choose', () => {
  it('takes turns between the providers, and still answers when one fails', async () => {
    answers.openverse = () => openverse(found(ID, { title: 'A' }), found(OTHER, { title: 'B' }))
    answers.commons = () => commons(page(1), page(2))
    expect(await titles()).toEqual(['A', 'Storm at sea', 'B', 'Storm at sea'])
    answers.openverse = () => new Response('', { status: 429 })
    expect(await titles()).toEqual(['Storm at sea', 'Storm at sea'])
    request.mockClear()
    answers.commons = () => commons()
    expect(await titles()).toEqual([])
    expect(asked().some((url) => url.includes('openverse'))).toBe(false)
  })

  it('asks each style of who has it', async () => {
    const hosts = () => asked().filter((url) => !url.includes('/thumb')).map((url) => new URL(url).hostname)
    const category = () => new URL(asked().find((url) => url.includes('images/?'))!).searchParams.get('category')
    await searchWebCovers('door', { style: 'photo' })
    expect(hosts()).toEqual(['api.openverse.org', 'commons.wikimedia.org'])
    expect(category()).toBe('photograph')
    request.mockClear()
    await searchWebCovers('door', { style: 'art' })
    expect(hosts()).toEqual(['api.artic.edu', 'collectionapi.metmuseum.org', 'api.openverse.org', 'commons.wikimedia.org'])
    expect(category()).toBe('illustration,digitized_artwork')
  })

  it('turns the page in every provider, and does not lose one that has no more', async () => {
    keys = { pexels: 'a', pixabay: 'b' }
    answers.pixabay = () => new Response('[ERROR 400] "page" is out of valid range.', { status: 400 })
    await searchWebCovers('door', { page: 3 })
    const param = (host: string, name: string) => new URL(asked().find((url) => url.includes(host) && url.includes('?'))!).searchParams.get(name)
    expect([param('openverse', 'page'), param('commons', 'gsroffset'), param('artic', 'page'), param('metmuseum', 'offset'), param('pexels', 'page'), param('pixabay', 'page')])
      .toEqual(['3', '12', '3', '12', '3', '3'])
    expect(isOut('pixabay')).toBe(false)
  })

  it('tells when nobody answered, and lets the Keeper try again', async () => {
    for (const name of ['openverse', 'chicago', 'met'] as const) answers[name] = () => Promise.reject(new TypeError('offline'))
    answers.commons = BUSY
    await expect(searchWebCovers()).rejects.toThrow(SearchUnavailable)
    expect(isOut('commons')).toBe(false)
    answers.commons = () => Promise.reject(new TypeError('offline'))
    await expect(searchWebCovers()).rejects.toThrow(SearchUnavailable)
    answers.openverse = () => openverse(found(ID))
    expect(await titles()).toEqual(['Storm'])
  })
})

describe('the cover of a record', () => {
  const release = (id: string, score = 100) => ({ id, score })
  const cover = (id: string) => `https://coverartarchive.org/release/${id}/front-500`
  const album = () => search.findAlbumCover(web, { artist: 'Ana "A"', album: 'Noite' })

  it('is asked by record and artist, and followed to the computer that has it', async () => {
    answers.musicbrainz = () => Response.json({ releases: [release(OTHER, 40), release(ID)] })
    const hops = [moved('http://archive.org/download/mbid/x.jpg', 307), moved('https://ia800100.us.archive.org/1/x.jpg'), new Response(PNG)]
    answers.image = () => hops.shift()!
    expect(await album()).toEqual({ image: PNG, credit: { title: 'Noite', author: 'Ana "A"', license: '', source_url: `https://musicbrainz.org/release/${ID}` } })
    expect(new URL(asked()[0]).searchParams.get('query')).toBe('release:"Noite" AND artist:"Ana \\"A\\""')
    expect(asked().slice(1)).toEqual([cover(ID), 'https://archive.org/download/mbid/x.jpg', 'https://ia800100.us.archive.org/1/x.jpg'])
  })

  it.each(['https://us.archive.org.evil.example/x', 'https://evil.example/.us.archive.org', 'https://a.b.us.archive.org/x', 'https://evilus.archive.org/x', 'https://.us.archive.org/x'])(
    'is never followed to %s', async (target) => {
      answers.musicbrainz = () => Response.json({ releases: [release(ID)] })
      answers.image = () => moved(target)
      expect(await album()).toBe('nothing')
      expect(asked()).toHaveLength(2)
    })

  it('waits when MusicBrainz fails, without touching the others', async () => {
    answers.musicbrainz = () => new Response('', { status: 503 })
    expect(await album()).toBeNull()
    expect(await album()).toBeNull()
    expect(asked()).toHaveLength(1)
    expect(isOut('openverse')).toBe(false)
  })
})
