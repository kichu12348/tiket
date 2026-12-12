import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { renderCompiled, type CompiledEmail } from "@tiket/email-compiler";
import { enqueueOrderEmail } from "../src/services/notifications.service";
import {
  compileEmailJsonToHtml,
  DEFAULT_TEMPLATES,
  interpolateTemplate,
} from "../src/utils/emailService";
import { emailBodies } from "../src/db/schema";
import type { Transaction } from "../src/db/types";

const ORIGIN = "https://tiket.test";
const INFO_URL = `${ORIGIN}/future-of-ai/info`;
const PASS_URL = `${ORIGIN}/passes/tkt-1`;

interface Job {
  key: string;
  payload: {
    subject: string;
    bodyId: string;
    vars: Record<string, string>;
    templateType: string;
  };
}

/** Each `where` call resolves to the next queued result, in query order. */
function fakeTx(results: unknown[][]) {
  const queue = [...results];
  const bodies = new Map<string, CompiledEmail>();
  let job: Job | null = null;
  const tx = {
    select: () => ({
      from: () => {
        const builder = {
          innerJoin: () => builder,
          where: () => Promise.resolve(queue.shift() ?? []),
        };
        return builder;
      },
    }),
    insert: (table: unknown) => ({
      values: (value: Job | { hash: string; content: CompiledEmail }) => {
        if (table === emailBodies) {
          const body = value as { hash: string; content: CompiledEmail };
          const id = `body-${bodies.size + 1}`;
          bodies.set(id, body.content);
          return {
            onConflictDoNothing: () => ({
              returning: () => Promise.resolve([{ id }]),
            }),
          };
        }
        job = value as Job;
        return { onConflictDoNothing: () => Promise.resolve() };
      },
    }),
    update: () => ({ set: () => ({ where: () => Promise.resolve() }) }),
  } as unknown as Transaction;
  /** The email the job would send: its stored body with its values filled in. */
  const sentHtml = () => {
    const queued = job;
    const body = queued ? bodies.get(queued.payload.bodyId) : undefined;
    if (!queued || !body) throw new Error("no job was queued");
    return renderCompiled(body, queued.payload.vars);
  };
  return { tx, getJob: () => job, sentHtml };
}

const eventRow = {
  event: {
    id: "evt-1",
    title: "Future of AI",
    slug: "future-of-ai",
    startDate: new Date("2026-11-20T10:00:00Z"),
    endDate: new Date("2026-11-20T18:00:00Z"),
    locationType: "online",
    locationDetails: null,
    organizationId: "org-1",
  },
  user: { name: "Asha", email: "asha@example.test" },
};

const twoTickets = [
  { id: "tkt-1", qrCode: "QR-1", ticketTypeName: "General" },
  { id: "tkt-2", qrCode: "QR-2", ticketTypeName: "General" },
];

function orderQueries(templates: unknown[]) {
  return [
    [eventRow],
    twoTickets,
    [{ fields: [] }],
    [{ responses: [] }],
    [{ name: "AI Org" }],
    templates,
  ];
}

function countOf(haystack: string, needle: string) {
  return haystack.split(needle).length - 1;
}

describe("{{event.infoUrl}} in emails", () => {
  const previousFrontendUrl = process.env.FRONTEND_URL;
  beforeAll(() => {
    process.env.FRONTEND_URL = ORIGIN;
  });
  // Left set, it makes the realtime origin checks in other test files answer 403.
  afterAll(() => {
    if (previousFrontendUrl === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = previousFrontendUrl;
  });

  test("the default confirmation button links to the registration page", () => {
    const confirmation = DEFAULT_TEMPLATES.find((t) => t.type === "confirmation")!;
    const button = confirmation.body.doc.content?.find(
      (node) => node.type === "buttonBlock",
    );
    expect(button?.attrs?.href).toBe("{{event.infoUrl}}");
    expect(button?.attrs?.label).toBe("View Your Registration");

    const html = compileEmailJsonToHtml(confirmation.body, {
      event: { title: "T", infoUrl: INFO_URL, passUrl: PASS_URL },
      attendee: { name: "Asha" },
    });
    expect(html).toContain(`href="${INFO_URL}"`);
    expect(html).toContain("View Your Registration");
    expect(html).not.toContain(PASS_URL);
  });

  test("infoUrl and passUrl both interpolate, independently", () => {
    const out = interpolateTemplate("{{event.infoUrl}} | {{event.passUrl}}", {
      event: { infoUrl: INFO_URL, passUrl: PASS_URL },
    });
    expect(out).toBe(`${INFO_URL} | ${PASS_URL}`);
  });

  test("a button with no href falls back to the registration page", () => {
    const html = compileEmailJsonToHtml(
      {
        version: 1,
        doc: {
          type: "doc",
          content: [
            {
              type: "buttonBlock",
              attrs: {},
              content: [{ type: "text", text: "Open" }],
            },
          ],
        },
      },
      { event: { infoUrl: INFO_URL } },
    );
    expect(html).toContain(`href="${INFO_URL}"`);
  });

  test("the confirmation email uses the registration page by default", async () => {
    const { tx, sentHtml } = fakeTx(orderQueries([]));
    await enqueueOrderEmail(tx, "order-1", "confirmation");
    const body = sentHtml();
    expect(body).toContain(INFO_URL);
    expect(body).not.toContain("/passes/");
  });

  test("a saved template that uses {{event.passUrl}} still gets the pass URL", async () => {
    const saved = {
      id: "tmpl-1",
      type: "confirmation",
      isActive: true,
      subject: "Hi {{attendee.name}}",
      body: '<p><a href="{{event.passUrl}}">Your pass</a></p>',
    };
    const { tx, sentHtml } = fakeTx(orderQueries([saved]));
    await enqueueOrderEmail(tx, "order-1", "confirmation");
    const body = sentHtml();
    expect(body).toContain(PASS_URL);
    expect(body).not.toContain(INFO_URL);
  });

  for (const kind of ["pending", "declined"] as const) {
    test(`the ${kind} email links to the registration page once`, async () => {
      const { tx, sentHtml } = fakeTx(orderQueries([]));
      await enqueueOrderEmail(tx, "order-1", kind);
      const body = sentHtml();
      expect(countOf(body, INFO_URL)).toBe(1);
      expect(body).not.toContain("/passes/");
    });
  }
});
