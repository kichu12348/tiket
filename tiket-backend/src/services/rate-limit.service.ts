import { HttpError } from "../utils/errors";
import { getRedisClient } from "../utils/redis";

const REDIS_TIMEOUT_MS = 1000;

/**
 * Fixed-window counter per key. Throws 429 once `limit` is passed. If Redis is
 * unavailable it lets the request through: a limiter outage must not take
 * registrations down.
 */
export async function assertRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
  message = "Too many attempts. Please try again in a few minutes.",
): Promise<void> {
  let count = 0;
  try {
    const redis = getRedisClient();
    count = await Promise.race([
      (async () => {
        const next = Number(await redis.send("INCR", [key]));
        if (next === 1) await redis.send("EXPIRE", [key, String(windowSeconds)]);
        return next;
      })(),
      new Promise<number>((_, reject) =>
        setTimeout(() => reject(new Error("redis timeout")), REDIS_TIMEOUT_MS),
      ),
    ]);
  } catch {
    return;
  }
  if (count > limit) throw new HttpError(429, message);
}
