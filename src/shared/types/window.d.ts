import type { TenebrisonaAPI } from './ipc'

declare global {
  interface Window {
    api: TenebrisonaAPI
  }
}
