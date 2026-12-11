import {
  afterEach,
  beforeEach,
  describe,
  expect,
  mock,
  spyOn,
  test,
} from "bun:test";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { buildApp } from "../src/app";
import db from "../src/db";
import * as storage from "../src/services/storage.service";
import {
  ownAvatarKey,
  parseSocialLinks,
  parseUsername,
} from "../src/services/profile.service";
import { isReserved, reserved } from "../src/utils/reserved";

type Row = Record<string, unknown>;

const USER_ID = "0190a000-0000-7000-8000-000000000001";
const OTHER_ID = "0190a000-0000-7000-8000-000000000002";
const CDN = "https://cdn.test";

process.env.JWT_SECRET ||= "test-jwt-secret-key-1234567890";

function userRow(overrides: Row = {}): Row {
  return {
    id: USER_ID,
    name: "Ada Lovelace",
    email: "ada@example.com",
    passwordHash: null,
    googleId: null,
    avatarUrl: null,
    type: "individual",
    description: null,
    isVerified: true,
    otpHash: null,
    otpExpiresAt: null,
    slug: "abcd1234abcd1234",
    profile: null,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    ...overrides,
  };
}

interface DbMock {
  patches: Row[];
  wheres: SQL[];
}

/** Stubs the select -> row and update(...).set(patch).where().returning() chains. */
function mockDb(row: Row | null, updateError?: unknown): DbMock {
  const captured: DbMock = { patches: [], wheres: [] };
  spyOn(db, "select").mockImplementation((() => ({
    from: () => ({
      where: async (condition: SQL) => {
        captured.wheres.push(condition);
        return row ? [row] : [];
      },
    }),
  })) as never);
  spyOn(db, "update").mockImplementation((() => ({
    set: (patch: Row) => {
      captured.patches.push(patch);
      return {
        where: () => ({
          returning: async () => {
            if (updateError) throw updateError;
            return [{ ...row, ...patch }];
          },
        }),
      };
    },
  })) as never);
  return captured;
}

async function readyApp() {
  const app = buildApp();
  await app.ready();
  return app;
}

type App = Awaited<ReturnType<typeof readyApp>>;

function bearer(app: App, id = USER_ID) {
  const token = app.jwt.sign({
    id,
    email: "ada@example.com",
    type: "individual",
  });
  return { authorization: `Bearer ${token}` };
}

const originalEnv = { ...process.env };

beforeEach(() => {
  process.env.R2_PUBLIC_URL = CDN;
  process.env.R2_ACCOUNT_ID = "fixture";
  process.env.R2_ACCESS_KEY_ID = "fixture-access";
  process.env.R2_SECRET_ACCESS_KEY = "fixture-secret";
  process.env.R2_BUCKET = "fixture-bucket";
});

afterEach(() => {
  process.env = { ...originalEnv };
  mock.restore();
});

describe("reserved handles", () => {
  test("blocks app routes regardless of case", () => {
    expect(reserved.has("settings")).toBe(true);
    expect(isReserved(" Settings ")).toBe(true);
    expect(isReserved("ada")).toBe(false);
  });
});

describe("parseUsername", () => {
  test("lowercases and trims valid names", () => {
    expect(parseUsername("  Ada_Lovelace-1 ")).toBe("ada_lovelace-1");
  });

  test("accepts the 3 and 30 character boundaries and legacy hex slugs", () => {
    expect(parseUsername("abc")).toBe("abc");
    expect(parseUsername("a".repeat(30))).toBe("a".repeat(30));
    expect(parseUsername("0123456789abcdef")).toBe("0123456789abcdef");
  });

  test("rejects too short, too long, bad characters and bad first character", () => {
    for (const bad of [
      "ab",
      "a".repeat(31),
      "has space",
      "dot.name",
      "_abc",
      "-abc",
      "émile",
    ]) {
      expect(() => parseUsername(bad)).toThrow();
    }
  });

  test("rejects reserved names", () => {
    expect(() => parseUsername("Admin")).toThrow("not available");
    expect(() => parseUsername("usr")).toThrow();
  });
});

describe("parseSocialLinks", () => {
  test("keeps http(s) links, drops empties and trims", () => {
    expect(
      parseSocialLinks({
        website: " https://ada.dev ",
        instagram: "",
        twitter: null,
        linkedin: "http://linkedin.com/in/ada",
      }),
    ).toEqual({
      website: "https://ada.dev/",
      linkedin: "http://linkedin.com/in/ada",
    });
  });

  test("rejects dangerous schemes, plain text and overlong links", () => {
    expect(() =>
      parseSocialLinks({ website: "javascript:alert(1)" }),
    ).toThrow();
    expect(() => parseSocialLinks({ website: "data:text/html,hi" })).toThrow();
    expect(() => parseSocialLinks({ website: "not a url" })).toThrow();
    expect(() =>
      parseSocialLinks({ website: `https://a.dev/${"x".repeat(300)}` }),
    ).toThrow();
  });
});

describe("ownAvatarKey", () => {
  test("accepts only this user's avatar files on the CDN", () => {
    const file = "0190a000-0000-7000-8000-0000000000aa.webp";
    expect(ownAvatarKey(USER_ID, `${CDN}/${USER_ID}/avatar/${file}`)).toBe(
      `${USER_ID}/avatar/${file}`,
    );
    expect(
      ownAvatarKey(USER_ID, `${CDN}/${OTHER_ID}/avatar/${file}`),
    ).toBeNull();
    expect(
      ownAvatarKey(USER_ID, `${CDN}/${USER_ID}/banner/${file}`),
    ).toBeNull();
    expect(
      ownAvatarKey(USER_ID, `https://evil.test/${USER_ID}/avatar/${file}`),
    ).toBeNull();
    expect(
      ownAvatarKey(USER_ID, `${CDN}/${USER_ID}/avatar/../x/${file}`),
    ).toBeNull();
    expect(
      ownAvatarKey(USER_ID, `${CDN}/${USER_ID}/avatar/${file}?x=1`),
    ).toBeNull();
    expect(
      ownAvatarKey(USER_ID, "https://lh3.googleusercontent.com/a/photo=s96"),
    ).toBeNull();
  });
});

describe("GET /api/auth/me", () => {
  test("returns the username and social links", async () => {
    mockDb(
      userRow({
        profile: { socialLinks: { instagram: "https://instagram.com/ada" } },
      }),
    );
    const app = await readyApp();
    const res = await app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: bearer(app),
    });
    expect(res.statusCode).toBe(200);
    const { user } = res.json();
    expect(user.slug).toBe("abcd1234abcd1234");
    expect(user.socialLinks).toEqual({
      instagram: "https://instagram.com/ada",
    });
  });

  test("returns empty social links when the profile column is null", async () => {
    mockDb(userRow());
    const app = await readyApp();
    const res = await app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: bearer(app),
    });
    expect(res.json().user.socialLinks).toEqual({});
  });

  test("says whether Google is linked without exposing the Google id", async () => {
    const app = await readyApp();
    mockDb(userRow({ googleId: "google-sub-1" }));
    const linked = await app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: bearer(app),
    });
    expect(linked.json().user.googleLinked).toBe(true);
    expect(linked.body).not.toContain("google-sub-1");

    mock.restore();
    mockDb(userRow({ googleId: null }));
    const unlinked = await app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: bearer(app),
    });
    expect(unlinked.json().user.googleLinked).toBe(false);
  });
});

describe("PATCH /api/auth/me", () => {
  const patchMe = (
    app: App,
    payload: Row,
    headers: Record<string, string> = bearer(app),
  ) => app.inject({ method: "PATCH", url: "/api/auth/me", headers, payload });

  test("requires authentication", async () => {
    mockDb(userRow());
    const app = await readyApp();
    const res = await patchMe(app, { name: "X" }, {});
    expect(res.statusCode).toBe(401);
  });

  test("updates name, bio, username and social links", async () => {
    const captured = mockDb(
      userRow({ profile: { socialLinks: { website: "https://old.dev/" } } }),
    );
    const app = await readyApp();
    const res = await patchMe(app, {
      name: "  Ada King ",
      description: " Mathematician ",
      slug: "Ada_King",
      socialLinks: { instagram: "https://instagram.com/ada", website: "" },
    });
    expect(res.statusCode).toBe(200);
    const patch = captured.patches[0]!;
    expect(patch.name).toBe("Ada King");
    expect(patch.description).toBe("Mathematician");
    expect(patch.slug).toBe("ada_king");
    expect(patch.updatedAt).toBeInstanceOf(Date);
    expect(patch.profile).toEqual({
      socialLinks: { instagram: "https://instagram.com/ada" },
    });
    const { user } = res.json();
    expect(user.slug).toBe("ada_king");
    expect(user.name).toBe("Ada King");
    expect(user.email).toBe("ada@example.com");
    expect(user.socialLinks).toEqual({
      instagram: "https://instagram.com/ada",
    });
  });

  test("stores an empty bio as null", async () => {
    const captured = mockDb(userRow({ description: "old" }));
    const app = await readyApp();
    await patchMe(app, { description: "   " });
    expect(captured.patches[0]!.description).toBeNull();
  });

  test("ignores fields a client must not set", async () => {
    const captured = mockDb(userRow());
    const app = await readyApp();
    const res = await patchMe(app, {
      name: "Ada",
      email: "evil@example.com",
      isVerified: false,
      type: "organization",
      passwordHash: "x",
    });
    expect(res.statusCode).toBe(200);
    expect(Object.keys(captured.patches[0]!).sort()).toEqual([
      "name",
      "updatedAt",
    ]);
  });

  test.each(["admin", "ab", "has space", "x".repeat(31)])(
    "rejects username %p",
    async (slug) => {
      const captured = mockDb(userRow());
      const app = await readyApp();
      const res = await patchMe(app, { slug });
      expect(res.statusCode).toBe(400);
      expect(res.json().error).toBeString();
      expect(captured.patches).toHaveLength(0);
    },
  );

  test("returns 409 when the username is taken (unique violation)", async () => {
    mockDb(
      userRow(),
      Object.assign(new Error("duplicate key"), { code: "23505" }),
    );
    const app = await readyApp();
    const res = await patchMe(app, { slug: "taken" });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ error: "That username is already taken." });
  });

  test("detects a unique violation wrapped in a cause", async () => {
    mockDb(userRow(), new Error("query failed", { cause: { errno: "23505" } }));
    const app = await readyApp();
    const res = await patchMe(app, { slug: "taken" });
    expect(res.statusCode).toBe(409);
  });

  test("rejects unsafe or malformed social links", async () => {
    const captured = mockDb(userRow());
    const app = await readyApp();
    for (const website of ["javascript:alert(1)", "not a url"]) {
      const res = await patchMe(app, { socialLinks: { website } });
      expect(res.statusCode).toBe(400);
    }
    expect(captured.patches).toHaveLength(0);
  });

  test("rejects a bio over 500 characters and a blank name", async () => {
    mockDb(userRow());
    const app = await readyApp();
    expect(
      (await patchMe(app, { description: "x".repeat(501) })).statusCode,
    ).toBe(400);
    expect((await patchMe(app, { name: "   " })).statusCode).toBe(400);
  });

  describe("avatar", () => {
    const own = `${CDN}/${USER_ID}/avatar/0190a000-0000-7000-8000-0000000000aa.webp`;
    const previous = `${CDN}/${USER_ID}/avatar/0190a000-0000-7000-8000-0000000000bb.png`;

    test("accepts an uploaded avatar and deletes the previous R2 file", async () => {
      mockDb(userRow({ avatarUrl: previous }));
      const del = spyOn(storage, "deleteObject").mockResolvedValue(undefined);
      const app = await readyApp();
      const res = await patchMe(app, { avatarUrl: own });
      expect(res.statusCode).toBe(200);
      expect(res.json().user.avatarUrl).toBe(own);
      expect(del).toHaveBeenCalledTimes(1);
      expect(del).toHaveBeenCalledWith(
        `${USER_ID}/avatar/0190a000-0000-7000-8000-0000000000bb.png`,
      );
    });

    test("skips deletion when the previous avatar is not in R2", async () => {
      for (const old of [
        null,
        "https://lh3.googleusercontent.com/a/photo=s96",
        `${CDN}/${OTHER_ID}/avatar/0190a000-0000-7000-8000-0000000000bb.png`,
        `https://evil.test/${USER_ID}/avatar/0190a000-0000-7000-8000-0000000000bb.png`,
      ]) {
        mock.restore();
        mockDb(userRow({ avatarUrl: old }));
        const del = spyOn(storage, "deleteObject").mockResolvedValue(undefined);
        const app = await readyApp();
        const res = await patchMe(app, { avatarUrl: own });
        expect(res.statusCode).toBe(200);
        expect(del).not.toHaveBeenCalled();
        del.mockRestore();
      }
    });

    test("does not delete when the same avatar is saved again", async () => {
      mockDb(userRow({ avatarUrl: own }));
      const del = spyOn(storage, "deleteObject").mockResolvedValue(undefined);
      const app = await readyApp();
      const res = await patchMe(app, { avatarUrl: own });
      expect(res.statusCode).toBe(200);
      expect(del).not.toHaveBeenCalled();
    });

    test("does not delete when the update fails", async () => {
      mockDb(
        userRow({ avatarUrl: previous }),
        Object.assign(new Error("duplicate"), { code: "23505" }),
      );
      const del = spyOn(storage, "deleteObject").mockResolvedValue(undefined);
      const app = await readyApp();
      const res = await patchMe(app, { avatarUrl: own, slug: "taken" });
      expect(res.statusCode).toBe(409);
      expect(del).not.toHaveBeenCalled();
    });

    test("still succeeds when deleting the old file fails", async () => {
      mockDb(userRow({ avatarUrl: previous }));
      spyOn(storage, "deleteObject").mockRejectedValue(new Error("R2 down"));
      const app = await readyApp();
      const res = await patchMe(app, { avatarUrl: own });
      expect(res.statusCode).toBe(200);
      expect(res.json().user.avatarUrl).toBe(own);
    });

    test("removing the photo clears it and deletes the old R2 file", async () => {
      const captured = mockDb(userRow({ avatarUrl: previous }));
      const del = spyOn(storage, "deleteObject").mockResolvedValue(undefined);
      const app = await readyApp();
      const res = await patchMe(app, { avatarUrl: null });
      expect(res.statusCode).toBe(200);
      expect(captured.patches[0]!.avatarUrl).toBeNull();
      expect(res.json().user.avatarUrl).toBeNull();
      expect(del).toHaveBeenCalledTimes(1);
      expect(del).toHaveBeenCalledWith(
        `${USER_ID}/avatar/0190a000-0000-7000-8000-0000000000bb.png`,
      );
    });

    test("removing a Google photo clears it without touching R2", async () => {
      const captured = mockDb(
        userRow({ avatarUrl: "https://lh3.googleusercontent.com/a/photo=s96" }),
      );
      const del = spyOn(storage, "deleteObject").mockResolvedValue(undefined);
      const app = await readyApp();
      const res = await patchMe(app, { avatarUrl: null });
      expect(res.statusCode).toBe(200);
      expect(captured.patches[0]!.avatarUrl).toBeNull();
      expect(del).not.toHaveBeenCalled();
    });

    test("rejects external and other users' avatar URLs", async () => {
      const captured = mockDb(userRow());
      const app = await readyApp();
      for (const avatarUrl of [
        "https://evil.test/pixel.png",
        `${CDN}/${OTHER_ID}/avatar/0190a000-0000-7000-8000-0000000000aa.webp`,
        `${CDN}/${USER_ID}/banner/0190a000-0000-7000-8000-0000000000aa.webp`,
      ]) {
        const res = await patchMe(app, { avatarUrl });
        expect(res.statusCode).toBe(400);
      }
      expect(captured.patches).toHaveLength(0);
    });

    test("leaves a Google avatar alone when it is sent back unchanged", async () => {
      const google = "https://lh3.googleusercontent.com/a/photo=s96";
      const captured = mockDb(userRow({ avatarUrl: google }));
      const app = await readyApp();
      const res = await patchMe(app, { avatarUrl: google });
      expect(res.statusCode).toBe(200);
      expect(captured.patches[0]!.avatarUrl).toBe(google);
    });
  });
});

describe("POST /api/events/upload/signed-url for avatars", () => {
  const post = (
    app: App,
    payload: Row,
    headers: Record<string, string> = bearer(app),
  ) =>
    app.inject({
      method: "POST",
      url: "/api/events/upload/signed-url",
      headers,
      payload,
    });

  test("requires authentication", async () => {
    const app = await readyApp();
    const res = await post(
      app,
      {
        filename: "a.png",
        contentType: "image/png",
        objType: "avatar",
        size: 10,
      },
      {},
    );
    expect(res.statusCode).toBe(401);
  });

  test("issues a user-scoped key and signs the content length", async () => {
    const app = await readyApp();
    const res = await post(app, {
      filename: "me.PNG",
      contentType: "image/png",
      objType: "avatar",
      size: 1024 * 1024,
      eventId: "someone-elses-event",
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.key).toMatch(
      new RegExp(`^${USER_ID}/avatar/[0-9a-f-]{36}\\.png$`),
    );
    expect(body.fileUrl).toBe(`${CDN}/${body.key}`);
    const signed = new URL(body.url).searchParams.get("X-Amz-SignedHeaders");
    expect(signed).toContain("content-length");
    expect(signed).toContain("content-type");
  });

  test("rejects a missing size, a size over 1 MB and a zero size", async () => {
    const app = await readyApp();
    const base = {
      filename: "me.png",
      contentType: "image/png",
      objType: "avatar",
    };
    expect((await post(app, base)).statusCode).toBe(400);
    expect(
      (await post(app, { ...base, size: 1024 * 1024 + 1 })).statusCode,
    ).toBe(400);
    expect((await post(app, { ...base, size: 0 })).statusCode).toBe(400);
  });

  test("rejects SVG, ICO and AVIF avatars", async () => {
    const app = await readyApp();
    for (const contentType of ["image/svg+xml", "image/x-icon", "image/avif"]) {
      const res = await post(app, {
        filename: "me.x",
        contentType,
        objType: "avatar",
        size: 100,
      });
      expect(res.statusCode).toBe(400);
    }
  });

  test("keeps banner uploads unchanged (event key, no content-length signing)", async () => {
    const app = await readyApp();
    const res = await post(app, {
      filename: "cover.webp",
      contentType: "image/webp",
      objType: "banner",
      eventId: "evt_1",
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.key).toMatch(/^evt_1\/banner\/[0-9a-f-]{36}\.webp$/);
    expect(
      new URL(body.url).searchParams.get("X-Amz-SignedHeaders"),
    ).not.toContain("content-length");
  });
});

/** Thenable stand-in for a Drizzle builder: any method chains, awaiting yields the next queued result. */
function queueDb(results: Row[][]) {
  const wheres: SQL[] = [];
  const queue = [...results];
  spyOn(db, "select").mockImplementation((() => {
    const result = queue.shift() ?? [];
    const proxy: object = new Proxy(
      {},
      {
        get(_target, prop) {
          if (prop === "then") {
            return (resolve: (value: Row[]) => unknown) =>
              Promise.resolve(result).then(resolve);
          }
          return (...args: unknown[]) => {
            if (prop === "where") wheres.push(args[0] as SQL);
            return proxy;
          };
        },
      },
    );
    return proxy;
  }) as never);
  return wheres;
}

const hostedRow = (overrides: Row = {}): Row => ({
  title: "Web3 Summit",
  slug: "web3-summit",
  coverImage: "https://cdn.test/e/cover.png",
  theme: { color: "#52525b" },
  startDate: new Date(Date.now() + 86_400_000),
  endDate: new Date(Date.now() + 90_000_000),
  timezone: "Asia/Kolkata",
  locationType: "offline",
  locationDetails: { name: "Grand Hall", address: "1 Secret Street" },
  ...overrides,
});

describe("GET /api/users/:username", () => {
  test("returns only public fields", async () => {
    queueDb([
      [
        userRow({
          avatarUrl: "https://cdn.test/a.png",
          description: "Hi",
          profile: { socialLinks: { website: "https://ada.dev/" } },
        }),
      ],
      [],
      [],
    ]);
    const app = await readyApp();
    const res = await app.inject({ method: "GET", url: "/api/users/abcd1234abcd1234" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      user: {
        name: "Ada Lovelace",
        avatarUrl: "https://cdn.test/a.png",
        description: "Hi",
        slug: "abcd1234abcd1234",
        socialLinks: { website: "https://ada.dev/" },
        joinedAt: "2026-01-01T00:00:00.000Z",
        hostedCount: 0,
        upcomingEvents: [],
        pastEvents: [],
      },
    });
    expect(res.body).not.toContain("ada@example.com");
    expect(res.body).not.toContain(USER_ID);
  });

  test("looks the username up in lowercase", async () => {
    const wheres = queueDb([[userRow()], [], []]);
    const app = await readyApp();
    await app.inject({ method: "GET", url: "/api/users/ABCD1234ABCD1234" });
    const { params } = new PgDialect().sqlToQuery(wheres[0]!);
    expect(params).toContain("abcd1234abcd1234");
  });

  test("returns 404 for an unknown username without auth", async () => {
    queueDb([[]]);
    const app = await readyApp();
    const res = await app.inject({ method: "GET", url: "/api/users/nobody" });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: "User not found" });
  });

  test("lists hosted events split into upcoming and past, venue name only", async () => {
    queueDb([
      [userRow()],
      [{ eventId: "e-team" }],
      [
        hostedRow({
          title: "Older Meetup",
          slug: "older-meetup",
          startDate: new Date("2024-01-01T10:00:00Z"),
          endDate: new Date("2024-01-01T12:00:00Z"),
        }),
        hostedRow({
          title: "Old Meetup",
          slug: "old-meetup",
          startDate: new Date("2025-01-01T10:00:00Z"),
          endDate: new Date("2025-01-01T12:00:00Z"),
        }),
        hostedRow({ title: "Soon", slug: "soon" }),
        hostedRow({
          title: "Online Talk",
          slug: "online-talk",
          locationType: "online",
          locationDetails: { name: "Zoom", link: "https://zoom.example/secret" },
          startDate: new Date(Date.now() + 2 * 86_400_000),
          endDate: new Date(Date.now() + 2 * 86_400_000 + 3_600_000),
        }),
      ],
    ]);
    const app = await readyApp();
    const res = await app.inject({ method: "GET", url: "/api/users/abcd1234abcd1234" });
    const { user } = res.json();
    expect(user.hostedCount).toBe(4);
    expect(user.upcomingEvents.map((e: { slug: string }) => e.slug)).toEqual([
      "soon",
      "online-talk",
    ]);
    expect(user.pastEvents.map((e: { slug: string }) => e.slug)).toEqual([
      "old-meetup",
      "older-meetup",
    ]);
    expect(user.upcomingEvents[0]).toMatchObject({
      title: "Soon",
      locationName: "Grand Hall",
      themeColor: "#52525b",
      timezone: "Asia/Kolkata",
    });
    expect(user.upcomingEvents[1].locationName).toBeNull();
    expect(res.body).not.toContain("1 Secret Street");
    expect(res.body).not.toContain("zoom.example");
  });
});