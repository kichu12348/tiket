export const MAX_VISIBLE_HOSTS = 3;

export function formatHostNames(names: string[]) {
  const shown = names.slice(0, MAX_VISIBLE_HOSTS);
  const extra = names.length - shown.length;
  if (extra > 0) {
    return `${shown.join(", ")} & ${extra} ${extra === 1 ? "other" : "others"}`;
  }
  if (shown.length <= 1) return shown.join("");
  return `${shown.slice(0, -1).join(", ")} & ${shown[shown.length - 1]}`;
}