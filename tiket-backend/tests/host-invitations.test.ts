import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { createHash } from "node:crypto";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { buildApp } from "../src/app";
import db from "../src/db";
import * as mailService from "../src/services/mail.service";

type Row = Record<string, unknown>;

interface Captured {
  wheres: SQL[];
  sets: Row[];
  inserts: Row[];
}

const sha256 = (value: string) =>
  createHash("sha256").update(value).digest("hex");

/** Thenable stand-in for a Drizzle query builder: any method chains, awaiting yields `result`. */
function chain(result: Row[], captured: Captured): unknown {
  const handler: ProxyHandler<object> = {
    get(_target, prop) {
      if (prop === "then") {
        return (resolve: (value: Row[]) => unknown) =>
          Promise.resolve(result).then(resolve);
      }
      return (...args: unknown[]) => {
        if (prop === "where") captured.wheres.push(args[0] as SQL);
        if (prop === "set") captured.sets.push(args[0] as Row);
        return proxy;
      };
    },
  };
  const proxy: object = new Proxy({}, handler);
  return proxy;
}

function mockDb(selects: Row[][]) {
  const captured: Captured = { wheres: [], sets: [], inserts: [] };
  const queue = [...selects];
  spyOn(db, "select").mockImplementation((() =>
    chain(queue.shift() ?? [], captured)) as never);
  const tx = {
    update: () => chain([{ id: "inv-1" }], captured),
    select: () => chain(queue.shift() ?? [], captured),
    insert: () => ({
      values: (values: Row) => {
        captured.inserts.push(values);
        return {
          returning: async () => [
            {
              id: "inv-1",
              status: "pending",
              invitedBy: "org-1",
              acceptedAt: null,
              createdAt: new Date(),
              ...values,
            },
          ],
        };
      },
    }),
  };
  spyOn(db, "transaction").mockImplementation((async (
    callback: (client: typeof tx) => Promise<unknown>,
  ) => callback(tx)) as never);
  return captured;
}

const EVENT_ID = "evt-1";
const RAW_TOKEN = "a".repeat(64);

function pendingInvitation(overrides: Row = {}): Row {
  return {
    id: "inv-1",
    eventId: EVENT_ID,
    email: "bob@example.com",
    roleId: "role-1",
    isPublic: true,
    displayTitle: "Speaker",
    tokenHash: sha256(RAW_TOKEN),
    status: "pending",
    invitedBy: "org-1",
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    acceptedAt: null,
    createdAt: new Date(),
    ...overrides,
  };
}

describe("host invitations", () => {
  const originalEnv = { ...process.env };
  let deliverSpy: ReturnType<typeof spyOn<typeof mailService, "deliverMail">>;

  beforeEach(() => {
    process.env.JWT_SECRET = "test-jwt-secret-key-1234567890";
    process.env.FRONTEND_URL = "https://app.tiket.test";
    deliverSpy = spyOn(mailService, "deliverMail").mockImplementation(
      async () => undefined,
    );
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    (db.select as unknown as { mockRestore?: () => void }).mockRestore?.();
    (db.transaction as unknown as { mockRestore?: () => void }).mockRestore?.();
    deliverSpy.mockRestore();
  });

  async function appWithAuth(userId: string) {
    const app = buildApp();
    await app.ready();
    const jwt = app.jwt.sign({ id: userId, email: "ignored@example.com" });
    return { app, headers: { authorization: `Bearer ${jwt}` } };
  }

  describe("POST /api/teams/:eventId/invitations", () => {
    const body = {
      email: "  Bob@Example.COM ",
      roleId: "role-1",
      displayTitle: "Speaker",
    };
    const happyPathSelects = (): Row[][] => [
      [{ owner: "org-1" }],
      [{ id: EVENT_ID, title: "Summit <b>", organizationId: "org-1" }],
      [{ id: "role-1", name: "Co-host" }],
      [],
      [{ name: "Olivia Organizer" }],
    ];

    test("stores only a sha256 token hash and emails the invite link", async () => {
      const captured = mockDb(happyPathSelects());
      const { app, headers } = await appWithAuth("org-1");

      const response = await app.inject({
        method: "POST",
        url: `/api/teams/${EVENT_ID}/invitations`,
        headers,
        payload: body,
      });

      expect(response.statusCode).toBe(201);
      const json = response.json() as {
        inviteUrl: string;
        email: string;
        role: { name: string };
        emailSent: boolean;
      };
      const match = /^https:\/\/app\.tiket\.test\/invites\/host\?token=([0-9a-f]{64})$/.exec(
        json.inviteUrl,
      );
      expect(match).not.toBeNull();
      const rawToken = match![1]!;

      const inserted = captured.inserts[0]!;
      expect(inserted.tokenHash).toBe(sha256(rawToken));
      expect(inserted.tokenHash).not.toBe(rawToken);
      expect(inserted.email).toBe("bob@example.com");
      expect(inserted.isPublic).toBe(true);
      expect(inserted.displayTitle).toBe("Speaker");
      const ttl = (inserted.expiresAt as Date).getTime() - Date.now();
      expect(ttl).toBeGreaterThan(6.9 * 24 * 60 * 60 * 1000);
      expect(ttl).toBeLessThanOrEqual(7 * 24 * 60 * 60 * 1000);

      expect(json.email).toBe("bob@example.com");
      expect(json.role.name).toBe("Co-host");
      expect(json.emailSent).toBe(true);
      expect(JSON.stringify(json)).not.toContain("tokenHash");

      expect(deliverSpy).toHaveBeenCalledTimes(1);
      const [message, eventId] = deliverSpy.mock.calls[0]!;
      expect(message.recipientEmail).toBe("bob@example.com");
      expect(message.body).toContain(json.inviteUrl);
      expect(message.body).toContain("Olivia Organizer");
      expect(message.body).toContain("Co-host");
      expect(message.body).toContain("Summit &lt;b&gt;");
      expect(message.body).not.toContain("Summit <b>");
      expect(eventId).toBe(EVENT_ID);
      await app.close();
    });

    test("re-inviting revokes the previous pending invitation first", async () => {
      const captured = mockDb(happyPathSelects());
      const { app, headers } = await appWithAuth("org-1");

      const response = await app.inject({
        method: "POST",
        url: `/api/teams/${EVENT_ID}/invitations`,
        headers,
        payload: body,
      });

      expect(response.statusCode).toBe(201);
      expect(captured.sets).toEqual([{ status: "revoked" }]);
      expect(captured.inserts).toHaveLength(1);
      await app.close();
    });

    test("rejects inviting the event creator", async () => {
      const captured = mockDb([
        [{ owner: "org-1" }],
        [{ id: EVENT_ID, title: "Summit", organizationId: "org-1" }],
        [{ id: "role-1", name: "Co-host" }],
        [{ id: "org-1" }],
      ]);
      const { app, headers } = await appWithAuth("org-1");
      const response = await app.inject({
        method: "POST",
        url: `/api/teams/${EVENT_ID}/invitations`,
        headers,
        payload: body,
      });
      expect(response.statusCode).toBe(400);
      expect((response.json() as { error: string }).error).toContain("creator");
      expect(captured.inserts).toHaveLength(0);
      expect(deliverSpy).not.toHaveBeenCalled();
      await app.close();
    });

    test("rejects inviting someone who is already a team member", async () => {
      const captured = mockDb([
        [{ owner: "org-1" }],
        [{ id: EVENT_ID, title: "Summit", organizationId: "org-1" }],
        [{ id: "role-1", name: "Co-host" }],
        [{ id: "user-9" }],
        [{ id: "member-1" }],
      ]);
      const { app, headers } = await appWithAuth("org-1");
      const response = await app.inject({
        method: "POST",
        url: `/api/teams/${EVENT_ID}/invitations`,
        headers,
        payload: body,
      });
      expect(response.statusCode).toBe(400);
      expect((response.json() as { error: string }).error).toContain(
        "already a team member",
      );
      expect(captured.inserts).toHaveLength(0);
      await app.close();
    });

    test("still returns the invite link when email delivery fails", async () => {
      mockDb(happyPathSelects());
      deliverSpy.mockImplementation(async () => {
        throw new Error("smtp down");
      });
      const { app, headers } = await appWithAuth("org-1");
      const response = await app.inject({
        method: "POST",
        url: `/api/teams/${EVENT_ID}/invitations`,
        headers,
        payload: body,
      });
      expect(response.statusCode).toBe(201);
      const json = response.json() as { emailSent: boolean; inviteUrl: string };
      expect(json.emailSent).toBe(false);
      expect(json.inviteUrl).toContain("/invites/host?token=");
      await app.close();
    });
  });

  describe("GET /api/teams/invitations/:token", () => {
    const lookupRow = (overrides: Row = {}): Row => ({
      id: "inv-1",
      email: "bob@example.com",
      status: "pending",
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      isPublic: true,
      displayTitle: "Speaker",
      role: { id: "role-1", name: "Co-host" },
      event: {
        id: EVENT_ID,
        title: "Summit",
        slug: "summit",
        coverImage: null,
        startDate: new Date("2030-01-01T10:00:00Z"),
      },
      inviterName: "Olivia Organizer",
      ...overrides,
    });

    test("returns 404 for an unknown token without requiring auth", async () => {
      mockDb([[]]);
      const app = buildApp();
      await app.ready();
      const response = await app.inject({
        method: "GET",
        url: `/api/teams/invitations/${RAW_TOKEN}`,
      });
      expect(response.statusCode).toBe(404);
      await app.close();
    });

    test("looks up by hashed token and reports whether the account exists", async () => {
      const captured = mockDb([[lookupRow()], [{ id: "user-9" }]]);
      const app = buildApp();
      await app.ready();
      const response = await app.inject({
        method: "GET",
        url: `/api/teams/invitations/${RAW_TOKEN}`,
      });
      expect(response.statusCode).toBe(200);
      const json = response.json() as {
        accountExists: boolean;
        invitation: { status: string; inviterName: string; email: string };
      };
      expect(json.accountExists).toBe(true);
      expect(json.invitation.status).toBe("pending");
      expect(json.invitation.inviterName).toBe("Olivia Organizer");
      const query = new PgDialect().sqlToQuery(captured.wheres[0]!);
      expect(query.params).toContain(sha256(RAW_TOKEN));
      expect(query.params).not.toContain(RAW_TOKEN);
      await app.close();
    });

    test("reports an elapsed pending invitation as expired", async () => {
      mockDb([
        [lookupRow({ expiresAt: new Date(Date.now() - 1000) })],
        [],
      ]);
      const app = buildApp();
      await app.ready();
      const response = await app.inject({
        method: "GET",
        url: `/api/teams/invitations/${RAW_TOKEN}`,
      });
      const json = response.json() as {
        accountExists: boolean;
        invitation: { status: string };
      };
      expect(json.invitation.status).toBe("expired");
      expect(json.accountExists).toBe(false);
      await app.close();
    });
  });

  describe("POST /api/teams/invitations/:token/accept", () => {
    const accept = async (userId: string) => {
      const { app, headers } = await appWithAuth(userId);
      const response = await app.inject({
        method: "POST",
        url: `/api/teams/invitations/${RAW_TOKEN}/accept`,
        headers,
      });
      await app.close();
      return response;
    };

    test("requires authentication", async () => {
      mockDb([]);
      const app = buildApp();
      await app.ready();
      const response = await app.inject({
        method: "POST",
        url: `/api/teams/invitations/${RAW_TOKEN}/accept`,
      });
      expect(response.statusCode).toBe(401);
      await app.close();
    });

    test("rejects a user signed in with a different email (403)", async () => {
      const captured = mockDb([
        [pendingInvitation()],
        [{ id: "user-2", email: "mallory@example.com" }],
      ]);
      const response = await accept("user-2");
      expect(response.statusCode).toBe(403);
      expect((response.json() as { error: string }).error).toContain(
        "bob@example.com",
      );
      expect(captured.inserts).toHaveLength(0);
    });

    test("rejects an expired token (410)", async () => {
      const captured = mockDb([
        [pendingInvitation({ expiresAt: new Date(Date.now() - 1000) })],
      ]);
      const response = await accept("user-2");
      expect(response.statusCode).toBe(410);
      expect(captured.inserts).toHaveLength(0);
    });

    test("rejects a revoked invitation (400)", async () => {
      mockDb([[pendingInvitation({ status: "revoked" })]]);
      const response = await accept("user-2");
      expect(response.statusCode).toBe(400);
    });

    test("returns 404 for an unknown token", async () => {
      mockDb([[]]);
      const response = await accept("user-2");
      expect(response.statusCode).toBe(404);
    });

    test("matching email creates the team member and marks the invitation accepted", async () => {
      const captured = mockDb([
        [pendingInvitation()],
        [{ id: "user-2", email: "Bob@Example.com" }],
        [],
      ]);
      const response = await accept("user-2");
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        eventId: EVENT_ID,
        roleId: "role-1",
        message: "Invitation accepted.",
      });
      expect(captured.inserts).toEqual([
        {
          eventId: EVENT_ID,
          userId: "user-2",
          roleId: "role-1",
          isPublic: true,
          displayTitle: "Speaker",
        },
      ]);
      expect(captured.sets).toHaveLength(1);
      expect(captured.sets[0]!.status).toBe("accepted");
      expect(captured.sets[0]!.acceptedAt).toBeInstanceOf(Date);
    });

    test("does not duplicate an existing team member", async () => {
      const captured = mockDb([
        [pendingInvitation()],
        [{ id: "user-2", email: "bob@example.com" }],
        [{ id: "member-1" }],
      ]);
      const response = await accept("user-2");
      expect(response.statusCode).toBe(200);
      expect(captured.inserts).toHaveLength(0);
      expect(captured.sets[0]!.status).toBe("accepted");
    });
  });

  describe("GET /api/events/:id/hosts", () => {
    test("is public and returns only public hosts without emails", async () => {
      const captured = mockDb([
        [{ organizationId: "org-1", showCreatorAsHost: true }],
        [{ id: "org-1", name: "Olivia", avatarUrl: "https://cdn/o.png" }],
        [
          {
            id: "user-2",
            name: "Bob",
            avatarUrl: "https://cdn/b.png",
            displayTitle: "Speaker",
            role: "Co-host",
          },
        ],
      ]);
      const app = buildApp();
      await app.ready();
      const response = await app.inject({
        method: "GET",
        url: `/api/events/${EVENT_ID}/hosts`,
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual([
        {
          id: "org-1",
          name: "Olivia",
          avatarUrl: "https://cdn/o.png",
          role: "Creator",
          displayTitle: null,
          isCreator: true,
        },
        {
          id: "user-2",
          name: "Bob",
          avatarUrl: "https://cdn/b.png",
          role: "Co-host",
          displayTitle: "Speaker",
          isCreator: false,
        },
      ]);
      const memberQuery = new PgDialect().sqlToQuery(captured.wheres[2]!);
      expect(memberQuery.sql).toContain('"event_team_members"."is_public" = $');
      expect(memberQuery.params).toContain(true);
      await app.close();
    });

    test("omits the creator when showCreatorAsHost is false", async () => {
      mockDb([
        [{ organizationId: "org-1", showCreatorAsHost: false }],
        [
          {
            id: "user-2",
            name: "Bob",
            avatarUrl: null,
            displayTitle: null,
            role: "Co-host",
          },
        ],
      ]);
      const app = buildApp();
      await app.ready();
      const response = await app.inject({
        method: "GET",
        url: `/api/events/${EVENT_ID}/hosts`,
      });
      const hosts = response.json() as { id: string; isCreator: boolean }[];
      expect(hosts.map((host) => host.id)).toEqual(["user-2"]);
      expect(hosts.some((host) => host.isCreator)).toBe(false);
      await app.close();
    });
  });
});
