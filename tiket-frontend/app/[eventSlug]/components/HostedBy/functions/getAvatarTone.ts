export const AVATAR_TONE_COUNT = 8;

/** Stable pseudo-random index so a host keeps one colour across server and client renders. */
export function getAvatarTone(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return hash % AVATAR_TONE_COUNT;
}