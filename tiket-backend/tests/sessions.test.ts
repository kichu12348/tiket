import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import { buildApp } from "../src/app";
import db from "../src/db";
import type { UserSession } from "../src/db/schema";
import {
  MAX_SESSIONS,
  SESSION_TTL_MS,
  addSession,
  locationFromHeaders,
  parseUserAgent,
  startSession,
} from "../src/services/session.service";

process.env.JWT_SECRET ||= "test-jwt-secret-key-1234567890";

const USER_ID = "0190a000-0000-7000-8000-000000000001";
const NOW = Date.parse("2026-06-15T12:00:00.000Z");
const daysAgo = (days: number) => new Date(NOW - days * 86_400_000).toISOString();

const session = (id: string, createdAt: string): UserSession => ({
  id,
  browser: "Chrome",
  os: "Windows",
  device: "desktop",
  location: null,
  createdAt,
});

afterEach(() => {
  mock.restore();
});

describe("parseUserAgent", () => {
  const cases: [string, string, string, string][] = [
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      "Chrome",
      "Windows",
      "desktop",
    ],
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0",
      "Edge",
      "Windows",
      "desktop",
    ],
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
      "Safari",
      "iOS",
      "mobile",
    ],
    [
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
      "Safari",
      "macOS",
      "desktop",
    ],
    [
      "Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0",
      "Firefox",
      "Linux",
      "desktop",
    ],
    [
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
      "Chrome",
      "Android",
      "mobile",
    ],
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.0.0 Mobile/15E148 Safari/604.1",
      "Chrome",
      "iOS",
      "mobile",
    ],
  ];

  test.each(cases)("%#: reads browser, OS and device type", (ua, browser, os, device) => {
    expect(parseUserAgent(ua)).toEqual({ browser, os, device } as never);
  });

  test("falls back to Unknown for empty or odd agents", () => {
    expect(parseUserAgent(undefined)).toEqual({
      browser: "Unknown",
      os: "Unknown",
      device: "desktop",
    });
    expect(parseUserAgent("curl/8.0")).toMatchObject({ browser: "Unknown" });
  });
});

describe("locationFromHeaders", () => {
  test("joins city and country", () => {
    expect(
      locationFromHeaders({ "cf-ipcity": "Kottayam", "cf-ipcountry": "in" }),
    ).toBe("Kottayam, IN");
  });

  test("uses the country alone when the city is missing", () => {
    expect(locationFromHeaders({ "cf-ipcountry": "IN" })).toBe("IN");
  });

  test("ignores unknown country codes and missing headers", () => {
    expect(locationFromHeaders({ "cf-ipcountry": "XX" })).toBeNull();
    expect(locationFromHeaders({ "cf-ipcountry": "T1" })).toBeNull();
    expect(locationFromHeaders({})).toBeNull();
  });

  test("strips control characters and caps the city length", () => {
    expect(
      locationFromHeaders({ "cf-ipcity": "Ko\u0000tta\nyam", "cf-ipcountry": "IN" }),
    ).toBe("Kottayam, IN");
    const long = locationFromHeaders({ "cf-ipcity": "x".repeat(200) });
    expect(long?.length).toBe(60);
  });
});

describe("addSession", () => {
  test("puts the new sign-in first", () => {
    const list = addSession(
      [session("old", daysAgo(2))],
      session("new", daysAgo(0)),
      NOW,
    );
    expect(list.map((s) => s.id)).toEqual(["new", "old"]);
  });

  test("starts a list from null", () => {
    expect(addSession(null, session("a", daysAgo(0)), NOW)).toHaveLength(1);
  });

  test("drops sessions past the 30 day token lifetime on a new login", () => {
    const list = addSession(
      [session("stale", daysAgo(31)), session("fresh", daysAgo(29))],
      session("new", daysAgo(0)),
      NOW,
    );
    expect(list.map((s) => s.id)).toEqual(["new", "fresh"]);
  });

  test("drops entries with a broken timestamp", () => {
    const list = addSession(
      [session("bad", "not a date")],
      session("new", daysAgo(0)),
      NOW,
    );
    expect(list.map((s) => s.id)).toEqual(["new"]);
  });

  test("keeps only the newest 10", () => {
    const existing = Array.from({ length: 12 }, (_, i) =>
      session(`s${i}`, new Date(NOW - (i + 1) * 3_600_000).toISOString()),
    );
    const list = addSession(existing, session("new", daysAgo(0)), NOW);
    expect(list).toHaveLength(MAX_SESSIONS);
    expect(list[0]!.id).toBe("new");
    expect(list.at(-1)!.id).toBe("s8");
  });

  test("exactly 30 days old is expired", () => {
    const edge = new Date(NOW - SESSION_TTL_MS).toISOString();
    const list = addSession([session("edge", edge)], session("new", daysAgo(0)), NOW);
    expect(list.map((s) => s.id)).toEqual(["new"]);
  });
});

interface FakeTx {
  written: UserSession[][];
}

function mockTransaction(existing: UserSession[] | null): FakeTx {
  const captured: FakeTx = { written: [] };
  const tx = {
    select: () => ({
      from: () => ({
        where: () => ({
          for: async () => [{ sessions: existing }],
        }),
      }),
    }),
    update: () => ({
      set: (values: { sessions: UserSession[] }) => {
        captured.written.push(values.sessions);
        return { where: async () => [] };
      },
    }),
  };
  spyOn(db, "transaction").mockImplementation((async (
    callback: (client: typeof tx) => Promise<unknown>,
  ) => callback(tx)) as never);
  return captured;
}

const fakeRequest = (headers: Record<string, string>) =>
  ({
    headers,
    log: { error: mock() },
  }) as never;

describe("startSession", () => {
  test("stores a label-only record and returns its id", async () => {
    const captured = mockTransaction([session("old", new Date().toISOString())]);
    const sid = await startSession(
      USER_ID,
      fakeRequest({
        "user-agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
        "cf-ipcity": "Kottayam",
        "cf-ipcountry": "IN",
        "x-forwarded-for": "203.0.113.9",
      }),
    );
    expect(sid).toMatch(/^[0-9a-f-]{36}$/);
    const [written] = captured.written;
    expect(written?.[0]).toMatchObject({
      id: sid,
      browser: "Chrome",
      os: "Windows",
      device: "desktop",
      location: "Kottayam, IN",
    });
    expect(written).toHaveLength(2);
    expect(JSON.stringify(written)).not.toContain("203.0.113.9");
    expect(JSON.stringify(written)).not.toContain("Mozilla");
  });

  test("a database failure never blocks the login", async () => {
    spyOn(db, "transaction").mockRejectedValue(new Error("db down"));
    const request = fakeRequest({});
    const sid = await startSession(USER_ID, request);
    expect(sid).toMatch(/^[0-9a-f-]{36}$/);
    expect((request as { log: { error: ReturnType<typeof mock> } }).log.error).toHaveBeenCalled();
  });
});

describe("GET /api/auth/sessions", () => {
  async function readyApp() {
    const app = buildApp();
    await app.ready();
    return app;
  }

  function mockSessions(rows: UserSession[] | null) {
    spyOn(db, "select").mockImplementation((() => ({
      from: () => ({ where: async () => [{ sessions: rows }] }),
    })) as never);
  }

  test("requires authentication", async () => {
    mockSessions([]);
    const app = await readyApp();
    const res = await app.inject({ method: "GET", url: "/api/auth/sessions" });
    expect(res.statusCode).toBe(401);
  });

  test("lists active devices newest first and marks this one", async () => {
    mockSessions([
      session("a", new Date(Date.now() - 3 * 86_400_000).toISOString()),
      { ...session("b", new Date().toISOString()), os: "iOS", browser: "Safari", device: "mobile", location: "Kochi, IN" },
      session("expired", new Date(Date.now() - 40 * 86_400_000).toISOString()),
    ]);
    const app = await readyApp();
    const token = app.jwt.sign({ id: USER_ID, email: "a@b.co", type: "individual", sid: "a" });
    const res = await app.inject({
      method: "GET",
      url: "/api/auth/sessions",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    const { sessions } = res.json();
    expect(sessions.map((s: { id: string }) => s.id)).toEqual(["b", "a"]);
    expect(sessions[0]).toMatchObject({
      browser: "Safari",
      os: "iOS",
      device: "mobile",
      location: "Kochi, IN",
      current: false,
    });
    expect(sessions[1].current).toBe(true);
  });

  test("a token from before sessions existed marks nothing as current", async () => {
    mockSessions([session("a", new Date().toISOString())]);
    const app = await readyApp();
    const token = app.jwt.sign({ id: USER_ID, email: "a@b.co", type: "individual" });
    const res = await app.inject({
      method: "GET",
      url: "/api/auth/sessions",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.json().sessions.every((s: { current: boolean }) => !s.current)).toBe(true);
  });

  test("returns an empty list when the user has no sessions yet", async () => {
    mockSessions(null);
    const app = await readyApp();
    const token = app.jwt.sign({ id: USER_ID, email: "a@b.co", type: "individual" });
    const res = await app.inject({
      method: "GET",
      url: "/api/auth/sessions",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.json()).toEqual({ sessions: [] });
  });
});
