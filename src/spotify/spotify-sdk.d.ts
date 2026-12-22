/**
 * Minimal ambient types for the part of the Spotify Web Playback SDK that
 * SpotifyPlayer uses. The SDK itself is loaded by a <script> tag.
 */
declare namespace Spotify {
  interface PlaybackState {
    paused: boolean
    position: number
    track_window: { current_track: unknown }
  }

  interface PlayerInit {
    name: string
    getOAuthToken: (cb: (token: string) => void) => void
    volume?: number
  }

  class Player {
    constructor(options: PlayerInit)
    connect(): Promise<boolean>
    disconnect(): void
    addListener(event: 'ready' | 'not_ready', cb: (data: { device_id: string }) => void): boolean
    addListener(event: 'player_state_changed', cb: (state: PlaybackState | null) => void): boolean
    togglePlay(): Promise<void>
    seek(positionMs: number): Promise<void>
    setVolume(volume: number): Promise<void>
  }
}

interface Window {
  onSpotifyWebPlaybackSDKReady?: () => void
}
