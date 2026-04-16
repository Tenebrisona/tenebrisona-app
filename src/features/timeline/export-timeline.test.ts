import { afterEach, expect, it, vi } from 'vitest'
import { useSessionLogStore } from '../investigations/session-log.store'
import { exportTimeline } from './export-timeline'

const exportSession = vi.fn()
const setUp = (isSaved: boolean) => {
  vi.stubGlobal('window', { api: { exportSession } })
  vi.spyOn(useSessionLogStore.getState(), 'flush').mockResolvedValue(isSaved)
}
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  exportSession.mockReset()
})

it('says where the file is, or nothing if no file was chosen', async () => {
  setUp(true)
  exportSession.mockResolvedValueOnce('C:\\a.md').mockResolvedValueOnce(null)
  expect(await exportTimeline(1, 'markdown')).toEqual({ kind: 'success', text: 'Linha do tempo salva em C:\\a.md' })
  expect(await exportTimeline(1, 'markdown')).toBeNull()
})

it('warns that the last events are not in the file', async () => {
  setUp(false)
  exportSession.mockResolvedValue('C:\\a.json')
  expect(await exportTimeline(1, 'json')).toMatchObject({ kind: 'incomplete' })
})

it('reports a file that could not be written', async () => {
  setUp(true)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  exportSession.mockRejectedValue(new Error('EACCES'))
  expect(await exportTimeline(1, 'json')).toMatchObject({ kind: 'error' })
})
