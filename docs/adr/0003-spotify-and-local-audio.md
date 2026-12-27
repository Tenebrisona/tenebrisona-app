# 0003. Spotify and local audio take turns, never overlap

**English** · [Português (Brasil)](0003-spotify-and-local-audio.pt-BR.md)

**Status:** accepted, not implemented yet

## Context

The backlog had Spotify playing under local effects, ducked by its volume. Three facts change that (December 2026):

- The [Spotify policy](https://developer.spotify.com/policy) forbids overlapping or mixing its content with other audio.
- The Web Playback SDK depends on Widevine, which standard Electron does not include. It would take the [castLabs build](https://github.com/castlabs/electron-releases) with a production signature.
- Spotify's audio does not reach the Web Audio API, so the Sanity effects would never apply to it.

## Decision

- **Playback through Spotify Connect.** The app controls the Spotify already open on the computer through the [Web API](https://developer.spotify.com/documentation/web-api/reference/start-a-users-playback). It uses neither the Web Playback SDK nor Widevine.
- **One source at a time.** Before any local sound, the app pauses Spotify. When the local audio ends, it resumes. The transition is a switch, not a ducking.
- **Scenes with Sanity, Mythos Meter or bouts use local audio.** Spotify serves for investigation music, travel and breaks.
- **Login with PKCE**, returning to `http://127.0.0.1`, because [`localhost` is not accepted](https://developer.spotify.com/documentation/web-api/concepts/redirect_uri). No client secret.
- **Tokens stay in the main process**, encrypted with `safeStorage`. The renderer only gets the state of the player.

## Consequences

- It requires Spotify Premium and the Spotify app open. In [development mode](https://developer.spotify.com/blog/2026-02-06-update-on-developer-access-and-platform-security), the limit is 5 users per Client ID.
- Sound effects interrupt the Spotify music. To play both together, the track has to be a local file.
- The code of the old design, which handed the token to the interface, was removed. The integration starts from zero, with login and tokens only in `electron/` and a client in `src/spotify/`.
