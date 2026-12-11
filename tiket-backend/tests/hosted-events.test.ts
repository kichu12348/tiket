import { describe, expect, test } from "bun:test";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { spyOn } from "bun:test";
import db from "../src/db";
import { getHostedEvents, splitHostedEvents } from "../src/services/hosted-events.service";

type Row = Parameters<typeof splitHostedEvents>[0][number];

const NOW = new Date("2026-06-15T12:00:00.000Z");
const day = 86_400_000;

const row = (
  slug: string,
  startOffsetDays: number,
  durationHours = 2,
  overrides: Partial<Row> = {},
): Row => ({
  title: slug,
  slug,
  coverImage: null,
  theme: null,
  startDate: new Date(NOW.getTime() + startOffsetDays * day),
  endDate: new Date(NOW.getTime() + startOffsetDays * day + durationHours * 3_600_000),
  timezone: "UTC",
  locationType: "offline",
  locationDetails: null,
  ...overrides,
});

describe("splitHostedEvents", () => {
  test("upcoming soonest first, past most recent first", () => {
    const result = splitHostedEvents(
      [row("p2", -20), row("p1", -2), row("u1", 1), row("u2", 5)],
      NOW,
    );
    expect(result.upcoming.map((e) => e.slug)).toEqual(["u1", "u2"]);
    expect(result.past.map((e) => e.slug)).toEqual(["p1", "p2"]);
    expect(result.hostedCount).toBe(4);
  });

  test("an event that has started but not ended counts as upcoming", () => {
    const running = row("running", -0.05, 5);
    expect(splitHostedEvents([running], NOW).upcoming).toHaveLength(1);
  });

  test("an event ending exactly now is still upcoming; one second later it is past", () => {
    const edge: Row = {
      ...row("edge", -1),
      endDate: new Date(NOW.getTime()),
    };
    expect(splitHostedEvents([edge], NOW).upcoming).toHaveLength(1);
    expect(splitHostedEvents([edge], new Date(NOW.getTime() + 1000)).past).toHaveLength(1);
  });

  test("caps the lists but counts everything scanned", () => {
    // The query returns rows oldest first.
    const rows = [
      ...Array.from({ length: 60 }, (_, i) => row(`u${i}`, 1 + i)),
      ...Array.from({ length: 120 }, (_, i) => row(`p${i}`, -1 - i)),
    ].sort((a, b) => a.startDate.getTime() - b.startDate.getTime());
    const result = splitHostedEvents(rows, NOW);
    expect(result.upcoming).toHaveLength(50);
    expect(result.past).toHaveLength(100);
    expect(result.hostedCount).toBe(180);
    expect(result.past[0]!.slug).toBe("p0");
  });

  test("online events never expose a venue", () => {
    const [event] = splitHostedEvents(
      [row("talk", 1, 1, { locationType: "online", locationDetails: { name: "Zoom" } })],
      NOW,
    ).upcoming;
    expect(event!.locationName).toBeNull();
  });

  test("venue name only; ignores malformed details and blank names", () => {
    const names = splitHostedEvents(
      [
        row("a", 1, 1, { locationDetails: { name: "  Hall  ", address: "secret" } }),
        row("b", 2, 1, { locationDetails: { name: "   " } }),
        row("c", 3, 1, { locationDetails: "not an object" }),
        row("d", 4, 1, { locationDetails: { name: 42 } }),
        row("e", 5, 1, { locationDetails: null }),
      ],
      NOW,
    ).upcoming.map((e) => e.locationName);
    expect(names).toEqual(["Hall", null, null, null, null]);
  });

  test("shapes dates as ISO strings and exposes only listed fields", () => {
    const [event] = splitHostedEvents(
      [row("x", 1, 1, { theme: { color: "#123456" }, coverImage: "c.png" })],
      NOW,
    ).upcoming;
    expect(Object.keys(event!).sort()).toEqual([
      "coverImage",
      "endDate",
      "locationName",
      "locationType",
      "slug",
      "startDate",
      "themeColor",
      "timezone",
      "title",
    ]);
    expect(event!.startDate).toBe(new Date(NOW.getTime() + day).toISOString());
    expect(event!.themeColor).toBe("#123456");
  });

  test("an empty list is fine", () => {
    expect(splitHostedEvents([], NOW)).toEqual({ hostedCount: 0, upcoming: [], past: [] });
  });
});

describe("getHostedEvents query", () => {
  function queue(results: unknown[][]) {
    const wheres: SQL[] = [];
    const left = [...results];
    spyOn(db, "select").mockImplementation((() => {
      const result = left.shift() ?? [];
      const proxy: object = new Proxy(
        {},
        {
          get(_t, prop) {
            if (prop === "then") {
              return (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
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

  test("only public team memberships and shown statuses are queried", async () => {
    const wheres = queue([[{ eventId: "e1" }], []]);
    await getHostedEvents("user-1", NOW);
    const team = new PgDialect().sqlToQuery(wheres[0]!);
    expect(team.sql).toContain("is_public");
    expect(team.params).toContain("user-1");
    const events = new PgDialect().sqlToQuery(wheres[1]!);
    expect(events.params).toEqual(expect.arrayContaining(["published", "completed", "e1", "user-1"]));
    expect(events.params).not.toContain("draft");
    expect(events.params).not.toContain("cancelled");
    expect(events.sql).toContain("show_creator_as_host");
  });

  test("works with no team memberships", async () => {
    const wheres = queue([[], []]);
    const result = await getHostedEvents("user-1", NOW);
    expect(result).toEqual({ hostedCount: 0, upcoming: [], past: [] });
    expect(new PgDialect().sqlToQuery(wheres[1]!).params).toContain("user-1");
  });
});
