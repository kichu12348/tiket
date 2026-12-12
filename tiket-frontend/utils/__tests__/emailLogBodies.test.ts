import { describe, expect, test } from "bun:test";
import type { CompiledEmail, EmailLogItem } from "@/types/email";
import { attachLogBodies } from "../emailLogBodies";

function log(id: string, bodyId: string | null): EmailLogItem {
  return {
    id,
    eventId: "evt-1",
    templateId: null,
    recipientEmail: `${id}@example.com`,
    recipientName: null,
    subject: "Hello",
    bodyId,
    status: "sent",
    errorMessage: null,
    sentAt: "2026-11-01T10:00:00.000Z",
  };
}

const bodies: Record<string, CompiledEmail> = {
  a: { html: "<p>A</p>", variables: [] },
  b: { html: "<p>B</p>", variables: [] },
};

describe("attachLogBodies", () => {
  test("gives each log the body its id points at", () => {
    const result = attachLogBodies([log("1", "a"), log("2", "b")], bodies);
    expect(result[0]?.body).toEqual(bodies.a);
    expect(result[1]?.body).toEqual(bodies.b);
  });

  test("logs that share a body share one object", () => {
    const result = attachLogBodies([log("1", "a"), log("2", "a")], bodies);
    expect(result[0]?.body).toBe(result[1]?.body);
  });

  test("a log with no body id, or an unknown one, is left as it is", () => {
    const logs = [log("1", null), log("2", "missing")];
    const result = attachLogBodies(logs, bodies);
    expect(result[0]).toBe(logs[0]);
    expect(result[1]).toBe(logs[1]);
  });

  test("without a bodies map the logs come back unchanged", () => {
    const logs = [log("1", "a")];
    expect(attachLogBodies(logs, undefined)).toBe(logs);
  });
});
