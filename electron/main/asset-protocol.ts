import { protocol } from 'electron'
import { ASSET_SCHEME, MENU_MUSIC_URL, parseAssetUrl } from '../../src/shared/local-audio.js'
import { createAudioResponse } from '../services/audio-file.service.js'
import { findMenuMusic } from '../services/menu-music.js'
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

/** Serves only files registered in the database, looked up by id, and the music of the menu. */
export function handleAssetProtocol(): void {
  protocol.handle(ASSET_SCHEME, async (request) => {
    const id = parseAssetUrl(request.url)
    const filePath = request.url === MENU_MUSIC_URL ? findMenuMusic() : id === null ? null : AssetRepo.getById(id)?.file_path
    if (!filePath) return new Response(null, { status: 404 })
    return createAudioResponse(filePath, request.headers.get('range'))
  })
}
