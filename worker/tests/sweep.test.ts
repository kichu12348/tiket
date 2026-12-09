import { describe, expect, test } from 'bun:test'
import worker from '../src/index'
import { triggerSweep, type Fetcher, type SweepEnv } from '../src/sweep'

const env: SweepEnv = {
  SWEEP_URL: 'https://api.example.com/api/internal/sweep',
  CRON_SECRET: 'cron-secret'
}
const noPause = async () => {}

function recordingFetcher(...results: (number | Error)[]) {
  const calls: { url: string; init: RequestInit }[] = []
  const fetcher: Fetcher = async (url, init) => {
    calls.push({ url, init })
    const next = results[Math.min(calls.length - 1, results.length - 1)]!
    if (next instanceof Error) throw next
    return new Response(null, { status: next })
  }
  return { fetcher, calls }
}

describe('triggerSweep', () => {
  test('sends one POST with the bearer secret', async () => {
    const { fetcher, calls } = recordingFetcher(202)
    expect(await triggerSweep(env, fetcher, noPause)).toBe(202)
    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe(env.SWEEP_URL)
    expect(calls[0]!.init.method).toBe('POST')
    expect(calls[0]!.init.headers).toEqual({ Authorization: 'Bearer cron-secret' })
  })

  test('treats 409 (sweep already running) as success', async () => {
    const { fetcher, calls } = recordingFetcher(409)
    expect(await triggerSweep(env, fetcher, noPause)).toBe(409)
    expect(calls).toHaveLength(1)
  })

  test('retries once after a server error, then succeeds', async () => {
    const { fetcher, calls } = recordingFetcher(502, 202)
    expect(await triggerSweep(env, fetcher, noPause)).toBe(202)
    expect(calls).toHaveLength(2)
  })

  test('retries once after a network error, then gives up', async () => {
    const { fetcher, calls } = recordingFetcher(new Error('network down'))
    await expect(triggerSweep(env, fetcher, noPause)).rejects.toThrow('network down')
    expect(calls).toHaveLength(2)
  })

  test('does not retry a rejected request', async () => {
    const { fetcher, calls } = recordingFetcher(401)
    await expect(triggerSweep(env, fetcher, noPause)).rejects.toThrow('401')
    expect(calls).toHaveLength(1)
  })
})

describe('worker', () => {
  test('the scheduled handler hands the request to waitUntil', async () => {
    const original = globalThis.fetch
    const urls: string[] = []
    globalThis.fetch = (async (url: string | URL | Request) => {
      urls.push(String(url))
      return new Response(null, { status: 202 })
    }) as unknown as typeof fetch
    try {
      const pending: Promise<unknown>[] = []
      await worker.scheduled(
        {} as ScheduledController,
        env as Env,
        { waitUntil: (promise: Promise<unknown>) => void pending.push(promise) } as ExecutionContext
      )
      expect(pending).toHaveLength(1)
      await Promise.all(pending)
      expect(urls).toEqual([env.SWEEP_URL])
    } finally {
      globalThis.fetch = original
    }
  })

  test('GET / answers so the worker is easy to recognise', async () => {
    const response = await worker.fetch(new Request('http://localhost/'), env as Env, {} as ExecutionContext)
    expect(await response.text()).toBe('tiket sweep cron')
  })
})
