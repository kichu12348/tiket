import type { Editor } from "@tiptap/core";

export function setEditorFontWeight(editor: Editor | null, val: string): void {
  if (!editor) return;
  editor
    .chain()
    .focus()
    .unsetMark("bold")
    .updateTextStyle({ fontWeight: val === "400" || !val ? null : val })
    .run();
}
