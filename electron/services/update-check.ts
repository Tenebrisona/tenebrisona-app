import type { UpdateCheckResult } from '../../src/shared/types/ipc.js'

/** Public address, without a token: until the first published release, GitHub answers 404. */
const LATEST_RELEASE = 'https://api.github.com/repos/Tenebrisona/tenebrisona-app/releases/latest'
const TIMEOUT_MS = 5000

const parse = (version: unknown) => {
  const match = typeof version === 'string' ? /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version) : null
  return match && match.slice(1).map(Number)
}

function isNewer(candidate: number[], current: number[]): boolean {
  const i = candidate.findIndex((part, index) => part !== current[index])
  return i !== -1 && candidate[i] > current[i]
}

export async function checkForUpdate(currentVersion: string, request: typeof fetch): Promise<UpdateCheckResult> {
  try {
    const response = await request(LATEST_RELEASE, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'update-check' },
      credentials: 'omit',
      signal: AbortSignal.timeout(TIMEOUT_MS)
    })
    if (!response.ok) return { status: 'offline_or_unavailable' }
    const latest = parse((await response.json() as { tag_name?: unknown } | null)?.tag_name)
    const current = parse(currentVersion)
    if (!latest || !current) return { status: 'offline_or_unavailable' }
    return isNewer(latest, current) ? { status: 'update_available', version: latest.join('.') } : { status: 'up_to_date' }
  } catch {
    return { status: 'offline_or_unavailable' }
  }
}
