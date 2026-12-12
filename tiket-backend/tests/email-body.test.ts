import { describe, expect, test } from "bun:test";
import { compileEmailTemplate, renderCompiled } from "@tiket/email-compiler";
import type { CompiledEmail, EmailDocumentJSON } from "@tiket/email-compiler";
import {
  compileTemplateBody,
  ensureTemplateBody,
  finalizeCompiledBody,
  pickVariables,
  storeCompiledBody,
  storeTemplateBody,
} from "../src/services/email-body.service";
import { emailBodies, emailTemplates } from "../src/db/schema";
import type { Database } from "../src/db/types";

const document: EmailDocumentJSON = {
  version: 1,
  doc: {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Hi {{attendee.name}}, your answer: {{form.Company Name}}" },
        ],
      },
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: "details",
            marks: [{ type: "link", attrs: { href: "{{event.infoUrl}}" } }],
          },
        ],
      },
      { type: "paragraph", content: [{ type: "text", text: "{{ticket.qrCodeUrl}}" }] },
      {
        type: "buttonBlock",
        attrs: { href: "{{event.passUrl}}" },
        content: [{ type: "text", text: "Pass" }],
      },
      { type: "imageBlock", attrs: { src: "{{event.url}}/cover.png", alt: "cover" } },
    ],
  },
};

/** Stands in for the database: bodies are kept by hash and the second identical insert conflicts. */
function fakeExecutor() {
  const rows = new Map<string, { id: string; content: CompiledEmail }>();
  const templateUpdates: Record<string, unknown>[] = [];
  const executor = {
    insert: (table: unknown) => ({
      values: (value: { hash: string; content: CompiledEmail }) => ({
        onConflictDoNothing: () => ({
          returning: async () => {
            if (table !== emailBodies || rows.has(value.hash)) return [];
            const id = `body-${rows.size + 1}`;
            rows.set(value.hash, { id, content: value.content });
            return [{ id }];
          },
        }),
      }),
    }),
    select: () => ({
      from: () => ({
        // The only selects by hash happen after a conflict, so any row's id will do for one body.
        where: async () => [...rows.values()].slice(-1).map((row) => ({ id: row.id, content: row.content })),
      }),
    }),
    update: (table: unknown) => ({
      set: (values: Record<string, unknown>) => ({
        where: async () => {
          if (table === emailTemplates) templateUpdates.push(values);
        },
      }),
    }),
  } as unknown as Database;
  return { executor, rows, templateUpdates };
}

describe("compiled bodies are cleaned once and keep their tokens", () => {
  test("the sanitizer keeps {{name}} and {{name|url}} in text, links, buttons and images", () => {
    const body = finalizeCompiledBody(compileEmailTemplate(document));
    expect(body.html).toContain("{{attendee.name}}");
    expect(body.html).toContain("{{form.Company Name}}");
    expect(body.html).toContain('href="{{event.infoUrl|url}}"');
    expect(body.html).toContain('href="{{event.passUrl|url}}"');
    expect(body.html).toContain('src="{{event.url|url}}/cover.png"');
    expect(body.html).toContain('src="{{ticket.qrCodeUrl|url}}"');
    expect(body.variables).toEqual([
      "attendee.name",
      "event.infoUrl",
      "event.passUrl",
      "event.url",
      "form.Company Name",
      "ticket.qrCodeUrl",
    ]);
  });

  test("markup in the stored html is removed, but a value with markup is only escaped", () => {
    const body = finalizeCompiledBody({
      html: '<p>{{name}}</p><script>alert(1)</script><a href="javascript:alert(1)">x</a>',
      variables: ["name"],
    });
    expect(body.html).not.toContain("<script");
    expect(body.html).not.toContain("javascript:");
    expect(renderCompiled(body, { name: "<script>alert(2)</script>" })).toContain(
      "&lt;script&gt;alert(2)&lt;/script&gt;",
    );
  });

  test("a URL value that is not http, https or mailto cannot reach an href", () => {
    const body = finalizeCompiledBody(compileEmailTemplate(document));
    const html = renderCompiled(body, {
      "event.infoUrl": "javascript:alert(1)",
      "event.passUrl": "https://tiket.test/passes/1",
    });
    expect(html).not.toContain("javascript:");
    expect(html).toContain('href="#"');
    expect(html).toContain('href="https://tiket.test/passes/1"');
  });
});

describe("storeCompiledBody", () => {
  test("the same body is stored once", async () => {
    const { executor, rows } = fakeExecutor();
    const first = await storeCompiledBody(executor, compileEmailTemplate(document));
    const second = await storeCompiledBody(executor, compileEmailTemplate(document));
    expect(second.id).toBe(first.id);
    expect(rows.size).toBe(1);
  });

  test("an edited template gets a new row and the old one is untouched", async () => {
    const { executor, rows } = fakeExecutor();
    const before = await storeTemplateBody(executor, document);
    const edited: EmailDocumentJSON = {
      ...document,
      doc: {
        ...document.doc,
        content: [
          { type: "paragraph", content: [{ type: "text", text: "A new first line {{attendee.name}}" }] },
          ...(document.doc.content ?? []),
        ],
      },
    };
    const after = await storeTemplateBody(executor, edited);
    expect(after).not.toBe(before);
    expect(rows.size).toBe(2);
    const stored = [...rows.values()].find((row) => row.id === before);
    expect(stored?.content.html).not.toContain("A new first line");
  });
});

describe("ensureTemplateBody", () => {
  test("a template without a body id is compiled once and the id is saved on it", async () => {
    const { executor, rows, templateUpdates } = fakeExecutor();
    const stored = await ensureTemplateBody(
      executor,
      { id: "tmpl-1", body: "<p>Hi {{attendee.name}}</p>", bodyId: null },
      "<p>fallback</p>",
    );
    expect(rows.size).toBe(1);
    expect(stored.content.variables).toEqual(["attendee.name"]);
    expect(templateUpdates).toEqual([{ bodyId: stored.id }]);
  });

  test("a template that already has a body id reads it back and saves nothing", async () => {
    const { executor, templateUpdates } = fakeExecutor();
    const first = await storeCompiledBody(executor, { html: "<p>Hi</p>", variables: [] });
    const stored = await ensureTemplateBody(
      executor,
      { id: "tmpl-1", body: document, bodyId: first.id },
      "<p>fallback</p>",
    );
    expect(stored.id).toBe(first.id);
    expect(templateUpdates).toEqual([]);
  });
});

describe("compileTemplateBody", () => {
  test("an editor document is compiled, a string is treated as html, an empty body falls back", () => {
    expect(compileTemplateBody(document, "").variables).toContain("attendee.name");
    expect(compileTemplateBody("<p>Hi {{a}}</p>", "").variables).toEqual(["a"]);
    expect(compileTemplateBody(null, "<p>Fallback {{b}}</p>").variables).toEqual(["b"]);
    expect(compileTemplateBody("", "<p>Fallback</p>").html).toBe("<p>Fallback</p>");
  });
});

describe("pickVariables", () => {
  test("keeps only the listed names, including form answers with spaces", () => {
    const vars = pickVariables(["attendee.name", "form.Company Name", "missing"], {
      attendee: { name: "Asha", email: "asha@example.test" },
      event: { title: "Conf" },
      form: { "Company Name": "Acme", Role: "Dev" },
    });
    expect(vars).toEqual({ "attendee.name": "Asha", "form.Company Name": "Acme" });
  });

  test("returns nothing when no data is given", () => {
    expect(pickVariables(["attendee.name"])).toEqual({});
  });
});
