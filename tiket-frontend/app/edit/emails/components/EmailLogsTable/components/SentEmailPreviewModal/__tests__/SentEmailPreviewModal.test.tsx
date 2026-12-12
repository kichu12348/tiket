import { describe, expect, test } from "bun:test";
import React from "react";
// Bridge duplicate React instances between root @testing-library/react and frontend node_modules/react
try {
  const rFrontend = require("react");
  const rTesting = require(
    require.resolve("react", {
      paths: [require.resolve("@testing-library/react")],
    }),
  );
  const i1 =
    rFrontend.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const i2 =
    rTesting.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  if (i1 && i2 && i1 !== i2) {
    Object.defineProperty(i1, "H", {
      get() {
        return i2.H;
      },
      set(v) {
        i2.H = v;
      },
    });
    Object.defineProperty(i1, "A", {
      get() {
        return i2.A;
      },
      set(v) {
        i2.A = v;
      },
    });
  }
} catch {
  // Ignore if already unified
}
import { render, screen } from "@testing-library/react";
import type { EmailLog } from "@/types/email";
import SentEmailPreviewModal from "../index";
import { renderLogHtml } from "../functions/renderLogHtml";

function makeLog(overrides: Partial<EmailLog> = {}): EmailLog {
  return {
    id: "log-1",
    eventId: "evt-1",
    templateId: null,
    templateType: "confirmation",
    recipientEmail: "alice@example.com",
    recipientName: "Alice",
    subject: "Your ticket",
    bodyId: "body-1",
    vars: { "attendee.name": "Alice", "event.infoUrl": "https://tiket.test/e/info" },
    body: {
      html: '<p>Hi {{attendee.name}}</p><a href="{{event.infoUrl|url}}">Open</a>',
      variables: ["attendee.name", "event.infoUrl"],
    },
    status: "sent",
    errorMessage: null,
    sentAt: "2026-11-01T10:00:00.000Z",
    ...overrides,
  };
}

describe("renderLogHtml", () => {
  test("fills the stored body with the values the email was sent with", () => {
    const html = renderLogHtml(makeLog());
    expect(html).toContain("<p>Hi Alice</p>");
    expect(html).toContain('href="https://tiket.test/e/info"');
    expect(html).not.toContain("{{");
  });

  test("a value with markup is shown as text, not run", () => {
    const html = renderLogHtml(
      makeLog({ vars: { "attendee.name": "<script>alert(1)</script>" } }),
    );
    expect(html).not.toContain("<script");
    expect(html).toContain("&lt;script&gt;");
  });

  test("a link value that is not http, https or mailto becomes #", () => {
    const html = renderLogHtml(
      makeLog({ vars: { "attendee.name": "A", "event.infoUrl": "javascript:alert(1)" } }),
    );
    expect(html).not.toContain("javascript:");
    expect(html).toContain('href="#"');
  });

  test("a missing value renders empty", () => {
    expect(renderLogHtml(makeLog({ vars: {} }))).toContain("<p>Hi </p>");
    expect(renderLogHtml(makeLog({ vars: undefined }))).toContain("<p>Hi </p>");
  });

  test("a log with no stored body shows its subject", () => {
    expect(renderLogHtml(makeLog({ body: undefined, bodyId: null }))).toBe(
      "Your ticket",
    );
  });
});

describe("SentEmailPreviewModal", () => {
  test("shows the filled email in a sandboxed frame", () => {
    render(<SentEmailPreviewModal log={makeLog()} onClose={() => {}} />);
    const frame = screen.getByTitle("Sent Email Preview");
    expect(frame.getAttribute("srcdoc")).toContain("<p>Hi Alice</p>");
    expect(frame.getAttribute("sandbox")).toBe("allow-same-origin");
  });

  test("renders nothing without a log", () => {
    render(<SentEmailPreviewModal log={null} onClose={() => {}} />);
    expect(screen.queryByTitle("Sent Email Preview")).toBeNull();
  });
});
