const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/** "Signed in 3 days ago", "Signed in yesterday", "Signed in just now". */
export function formatSignedIn(iso: string, now: number = Date.now()): string {
  const started = Date.parse(iso);
  if (!Number.isFinite(started)) return "";
  const seconds = Math.max(0, Math.round((now - started) / 1000));
  if (seconds < 60) return "Signed in just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `Signed in ${rtf.format(-minutes, "minute")}`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Signed in ${rtf.format(-hours, "hour")}`;
  const days = Math.floor(hours / 24);
  return `Signed in ${rtf.format(-days, "day")}`;
}
