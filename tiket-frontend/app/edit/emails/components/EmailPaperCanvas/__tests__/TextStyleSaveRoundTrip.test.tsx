import { describe, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
try {
  GlobalRegistrator.register();
} catch {
  // Already registered
}
import { renderHook, waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import type {
  EmailDocumentJSON,
  EmailNodeJSON,
  EmailTemplate,
  StyleObject,
} from "@/types/email";
import { useEmailEditor } from "../hooks/useEmailEditor";
import { buildEmailSavePayload } from "../functions/saveDocument";
import { getActiveTextStyle } from "../functions/textStyleOperations";

function makeTemplate(body: EmailDocumentJSON): EmailTemplate {
  return {
    id: "tpl-1",
    eventId: "evt-1",
    name: "Welcome",
    type: "custom",
    subject: "Hi",
    body,
    isActive: true,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

const PARAGRAPH_DOC: EmailDocumentJSON = {
  version: 1,
  doc: {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "Hello world again" }],
      },
    ],
  },
};

async function mountEditor(template: EmailTemplate): Promise<Editor> {
  const { result } = renderHook(() => useEmailEditor(template));
  await waitFor(() => expect(result.current.editor).not.toBeNull());
  return result.current.editor as Editor;
}

/** Text runs of the first paragraph as [text, textStyle style] pairs. */
function runsOf(json: EmailNodeJSON): Array<[string, StyleObject | undefined]> {
  const paragraph = json.content?.[0];
  return (paragraph?.content ?? []).map((run) => {
    const mark = run.marks?.find((m) => m.type === "textStyle");
    return [run.text ?? "", mark?.attrs?.style as StyleObject | undefined];
  });
}

describe("textStyle survives save and reload", () => {
  test("color, weight and size are kept after the saved body is loaded back", async () => {
    const template = makeTemplate(PARAGRAPH_DOC);
    const editor = await mountEditor(template);

    // "Hello" is positions 1..6
    editor.chain().setTextSelection({ from: 1, to: 6 }).run();
    editor
      .chain()
      .updateTextStyle({ color: "#ff0000", fontWeight: "700", fontSize: "24px" })
      .run();

    const saved = buildEmailSavePayload({
      name: template.name,
      subject: template.subject,
      isActive: true,
      editor,
      template,
    }).body as EmailDocumentJSON;

    const reloaded = await mountEditor(makeTemplate(saved));

    expect(runsOf(reloaded.getJSON() as EmailNodeJSON)[0]).toEqual([
      "Hello",
      { color: "#ff0000", fontWeight: "700", fontSize: "24px" },
    ]);
    reloaded.commands.setTextSelection(3);
    expect(getActiveTextStyle(reloaded)).toEqual({
      color: "#ff0000",
      fontWeight: "700",
      fontSize: "24px",
    });
  });

  test("separate runs in one paragraph keep their own styles", async () => {
    const template = makeTemplate(PARAGRAPH_DOC);
    const editor = await mountEditor(template);

    editor.chain().setTextSelection({ from: 1, to: 6 }).run();
    editor.chain().updateTextStyle({ color: "#ff0000" }).run();
    editor.chain().setTextSelection({ from: 7, to: 12 }).run();
    editor
      .chain()
      .updateTextStyle({ color: "#0000ff", fontWeight: "700" })
      .run();

    const saved = buildEmailSavePayload({
      name: template.name,
      subject: template.subject,
      isActive: true,
      editor,
      template,
    }).body as EmailDocumentJSON;
    const reloaded = await mountEditor(makeTemplate(saved));

    expect(runsOf(reloaded.getJSON() as EmailNodeJSON)).toEqual([
      ["Hello", { color: "#ff0000" }],
      [" ", undefined],
      ["world", { color: "#0000ff", fontWeight: "700" }],
      [" again", undefined],
    ]);
  });

  test("changing one property over several runs keeps each run's other styles", async () => {
    const template = makeTemplate(PARAGRAPH_DOC);
    const editor = await mountEditor(template);

    editor.chain().setTextSelection({ from: 1, to: 6 }).run();
    editor.chain().updateTextStyle({ color: "#ff0000" }).run();
    editor.chain().setTextSelection({ from: 7, to: 12 }).run();
    editor.chain().updateTextStyle({ color: "#0000ff" }).run();

    // Select everything and only change the font size.
    editor.chain().setTextSelection({ from: 1, to: 18 }).run();
    editor.chain().updateTextStyle({ fontSize: "20px" }).run();

    const runs = runsOf(editor.getJSON() as EmailNodeJSON);
    expect(runs[0]).toEqual(["Hello", { color: "#ff0000", fontSize: "20px" }]);
    expect(runs[2]).toEqual(["world", { color: "#0000ff", fontSize: "20px" }]);
    expect(runs[1]?.[1]).toEqual({ fontSize: "20px" });
  });

  test("clearing the last style key removes the mark from that run", async () => {
    const template = makeTemplate(PARAGRAPH_DOC);
    const editor = await mountEditor(template);

    editor.chain().setTextSelection({ from: 1, to: 6 }).run();
    editor.chain().updateTextStyle({ color: "#ff0000" }).run();
    editor.chain().updateTextStyle({ color: null }).run();

    expect(runsOf(editor.getJSON() as EmailNodeJSON)).toEqual([
      ["Hello world again", undefined],
    ]);
  });

  test("legacy flat textStyle attrs in a saved body are migrated on load", async () => {
    const legacy: EmailDocumentJSON = {
      version: 1,
      doc: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              {
                type: "text",
                text: "Old",
                marks: [
                  {
                    type: "textStyle",
                    attrs: { color: "#00aa00", fontWeight: "600" },
                  },
                ],
              },
            ],
          },
        ],
      },
    };
    const editor = await mountEditor(makeTemplate(legacy));

    expect(runsOf(editor.getJSON() as EmailNodeJSON)[0]).toEqual([
      "Old",
      { color: "#00aa00", fontWeight: "600" },
    ]);
  });
});
