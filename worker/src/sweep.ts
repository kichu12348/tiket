/** Pieces of `Env` this file needs, so tests can pass plain objects. */
export interface SweepEnv {
  /** Full URL of the backend sweep route, e.g. https://api.example.com/api/internal/sweep */
  SWEEP_URL: string
  /** Shared secret; must equal CRON_SECRET on the backend. */
  CRON_SECRET: string
}

export type Fetcher = (url: string, init: RequestInit) => Promise<Response>

const RETRY_DELAY_MS = 5_000

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Calls the backend sweep route once. The backend answers 202 right away and
 * does the work on its own, so this returns quickly.
 *
 * - 409 means a sweep is already running, which counts as success.
 * - A network error or a 5xx answer is retried once after a short pause.
 * - Anything else (401 wrong secret, 503 secret not set on the backend) throws
 *   without retrying, because trying again cannot fix it.
 */
export async function triggerSweep(
  env: SweepEnv,
  fetcher: Fetcher = fetch,
  pause: (ms: number) => Promise<unknown> = wait
): Promise<number> {
  let lastError: Error | undefined
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) await pause(RETRY_DELAY_MS)
    try {
      const response = await fetcher(env.SWEEP_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.CRON_SECRET}` }
      })
      if (response.ok || response.status === 409) return response.status
      lastError = new Error(`Sweep request failed with status ${response.status}`)
      if (response.status < 500) break
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error))
    }
  }
  throw lastError ?? new Error('Sweep request failed')
}
