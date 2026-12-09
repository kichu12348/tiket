import { getRedisClient } from "../utils/redis";

const VERSION_TTL_SECONDS = 30 * 24 * 60 * 60;

const versionKey = (eventId: string) => `tiket:ver:${eventId}`;

/**
 * Increments the change counter clients compare to decide whether to refetch.
 * Returns 0 when Redis is unavailable, which clients treat as "something changed".
 */
export async function bumpVersion(eventId: string): Promise<number> {
  try {
    const redis = getRedisClient();
    const key = versionKey(eventId);
    const value = await redis.incr(key);
    await redis.expire(key, VERSION_TTL_SECONDS);
    return value;
  } catch {
    return 0;
  }
}

/** Reads the current counter. A missing key or an unavailable Redis reads as 0. */
export async function getVersion(eventId: string): Promise<number> {
  try {
    const raw = await getRedisClient().get(versionKey(eventId));
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}
