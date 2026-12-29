/** What the bot does by itself from time to time. */

/** A problem that stays is said once, and again only after it changes or goes away. */
export function createQuietWarn(warn) {
  const last = new Map()
  return {
    problem(key, message) {
      if (last.get(key) === message) return
      last.set(key, message)
      warn(`${key}: ${message}`)
    },
    fine: (key) => void last.delete(key)
  }
}

export const ROUND_MINUTES = 5

/** `tasks`: pairs of a name and what to do. One that fails does not stop the others, and is tried in the next round. */
export function createRounds({ tasks, warn = console.warn, minutes = ROUND_MINUTES }) {
  const voice = createQuietWarn(warn)
  let isStopped = false
  let timer
  let current

  async function poll() {
    for (const [name, task] of tasks) {
      if (isStopped) return
      try {
        await task()
        voice.fine(name)
      } catch (error) {
        voice.problem(name, error?.message ?? String(error))
      }
    }
  }

  return {
    poll,
    start() {
      const next = async () => {
        current = poll()
        await current
        if (!isStopped) timer = setTimeout(next, minutes * 60_000)
      }
      void next()
    },
    async stop() {
      isStopped = true
      clearTimeout(timer)
      await current
    }
  }
}
