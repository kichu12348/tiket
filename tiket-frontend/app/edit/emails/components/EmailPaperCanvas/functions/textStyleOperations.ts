import type { Editor } from "@tiptap/core";
import type { StyleObject } from "@/types/email";

/**
 * Merges a patch into a text style object. A null, undefined or empty-string
 * value in the patch removes that key. The input object is never mutated.
 */
export function applyStylePatch(
  style: StyleObject | undefined,
  patch: StyleObject,
): StyleObject {
  const next: StyleObject = { ...(style ?? {}) };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null || value === undefined || value === "") {
      delete next[key];
    } else {
      next[key] = value;
    }
  }
  return next;
}

/**
 * Reads the inline text style (color, fontWeight, fontSize, fontFamily, ...)
 * of the current selection. The `textStyle` mark stores all of it in one
 * `style` object.
 */
export function getActiveTextStyle(editor: Editor | null): StyleObject {
  if (!editor || editor.isDestroyed) return {};
  const style = editor.getAttributes("textStyle").style;
  return style && typeof style === "object" && !Array.isArray(style)
    ? (style as StyleObject)
    : {};
}
