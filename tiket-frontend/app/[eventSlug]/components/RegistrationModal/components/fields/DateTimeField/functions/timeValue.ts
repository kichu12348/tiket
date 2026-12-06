/** Time-only answers are stored as "HH:mm"; TimePicker works with a full ISO date. */
export const DEFAULT_TIME = "09:00";

export function timeToIso(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  const date = new Date();
  date.setHours(hours ?? 0, minutes ?? 0, 0, 0);
  return date.toISOString();
}

export function isoToTime(iso: string) {
  const date = new Date(iso);
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}