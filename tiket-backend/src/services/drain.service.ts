/** What one batch of background work did. */
export interface JobResult {
  /** Rows the batch picked up. */
  processed: number;
  /** Rows that failed and may succeed if retried. */
  failed: number;
}

export interface TimerApi {
  set: (callback: () => void, delayMs: number) => unknown;
  clear: (handle: unknown) => void;
}

const defaultTimers: TimerApi = {
  set: (callback, delayMs) => {
    const handle = setTimeout(callback, delayMs);
    // A pending retry must never keep the process alive.
    handle.unref();
    return handle;
  },
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export interface DrainOptions {
  name: string;
  /** A batch this size or larger means more rows may be waiting. */
  batchSize: number;
  work: () => Promise<JobResult>;
  onError?: (name: string, error: unknown) => void;
  /** Waits before successive retries after failures. The last value repeats. */
  retryDelaysMs?: readonly number[];
  timers?: TimerApi;
}

export interface Drain {
  /** Asks for a run. Triggers that arrive during a run collapse into one more run. */
  trigger: () => void;
  /** Resolves when no run is in progress. */
  idle: () => Promise<void>;
  /** Stops accepting triggers and cancels any pending retry. */
  stop: () => void;
}

const DEFAULT_RETRY_DELAYS_MS = [5_000, 30_000, 120_000] as const;

/**
 * Runs `work` when asked, never twice at once. It keeps going while batches come
 * back full, and retries with a growing delay while rows keep failing. When
 * there is nothing to do it costs nothing, because no timer is left running.
 */
export function createDrain(options: DrainOptions): Drain {
  const timers = options.timers ?? defaultTimers;
  const delays = options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
  let running: Promise<void> | null = null;
  let rerun = false;
  let stopped = false;
  let retryHandle: unknown = null;
  let retryStep = 0;

  const cancelRetry = () => {
    if (retryHandle === null) return;
    timers.clear(retryHandle);
    retryHandle = null;
  };

  const scheduleRetry = () => {
    if (stopped || retryHandle !== null || delays.length === 0) return;
    const delay = delays[Math.min(retryStep, delays.length - 1)]!;
    retryStep += 1;
    retryHandle = timers.set(() => {
      retryHandle = null;
      trigger();
    }, delay);
  };

  const run = async () => {
    let needsRetry = false;
    try {
      do {
        rerun = false;
        let again = true;
        while (again && !stopped) {
          const result = await options.work();
          needsRetry = result.failed > 0;
          // Stop when a full batch made no progress, otherwise failing rows would spin.
          again =
            result.processed >= options.batchSize &&
            result.processed > result.failed;
        }
      } while (rerun && !stopped);
    } catch (error) {
      needsRetry = true;
      options.onError?.(options.name, error);
    }
    if (needsRetry) scheduleRetry();
    else {
      retryStep = 0;
      cancelRetry();
    }
  };

  function trigger() {
    if (stopped) return;
    if (running) {
      rerun = true;
      return;
    }
    running = run().finally(() => {
      running = null;
      // A trigger that landed after the last check must not be lost.
      if (rerun && !stopped) trigger();
    });
  }

  return {
    trigger,
    idle: async () => {
      while (running) await running;
    },
    stop: () => {
      stopped = true;
      cancelRetry();
    },
  };
}

/**
 * Runs `work` until a batch comes back short, makes no progress, or `maxRounds`
 * is reached. Used by the sweep, which has no retry timer of its own.
 */
export async function runToCompletion(
  work: () => Promise<JobResult>,
  batchSize: number,
  maxRounds = 20,
): Promise<JobResult> {
  const total: JobResult = { processed: 0, failed: 0 };
  for (let round = 0; round < maxRounds; round++) {
    const result = await work();
    total.processed += result.processed;
    total.failed += result.failed;
    if (result.processed < batchSize || result.processed <= result.failed)
      break;
  }
  return total;
}
