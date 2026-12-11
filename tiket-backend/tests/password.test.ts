import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import type { RedisClient } from "bun";
import { buildApp } from "../src/app";
import db from "../src/db";
import * as mail from "../src/services/mail.service";
import {
  CODE_COOLDOWN_SECONDS,
  CODE_TTL_SECONDS,
  MAX_ATTEMPTS,
} from "../src/services/password.service";
import { setTestRedisClient } from "../src/utils/redis";

process.env.JWT_SECRET ||= "test-jwt-secret-key-1234567890";

type Row = Record<string, unknown>;

const USER_ID = "0190a000-0000-7000-8000-000000000001";
const OTHER_ID = "0190a000-0000-7000-8000-000000000002";

/** In-memory stand-in for the Redis commands the service sends. */
function fakeRedis(failWith?: Error) {
  const store = new Map<string, string>();
  const expiries = new Map<string, number>();
  const client = {
    send: async (command: string, args: string[]) => {
      if (failWith) throw failWith;
      switch (command) {
        case "SET": {
          const [key, value, ...flags] = args as [string, string, ...string[]];
          if (flags.includes("NX") && store.has(key)) return null;
          store.set(key, value);
          const ex = flags.indexOf("EX");
          if (ex !== -1) expiries.set(key, Number(flags[ex + 1]));
          return "OK";
        }
        case "GET":
          return store.get(args[0]!) ?? null;
        case "INCR": {
          const next = Number(store.get(args[0]!) ?? 0) + 1;
          store.set(args[0]!, String(next));
          return next;
        }
        case "EXPIRE":
          expiries.set(args[0]!, Number(args[1]));
          return 1;
        case "DEL":
          return args.filter((key) => store.delete(key)).length;
        default:
          throw new Error(`unexpected redis command ${command}`);
      }
    },
  };
  return { client: client as unknown as RedisClient, store, expiries };
}

interface Patches {
  sets: Row[];
}

function mockDb(row: Row | null, updateRows: Row[] = [{ id: USER_ID }]): Patches {
  const captured: Patches = { sets: [] };
  spyOn(db, "select").mockImplementation((() => ({
    from: () => ({ where: async () => (row ? [row] : []) }),
  })) as never);
  spyOn(db, "update").mockImplementation((() => ({
    set: (values: Row) => {
      captured.sets.push(values);
      return {
        where: () =>
          Object.assign(Promise.resolve([]), {
            returning: async () => updateRows,
          }),
      };
    },
  })) as never);
  return captured;
}

const account = (overrides: Row = {}): Row => ({
  id: USER_ID,
  email: "ada@example.com",
  name: "Ada",
  passwordHash: null,
  googleId: null,
  ...overrides,
});

async function readyApp() {
  const app = buildApp();
  await app.ready();
  return app;
}
type App = Awaited<ReturnType<typeof readyApp>>;

const bearer = (app: App, id = USER_ID) => ({
  authorization: `Bearer ${app.jwt.sign({ id, email: "ada@example.com", type: "individual" })}`,
});

let redis: ReturnType<typeof fakeRedis>;
let sent: { to: string; body: string }[];

beforeEach(() => {
  redis = fakeRedis();
  setTestRedisClient(redis.client);
  sent = [];
  spyOn(mail, "deliverMail").mockImplementation((async (message: {
    recipientEmail: string;
    body: string;
  }) => {
    sent.push({ to: message.recipientEmail, body: message.body });
  }) as never);
});

afterEach(() => {
  setTestRedisClient(null);
  mock.restore();
});

const lastCode = () => /<strong>(\d{6})<\/strong>/.exec(sent.at(-1)?.body ?? "")?.[1] ?? "";

const requestCode = (app: App, headers = bearer(app)) =>
  app.inject({ method: "POST", url: "/api/auth/password/code", headers });

const putPassword = (app: App, payload: Row, headers = bearer(app)) =>
  app.inject({ method: "PUT", url: "/api/auth/password", headers, payload });

describe("POST /api/auth/password/code", () => {
  test("requires a login", async () => {
    mockDb(account());
    const app = await readyApp();
    expect((await requestCode(app, {} as never)).statusCode).toBe(401);
    expect(sent).toHaveLength(0);
  });

  test("emails a 6-digit code to the account address and stores only its hash", async () => {
    mockDb(account());
    const app = await readyApp();
    const res = await requestCode(app);
    expect(res.statusCode).toBe(200);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe("ada@example.com");
    const code = lastCode();
    expect(code).toMatch(/^\d{6}$/);
    const stored = redis.store.get(`pwcode:${USER_ID}`)!;
    expect(stored).toBeString();
    expect(stored).not.toContain(code);
    expect(redis.expiries.get(`pwcode:${USER_ID}`)).toBe(CODE_TTL_SECONDS);
  });

  test("makes the user wait before asking again", async () => {
    mockDb(account());
    const app = await readyApp();
    expect((await requestCode(app)).statusCode).toBe(200);
    const again = await requestCode(app);
    expect(again.statusCode).toBe(429);
    expect(sent).toHaveLength(1);
    expect(redis.expiries.get(`pwcode:cool:${USER_ID}`)).toBe(CODE_COOLDOWN_SECONDS);
  });

  test("a failed email clears the wait and the stored code", async () => {
    mockDb(account());
    mock.restore();
    mockDb(account());
    spyOn(mail, "deliverMail").mockRejectedValue(new Error("smtp down"));
    const app = await readyApp();
    const res = await requestCode(app);
    expect(res.statusCode).toBe(500);
    expect(redis.store.has(`pwcode:${USER_ID}`)).toBe(false);
    expect(redis.store.has(`pwcode:cool:${USER_ID}`)).toBe(false);
  });

  test("fails closed with 503 when Redis is down", async () => {
    setTestRedisClient(fakeRedis(new Error("redis down")).client);
    mockDb(account());
    const app = await readyApp();
    const res = await requestCode(app);
    expect(res.statusCode).toBe(503);
    expect(sent).toHaveLength(0);
  });
});

describe("PUT /api/auth/password: first password (needs the emailed code)", () => {
  test("sets the password with the right code, as a bcrypt hash", async () => {
    const patches = mockDb(account());
    const app = await readyApp();
    await requestCode(app);
    const res = await putPassword(app, { newPassword: "correct horse", code: lastCode() });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ hasPassword: true });
    const hash = patches.sets[0]!.passwordHash as string;
    expect(hash).toStartWith("$2");
    expect(await Bun.password.verify("correct horse", hash)).toBe(true);
    expect(patches.sets[0]!.updatedAt).toBeInstanceOf(Date);
  });

  test("a code works once", async () => {
    const patches = mockDb(account());
    const app = await readyApp();
    await requestCode(app);
    const code = lastCode();
    expect((await putPassword(app, { newPassword: "correct horse", code })).statusCode).toBe(200);
    const second = await putPassword(app, { newPassword: "another one 1", code });
    expect(second.statusCode).toBe(400);
    expect(patches.sets).toHaveLength(1);
  });

  test("rejects a wrong code without changing anything", async () => {
    const patches = mockDb(account());
    const app = await readyApp();
    await requestCode(app);
    const wrong = lastCode() === "123456" ? "654321" : "123456";
    const res = await putPassword(app, { newPassword: "correct horse", code: wrong });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe("That code isn't right.");
    expect(patches.sets).toHaveLength(0);
  });

  test("no code at all is a 400 asking for one", async () => {
    mockDb(account());
    const app = await readyApp();
    const res = await putPassword(app, { newPassword: "correct horse" });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe("Enter the code we emailed you.");
  });

  test("an expired or never-requested code says so", async () => {
    mockDb(account());
    const app = await readyApp();
    const res = await putPassword(app, { newPassword: "correct horse", code: "123456" });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe("That code has expired. Request a new one.");
  });

  test("locks the code after too many wrong tries, even for the right code", async () => {
    const patches = mockDb(account());
    const app = await readyApp();
    await requestCode(app);
    const real = lastCode();
    const wrong = real === "111111" ? "222222" : "111111";
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      expect((await putPassword(app, { newPassword: "correct horse", code: wrong })).statusCode).toBe(400);
    }
    const blocked = await putPassword(app, { newPassword: "correct horse", code: real });
    expect(blocked.statusCode).toBe(429);
    expect(patches.sets).toHaveLength(0);
    // The code is gone; a new one must be requested.
    expect(redis.store.has(`pwcode:${USER_ID}`)).toBe(false);
  });

  test("another user's code is useless", async () => {
    const patches = mockDb(account({ id: OTHER_ID }));
    const app = await readyApp();
    await requestCode(app);
    const res = await putPassword(
      app,
      { newPassword: "correct horse", code: lastCode() },
      bearer(app, OTHER_ID),
    );
    expect(res.statusCode).toBe(400);
    expect(patches.sets).toHaveLength(0);
  });

  test("a code for one user can't be checked against a different user's key", async () => {
    mockDb(account());
    const app = await readyApp();
    await requestCode(app);
    const code = lastCode();
    redis.store.set(`pwcode:${OTHER_ID}`, redis.store.get(`pwcode:${USER_ID}`)!);
    mock.restore();
    const patches = mockDb(account({ id: OTHER_ID }));
    spyOn(mail, "deliverMail").mockResolvedValue(undefined as never);
    const res = await putPassword(app, { newPassword: "correct horse", code }, bearer(app, OTHER_ID));
    expect(res.statusCode).toBe(400);
    expect(patches.sets).toHaveLength(0);
  });
});

describe("PUT /api/auth/password: changing an existing password", () => {
  let existingHash: string;
  beforeEach(async () => {
    existingHash = await Bun.password.hash("old password", { algorithm: "bcrypt", cost: 4 });
  });

  test("accepts the right current password", async () => {
    const patches = mockDb(account({ passwordHash: existingHash }));
    const app = await readyApp();
    const res = await putPassword(app, {
      currentPassword: "old password",
      newPassword: "brand new one",
    });
    expect(res.statusCode).toBe(200);
    expect(await Bun.password.verify("brand new one", patches.sets[0]!.passwordHash as string)).toBe(true);
    expect(sent).toHaveLength(0);
  });

  test("a wrong current password is a 400 (not 401, which would log the user out)", async () => {
    const patches = mockDb(account({ passwordHash: existingHash }));
    const app = await readyApp();
    const res = await putPassword(app, {
      currentPassword: "nope nope",
      newPassword: "brand new one",
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe("Current password is incorrect.");
    expect(patches.sets).toHaveLength(0);
  });

  test("limits guesses at the current password", async () => {
    mockDb(account({ passwordHash: existingHash }));
    const app = await readyApp();
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      expect(
        (await putPassword(app, { currentPassword: "nope nope", newPassword: "brand new one" })).statusCode,
      ).toBe(400);
    }
    const blocked = await putPassword(app, {
      currentPassword: "old password",
      newPassword: "brand new one",
    });
    expect(blocked.statusCode).toBe(429);
  });

  test("a forgotten password can be reset with an emailed code", async () => {
    const patches = mockDb(account({ passwordHash: existingHash }));
    const app = await readyApp();
    await requestCode(app);
    const res = await putPassword(app, { newPassword: "brand new one", code: lastCode() });
    expect(res.statusCode).toBe(200);
    expect(await Bun.password.verify("brand new one", patches.sets[0]!.passwordHash as string)).toBe(true);
  });

  test("neither a current password nor a code is a 400", async () => {
    mockDb(account({ passwordHash: existingHash }));
    const app = await readyApp();
    const res = await putPassword(app, { newPassword: "brand new one" });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe("Enter your current password or the code we emailed you.");
  });

  test("a current password sent by an account with none falls back to needing a code", async () => {
    const patches = mockDb(account());
    const app = await readyApp();
    const res = await putPassword(app, { currentPassword: "anything", newPassword: "brand new one" });
    expect(res.statusCode).toBe(400);
    expect(patches.sets).toHaveLength(0);
  });
});

describe("PUT /api/auth/password: validation", () => {
  test("requires a login", async () => {
    mockDb(account());
    const app = await readyApp();
    const res = await putPassword(app, { newPassword: "correct horse", code: "123456" }, {} as never);
    expect(res.statusCode).toBe(401);
  });

  test("rejects passwords under 8 or over 128 characters", async () => {
    const patches = mockDb(account());
    const app = await readyApp();
    expect((await putPassword(app, { newPassword: "short1", code: "123456" })).statusCode).toBe(400);
    expect((await putPassword(app, { newPassword: "x".repeat(129), code: "123456" })).statusCode).toBe(400);
    expect(patches.sets).toHaveLength(0);
  });

  test("accepts exactly 8 and 128 characters", async () => {
    mockDb(account());
    const app = await readyApp();
    for (const newPassword of ["x".repeat(8), "x".repeat(128)]) {
      await requestCode(app);
      redis.store.delete(`pwcode:cool:${USER_ID}`);
      expect((await putPassword(app, { newPassword, code: lastCode() })).statusCode).toBe(200);
    }
  });

  test("rejects a code that isn't six digits", async () => {
    mockDb(account());
    const app = await readyApp();
    for (const code of ["12345", "1234567", "abcdef", "12 456"]) {
      expect((await putPassword(app, { newPassword: "correct horse", code })).statusCode).toBe(400);
    }
  });

  test("fails closed with 503 when Redis is down", async () => {
    setTestRedisClient(fakeRedis(new Error("redis down")).client);
    const patches = mockDb(account());
    const app = await readyApp();
    const res = await putPassword(app, { newPassword: "correct horse", code: "123456" });
    expect(res.statusCode).toBe(503);
    expect(patches.sets).toHaveLength(0);
  });

  test("never returns the password hash", async () => {
    mockDb(account());
    const app = await readyApp();
    await requestCode(app);
    const res = await putPassword(app, { newPassword: "correct horse", code: lastCode() });
    expect(res.body).not.toContain("$2");
  });
});

describe("DELETE /api/auth/google", () => {
  const unlink = (app: App, headers = bearer(app)) =>
    app.inject({ method: "DELETE", url: "/api/auth/google", headers });

  test("requires a login", async () => {
    mockDb(account());
    const app = await readyApp();
    expect((await unlink(app, {} as never)).statusCode).toBe(401);
  });

  test("clears the Google link", async () => {
    const patches = mockDb(account({ googleId: "g-1" }));
    const app = await readyApp();
    const res = await unlink(app);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ googleLinked: false });
    expect(patches.sets[0]!.googleId).toBeNull();
  });

  test("says so when Google isn't linked", async () => {
    mockDb(account(), []);
    const app = await readyApp();
    const res = await unlink(app);
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe("Google isn't linked to this account.");
  });
});

describe("GET /api/auth/me hasPassword", () => {
  test("reports whether a password exists without exposing it", async () => {
    const app = await readyApp();
    for (const [passwordHash, expected] of [
      ["$2b$10$abcdefghijklmnopqrstuv", true],
      [null, false],
    ] as const) {
      mock.restore();
      spyOn(db, "select").mockImplementation((() => ({
        from: () => ({
          where: async () => [
            {
              ...account({ passwordHash }),
              avatarUrl: null,
              type: "individual",
              description: null,
              isVerified: true,
              slug: "ada",
              profile: null,
              createdAt: new Date(),
            },
          ],
        }),
      })) as never);
      const res = await app.inject({ method: "GET", url: "/api/auth/me", headers: bearer(app) });
      expect(res.json().user.hasPassword).toBe(expected);
      expect(res.body).not.toContain("$2b$");
    }
  });
});
