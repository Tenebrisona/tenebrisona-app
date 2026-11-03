import { expect, it } from 'vitest'
import { isPermissionAllowed } from './permissions.js'

it('lets the page use the microphone and choose the output', () => {
  expect(isPermissionAllowed('media', ['audio'])).toBe(true)
  expect(isPermissionAllowed('media')).toBe(true)
  expect(isPermissionAllowed('speaker-selection')).toBe(true)
})

it('refuses the camera and everything else', () => {
  expect(isPermissionAllowed('media', ['video'])).toBe(false)
  expect(isPermissionAllowed('media', ['audio', 'video'])).toBe(false)
  for (const permission of ['geolocation', 'notifications', 'display-capture', 'openExternal', 'usb', 'unknown']) {
    expect(isPermissionAllowed(permission)).toBe(false)
  }
})
