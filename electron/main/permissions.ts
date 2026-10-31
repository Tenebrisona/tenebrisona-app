/** What the page may ask of Chromium: the microphone, and to choose where the sound comes out. Never the camera. */
export function isPermissionAllowed(permission: string, mediaTypes: readonly string[] = []): boolean {
  return permission === 'speaker-selection' || (permission === 'media' && !mediaTypes.includes('video'))
}
