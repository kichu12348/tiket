const HTML_TAG = /<\/?[a-z][^>]*>/i;

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&nbsp;": " ",
};

/**
 * Descriptions saved by the old rich text editor are HTML. The plain text
 * field would show the tags, so turn them into text with line breaks.
 * Plain text passes through untouched.
 */
export function toPlainText(value: string | null | undefined): string {
  if (!value) return "";
  if (!HTML_TAG.test(value)) return value;

  return value
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (entity) => ENTITIES[entity] ?? entity)
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
