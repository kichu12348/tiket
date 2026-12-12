import { afterEach, describe, expect, spyOn, test } from "bun:test";
import nodemailer from "nodemailer";
import { getMailConnection } from "../src/controllers/connections.controller";
import db from "../src/db";
import * as router from "../src/mail/router";
import {
  deliverMail,
  getStoredMailConfig,
  saveMailConfig,
  sendMail,
} from "../src/services/mail.service";
import type { OrganizerSmtpConfig } from "../src/db/schema";
import { HttpError } from "../src/utils/errors";

const STORED: OrganizerSmtpConfig = {
  host: "1.2.3.4",
  port: 587,
  secure: false,
  username: "organizer",
  password: "stored-secret",
  fromEmail: "events@organizer.test",
  fromName: "Organizer",
};

const request = {
  recipientEmail: "guest@example.test",
  recipientName: "Guest",
  subject: "Hello",
  body: "<p>Hi</p>",
};

/** Answers each `db.select().from().where()` or `.innerJoin().where()` with the next queued rows. */
function queueSelects(...results: unknown[][]) {
  const queue = [...results];
  const answer = async () => queue.shift() ?? [];
  const chain = {
    from: () => ({ where: answer, innerJoin: () => ({ where: answer }) }),
  };
  return spyOn(db, "select").mockImplementation((() =>
    chain) as unknown as typeof db.select);
}

interface Captured {
  values?: { userId: string; config: OrganizerSmtpConfig };
  set?: { config: OrganizerSmtpConfig };
}

function captureInsert(captured: Captured) {
  return spyOn(db, "insert").mockImplementation((() => ({
    values: (values: Captured["values"]) => {
      captured.values = values;
      return {
        onConflictDoUpdate: async (options: { set: Captured["set"] }) => {
          captured.set = options.set;
        },
      };
    },
  })) as unknown as typeof db.insert);
}

afterEach(() => {
  spyOn(db, "select").mockRestore();
  spyOn(db, "insert").mockRestore();
});

describe("organizer SMTP config storage", () => {
  test("saves the config as plain JSON, password included", async () => {
    const captured: Captured = {};
    captureInsert(captured);
    await saveMailConfig("user-1", {
      host: "smtp.organizer.test",
      port: 587,
      secure: false,
      username: "organizer",
      password: "new-secret",
      fromEmail: "events@organizer.test",
      fromName: "Organizer",
    });
    expect(captured.values).toEqual({
      userId: "user-1",
      config: {
        host: "smtp.organizer.test",
        port: 587,
        secure: false,
        username: "organizer",
        password: "new-secret",
        fromEmail: "events@organizer.test",
        fromName: "Organizer",
      },
    });
    expect(captured.set?.config.password).toBe("new-secret");
  });

  test("keeps the stored password when none is sent", async () => {
    queueSelects([{ config: STORED }]);
    const captured: Captured = {};
    captureInsert(captured);
    const { password: _omitted, ...withoutPassword } = STORED;
    await saveMailConfig("user-1", { ...withoutPassword, host: "smtp.new.test" });
    expect(captured.values?.config.password).toBe("stored-secret");
    expect(captured.values?.config.host).toBe("smtp.new.test");
  });

  test("a new connection needs a password", async () => {
    queueSelects([]);
    captureInsert({});
    const { password: _omitted, ...withoutPassword } = STORED;
    await expect(saveMailConfig("user-1", withoutPassword)).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  test("only the known fields are stored", async () => {
    const captured: Captured = {};
    captureInsert(captured);
    const input = { ...STORED, provider: "smtp", extra: "ignored" };
    await saveMailConfig("user-1", input);
    expect(Object.keys(captured.values?.config ?? {}).sort()).toEqual([
      "fromEmail",
      "fromName",
      "host",
      "password",
      "port",
      "secure",
      "username",
    ]);
  });

  test("reads the stored config back", async () => {
    queueSelects([{ config: STORED }]);
    expect(await getStoredMailConfig("user-1")).toEqual(STORED);
    queueSelects([]);
    expect(await getStoredMailConfig("user-2")).toBeNull();
  });

  test("the connection endpoint never returns the password", async () => {
    queueSelects([{ organizationId: "owner-1" }], [{ config: STORED }]);
    const result = await getMailConnection({
      params: { eventId: "event-1" },
      jwtVerify: async () => {},
      user: { id: "owner-1" },
    } as unknown as Parameters<typeof getMailConnection>[0]);
    expect(JSON.stringify(result)).not.toContain("stored-secret");
    expect(result).toMatchObject({
      custom: true,
      config: { host: "1.2.3.4", hasPassword: true },
    });
  });
});

describe("sendMail with an organizer SMTP account", () => {
  interface FakeTransport {
    sendMail: (options: Record<string, unknown>) => Promise<{ messageId: string }>;
    close: () => void;
  }

  function fakeTransport() {
    const state = { sent: undefined as Record<string, unknown> | undefined, closed: false };
    const transport: FakeTransport = {
      sendMail: async (options) => {
        state.sent = options;
        return { messageId: "fixture-id" };
      },
      close: () => {
        state.closed = true;
      },
    };
    const create = spyOn(nodemailer, "createTransport").mockReturnValue(
      transport as unknown as ReturnType<typeof nodemailer.createTransport>,
    );
    return { state, create };
  }

  test("sends through the organizer's server with a stable Message-ID", async () => {
    queueSelects([{ config: STORED }]);
    const { state, create } = fakeTransport();
    try {
      const result = await sendMail(request, "event-1", "order:1:confirmation");
      expect(result.viaOrganizer).toBe(true);
      expect(result.outcome).toEqual({
        kind: "sent",
        providerId: "organizer-smtp",
        providerMessageId: "fixture-id",
      });
      const options = create.mock.calls[0]?.[0] as Record<string, unknown>;
      expect(options.host).toBe("1.2.3.4");
      expect(options.requireTLS).toBe(true);
      expect(options.auth).toEqual({ user: "organizer", pass: "stored-secret" });
      expect(state.sent?.from).toEqual({ name: "Organizer", address: "events@organizer.test" });
      expect(state.sent?.to).toEqual({ name: "Guest", address: "guest@example.test" });
      expect(state.sent?.html).toBe("<p>Hi</p>");
      expect(String(state.sent?.messageId)).toMatch(/^<[a-f0-9-]{36}@tiket\.local>$/);
      expect(state.closed).toBe(true);
    } finally {
      create.mockRestore();
    }
  });

  test("refuses a host that resolves to a private address", async () => {
    queueSelects([{ config: { ...STORED, host: "10.0.0.5" } }]);
    const { create } = fakeTransport();
    try {
      const result = await sendMail(request, "event-1");
      expect(result.outcome).toMatchObject({
        kind: "rejected",
        error: "SMTP host must resolve to a public IPv4 address.",
      });
      expect(create).not.toHaveBeenCalled();
    } finally {
      create.mockRestore();
    }
  });

  test("an authentication failure is retried later and closes the transport", async () => {
    queueSelects([{ config: STORED }]);
    const failure = Object.assign(new Error("Invalid login"), { command: "AUTH PLAIN" });
    const closed = { value: false };
    const create = spyOn(nodemailer, "createTransport").mockReturnValue({
      sendMail: async () => {
        throw failure;
      },
      close: () => {
        closed.value = true;
      },
    } as unknown as ReturnType<typeof nodemailer.createTransport>);
    try {
      const result = await sendMail(request, "event-1");
      expect(result.outcome).toEqual({ kind: "retry", error: "Invalid login" });
      expect(closed.value).toBe(true);
    } finally {
      create.mockRestore();
    }
  });
});

describe("sendMail through the platform providers", () => {
  test("without an organizer account the platform router sends", async () => {
    queueSelects([]);
    const send = spyOn(router, "sendViaPlatform").mockResolvedValue({
      kind: "sent",
      providerId: "brevo-free",
    });
    try {
      const result = await sendMail(request, "event-1", "key-1");
      expect(result).toEqual({
        outcome: { kind: "sent", providerId: "brevo-free" },
        viaOrganizer: false,
      });
      expect(send).toHaveBeenCalledWith({
        to: { email: "guest@example.test", name: "Guest" },
        subject: "Hello",
        html: "<p>Hi</p>",
        jobKey: "key-1",
      });
    } finally {
      send.mockRestore();
    }
  });

  test("without an event id the organizer lookup is skipped", async () => {
    const select = queueSelects();
    const send = spyOn(router, "sendViaPlatform").mockResolvedValue({
      kind: "sent",
      providerId: "brevo-free",
    });
    try {
      await sendMail(request);
      expect(select).not.toHaveBeenCalled();
    } finally {
      send.mockRestore();
    }
  });
});

describe("deliverMail", () => {
  function platformReturns(outcome: router.RouteOutcome) {
    queueSelects([]);
    return spyOn(router, "sendViaPlatform").mockResolvedValue(outcome);
  }

  test("returns when the message was sent", async () => {
    const send = platformReturns({ kind: "sent", providerId: "brevo-free" });
    try {
      await expect(deliverMail(request, "event-1")).resolves.toBeUndefined();
    } finally {
      send.mockRestore();
    }
  });

  test("throws 503 without provider details when every provider fails or is full", async () => {
    for (const outcome of [
      { kind: "deferred", runAfter: new Date() },
      { kind: "retry", error: "brevo: Brevo 401: secret-detail" },
      { kind: "rejected", providerId: "brevo-free", error: "secret-detail" },
      { kind: "uncertain", providerId: "brevo-free", error: "secret-detail" },
    ] as const) {
      const send = platformReturns(outcome);
      try {
        const error = await deliverMail(request, "event-1").catch((e: unknown) => e);
        expect(error).toBeInstanceOf(HttpError);
        expect((error as HttpError).statusCode).toBe(503);
        expect((error as HttpError).message).not.toContain("secret-detail");
      } finally {
        send.mockRestore();
      }
    }
  });

  test("tells an organizer why their own SMTP server refused the email", async () => {
    queueSelects([{ config: STORED }]);
    const create = spyOn(nodemailer, "createTransport").mockReturnValue({
      sendMail: async () => {
        throw Object.assign(new Error("Invalid login"), { command: "AUTH PLAIN" });
      },
      close: () => {},
    } as unknown as ReturnType<typeof nodemailer.createTransport>);
    try {
      const error = await deliverMail(request, "event-1").catch((e: unknown) => e);
      expect((error as HttpError).statusCode).toBe(502);
      expect((error as HttpError).message).toContain("Invalid login");
    } finally {
      create.mockRestore();
    }
  });
});
