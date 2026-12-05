import { protocol } from 'electron'
import { ASSET_SCHEME, MENU_MUSIC_URL, parseAppStingerUrl, parseAssetUrl, parseCoverUrl, parseNativeRecordingUrl, parseSeekIndexUrl } from '../../src/shared/local-audio.js'
import { createAudioResponse } from '../services/audio-file.service.js'
import { createCoverResponse } from '../services/cover-files.service.js'
import { findMenuMusic } from '../services/menu-music.js'
import { findAppStinger, findNativeRecording } from '../services/native-recordings.js'
import { createSeekIndexResponse } from '../services/seek-index.service.js'
import { AssetRepo } from '../services/db/repositories/asset.repo.js'

/** Must run before the app is ready. */
export function registerAssetScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: ASSET_SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true }
    }
  ])
}

/** Serves only files registered in the database, looked up by id, the cover and the seek index of each one, the music of the menu and the sounds of the app. */
export function handleAssetProtocol(): void {
  protocol.handle(ASSET_SCHEME, async (request) => {
    const coverId = parseCoverUrl(request.url)
    if (coverId !== null) {
      const cover = AssetRepo.getById(coverId)?.cover_file
      return cover ? createCoverResponse(cover) : new Response(null, { status: 404 })
    }
    const indexedId = parseSeekIndexUrl(request.url)
    if (indexedId !== null) {
      const path = AssetRepo.getById(indexedId)?.file_path
      return path ? createSeekIndexResponse(indexedId, path) : new Response(null, { status: 404 })
    }
    const id = parseAssetUrl(request.url)
    const recording = parseNativeRecordingUrl(request.url)
    const stinger = parseAppStingerUrl(request.url)
    const filePath = request.url === MENU_MUSIC_URL ? findMenuMusic()
      : recording !== null ? findNativeRecording(recording)
        : stinger !== null ? findAppStinger(stinger)
          : id === null ? null : AssetRepo.getById(id)?.file_path
    if (!filePath) return new Response(null, { status: 404 })
    return createAudioResponse(filePath, request.headers.get('range'))
  })
}
