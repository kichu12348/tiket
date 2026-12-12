import { getRedisClient } from "../utils/redis";
import type { CompiledLimit, CompiledProvider } from "./define";

/** The part of Bun's RedisClient the counters use. */
export interface RedisCommands {
  send(command: string, args: string[]): Promise<unknown>;
}

export interface MailQuota {
  /**
   * Takes one message from every window of the provider. Returns false, and
   * changes nothing, when any window is already full. If Redis cannot be
   * reached it returns true: counting is an estimate, and a provider that is
   * really full says so when it rejects the send.
   */
  reserve(provider: CompiledProvider, now: Date): Promise<boolean>;
  /** Gives the message back after a send that sent nothing. */
  refund(provider: CompiledProvider, now: Date): Promise<void>;
  /** Fills the provider's shortest window after the provider said it is full. */
  markExhausted(provider: CompiledProvider, now: Date): Promise<void>;
}

const REDIS_TIMEOUT_MS = 1000;
const TTL_MARGIN_SECONDS = 24 * 60 * 60;

// KEYS: one counter per window. ARGV: the max of each, then the TTL of each.
const RESERVE_LUA = `
local n = #KEYS
for i = 1, n do
  local current = tonumber(redis.call('GET', KEYS[i]) or '0')
  if current >= tonumber(ARGV[i]) then return 0 end
end
for i = 1, n do
  local value = redis.call('INCR', KEYS[i])
  if value == 1 then redis.call('EXPIRE', KEYS[i], tonumber(ARGV[n + i])) end
end
return 1
`;

const REFUND_LUA = `
for i = 1, #KEYS do
  local current = tonumber(redis.call('GET', KEYS[i]) or '0')
  if current > 0 then redis.call('DECR', KEYS[i]) end
end
return 1
`;

const FILL_LUA = `
redis.call('SET', KEYS[1], ARGV[1], 'EX', tonumber(ARGV[2]))
return 1
`;

function counterKey(provider: CompiledProvider, entry: CompiledLimit, now: Date) {
  return `mailquota:${provider.id}:${entry.limit.per}:${entry.windowKey(now)}`;
}

function ttlSeconds(entry: CompiledLimit, now: Date): number {
  const untilReset = Math.ceil((entry.nextReset(now).getTime() - now.getTime()) / 1000);
  return Math.max(untilReset, 1) + TTL_MARGIN_SECONDS;
}

async function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("redis timeout")),
          REDIS_TIMEOUT_MS,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export function createMailQuota(redis: () => RedisCommands): MailQuota {
  const run = (script: string, keys: string[], args: string[]) =>
    withTimeout(
      redis().send("EVAL", [script, String(keys.length), ...keys, ...args]),
    );

  return {
    async reserve(provider, now) {
      if (provider.limits.length === 0) return true;
      const keys = provider.limits.map((entry) => counterKey(provider, entry, now));
      const args = [
        ...provider.limits.map((entry) => String(entry.limit.max)),
        ...provider.limits.map((entry) => String(ttlSeconds(entry, now))),
      ];
      try {
        return Number(await run(RESERVE_LUA, keys, args)) === 1;
      } catch (error) {
        console.warn(
          `[mail] quota counter unavailable for "${provider.id}": ${error instanceof Error ? error.message : "unknown error"}`,
        );
        return true;
      }
    },

    async refund(provider, now) {
      if (provider.limits.length === 0) return;
      const keys = provider.limits.map((entry) => counterKey(provider, entry, now));
      try {
        await run(REFUND_LUA, keys, []);
      } catch {
        // The counter was an estimate. A lost refund only makes it a little high.
      }
    },

    async markExhausted(provider, now) {
      const shortest = provider.limits.find((entry) => entry.limit.per === "day") ?? provider.limits[0];
      if (!shortest) return;
      try {
        await run(
          FILL_LUA,
          [counterKey(provider, shortest, now)],
          [String(shortest.limit.max), String(ttlSeconds(shortest, now))],
        );
      } catch {
        // The next send asks the provider again and gets the same answer.
      }
    },
  };
}

/** The counters on the app's Redis connection. */
export const mailQuota: MailQuota = createMailQuota(() => getRedisClient());
