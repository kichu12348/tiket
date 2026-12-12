import { describe, expect, test } from "bun:test";
import {
  compileEmailJsonToHtml,
  compileEmailTemplate,
  compileHtmlBody,
  extractVariables,
  renderCompiled,
} from "../src";
import type { EmailDocumentJSON, InterpolationData } from "../src";

const document: EmailDocumentJSON = {
  version: 1,
  doc: {
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { level: 2 },
        content: [{ type: "text", text: "You're confirmed for {{event.title}}!" }],
      },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Hi {{attendee.name}}, your answer: {{form.Company Name}}" },
        ],
      },
      {
        type: "paragraph",
        content: [{ type: "text", text: "{{ticket.qrCodeUrl}}" }],
      },
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: "open",
            marks: [{ type: "link", attrs: { href: "{{event.url}}/tickets" } }],
          },
        ],
      },
      {
        type: "buttonBlock",
        attrs: { href: "{{event.infoUrl}}" },
        content: [{ type: "text", text: "View" }],
      },
      {
        type: "imageBlock",
        attrs: { src: "{{event.url}}/cover.png", href: "{{event.passUrl}}" },
      },
    ],
  },
};

const data: InterpolationData = {
  event: {
    title: "Bun Conf",
    url: "https://tiket.test/bun-conf",
    infoUrl: "https://tiket.test/bun-conf/info",
    passUrl: "https://tiket.test/passes/t1",
  },
  attendee: { name: "Asha" },
  ticket: { qrCode: "TKT-1", qrCodeUrl: "https://quickchart.io/qr?text=TKT-1" },
  form: { "Company Name": "Acme" },
};

const vars: Record<string, string> = {
  "event.title": "Bun Conf",
  "event.url": "https://tiket.test/bun-conf",
  "event.infoUrl": "https://tiket.test/bun-conf/info",
  "event.passUrl": "https://tiket.test/passes/t1",
  "attendee.name": "Asha",
  "ticket.qrCodeUrl": "https://quickchart.io/qr?text=TKT-1",
  "form.Company Name": "Acme",
};

describe("compileEmailTemplate", () => {
  test("keeps tokens in the html and lists each variable once", () => {
    const compiled = compileEmailTemplate(document);
    expect(compiled.html).toContain("{{event.title}}");
    expect(compiled.html).toContain("{{attendee.name}}");
    expect(compiled.variables).toEqual([
      "attendee.name",
      "event.infoUrl",
      "event.passUrl",
      "event.title",
      "event.url",
      "form.Company Name",
      "ticket.qrCodeUrl",
    ]);
  });

  test("keeps the QR token as a placeholder instead of the sample image", () => {
    const { html } = compileEmailTemplate(document);
    expect(html).toContain('<img src="{{ticket.qrCodeUrl|url}}"');
    expect(html).not.toContain("TKT-884920-XYZ");
  });

  test("marks a token that starts an href or src as a url", () => {
    const { html } = compileEmailTemplate(document);
    expect(html).toContain('href="{{event.url|url}}/tickets"');
    expect(html).toContain('href="{{event.infoUrl|url}}"');
    expect(html).toContain('src="{{event.url|url}}/cover.png"');
    expect(html).toContain('href="{{event.passUrl|url}}"');
  });

  test("renders the same html as compiling with data and values free of markup", () => {
    const rendered = renderCompiled(compileEmailTemplate(document), vars);
    expect(rendered).toBe(compileEmailJsonToHtml(document, data));
  });

  test("does not change what compileEmailJsonToHtml returns without data", () => {
    const html = compileEmailJsonToHtml(document);
    expect(html).toContain("TKT-884920-XYZ");
    expect(html).toContain("{{event.title}}");
  });
});

describe("compileHtmlBody", () => {
  test("marks url attributes and turns a bare QR token into the image", () => {
    const compiled = compileHtmlBody(
      '<p>Hi {{attendee.name}}</p><a href="{{event.infoUrl}}">Info</a>{{ticket.qrCodeUrl}}',
    );
    expect(compiled.html).toContain('href="{{event.infoUrl|url}}"');
    expect(compiled.html).toContain('<img src="{{ticket.qrCodeUrl|url}}"');
    expect(compiled.variables).toEqual([
      "attendee.name",
      "event.infoUrl",
      "ticket.qrCodeUrl",
    ]);
  });

  test("a src that holds the QR token is not turned into a nested image", () => {
    const compiled = compileHtmlBody('<img src="{{ticket.qrCodeUrl}}" />');
    expect(compiled.html).toBe('<img src="{{ticket.qrCodeUrl|url}}" />');
  });
});

describe("extractVariables", () => {
  test("trims names, drops the url marker and sorts", () => {
    expect(
      extractVariables("{{ b }} {{a|url}} {{b}} {{ form.Full Name }}"),
    ).toEqual(["a", "b", "form.Full Name"]);
  });

  test("returns an empty list when there are no tokens", () => {
    expect(extractVariables("<p>Hello</p>")).toEqual([]);
  });
});

describe("renderCompiled", () => {
  test("escapes markup and quotes in values", () => {
    const html = renderCompiled(
      { html: '<p title="{{a}}">{{b}}</p>', variables: ["a", "b"] },
      { a: '" onmouseover="x', b: "<script>alert(1)</script>" },
    );
    expect(html).toBe(
      '<p title="&quot; onmouseover=&quot;x">&lt;script&gt;alert(1)&lt;/script&gt;</p>',
    );
  });

  test("replaces a url token that is not http, https or mailto with #", () => {
    const compiled = { html: '<a href="{{u|url}}">x</a>', variables: ["u"] };
    expect(renderCompiled(compiled, { u: "javascript:alert(1)" })).toBe(
      '<a href="#">x</a>',
    );
    expect(renderCompiled(compiled, { u: "data:text/html;base64,AAAA" })).toBe(
      '<a href="#">x</a>',
    );
    expect(renderCompiled(compiled, { u: "" })).toBe('<a href="#">x</a>');
    expect(renderCompiled(compiled, {})).toBe('<a href="#">x</a>');
  });

  test("keeps http, https and mailto url values and escapes their query", () => {
    const compiled = { html: '<a href="{{u|url}}">x</a>', variables: ["u"] };
    expect(renderCompiled(compiled, { u: "https://a.test/?x=1&y=2" })).toBe(
      '<a href="https://a.test/?x=1&amp;y=2">x</a>',
    );
    expect(renderCompiled(compiled, { u: "mailto:a@b.test" })).toBe(
      '<a href="mailto:a@b.test">x</a>',
    );
  });

  test("renders a missing variable as an empty string", () => {
    expect(renderCompiled({ html: "<p>[{{missing}}]</p>", variables: ["missing"] }, {})).toBe(
      "<p>[]</p>",
    );
  });

  test("ignores names that exist on Object.prototype", () => {
    expect(
      renderCompiled({ html: "<p>{{constructor}}</p>", variables: ["constructor"] }, {}),
    ).toBe("<p></p>");
  });

  test("does not scan a replaced value for more tokens", () => {
    expect(
      renderCompiled({ html: "<p>{{a}}</p>", variables: ["a", "b"] }, { a: "{{b}}", b: "secret" }),
    ).toBe("<p>{{b}}</p>");
  });
});
