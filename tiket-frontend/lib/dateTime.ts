const toMinute = (value: Date | string): number =>
  Math.floor(new Date(value).getTime() / 60000);

/** True when `a` is strictly earlier than `b`, ignoring seconds. */
export function isBeforeMinute(a: Date | string, b: Date | string): boolean {
  return toMinute(a) < toMinute(b);
}

/** Returns `value`, or `min` when `value` is earlier than it (to the minute). */
export function clampToMin(value: string, min: string): string {
  return isBeforeMinute(value, min) ? min : value;
}
