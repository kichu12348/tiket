import { describe, expect, test } from "bun:test";
import type { EventInsightsData, TierBreakdownItem } from "@/types/attendee";
import { getAttentionItems, getVenueLabel, hasVenue } from "../attention";
import { prepareQrSvg, qrFileName } from "../qr";
import { getShareTargets } from "../share";
import { buildTierSegments } from "../tiers";

const tier = (overrides: Partial<TierBreakdownItem> = {}): TierBreakdownItem => ({
  ticketTypeId: "t1",
  name: "General",
  sold: 10,
  capacity: 50,
  revenuePaise: 0,
  checkedIn: 0,
  ...overrides,
});

const insights = (
  tiers: TierBreakdownItem[],
  pending = 0,
): EventInsightsData =>
  ({
    summary: { pendingApprovalCount: pending },
    tierBreakdown: tiers,
  }) as unknown as EventInsightsData;

const liveEvent = {
  status: "published" as const,
  locationType: "offline" as const,
  locationDetails: { name: "Hall A" },
};

describe("hasVenue", () => {
  test("online events never need a venue", () => {
    expect(
      hasVenue({ status: "draft", locationType: "online", locationDetails: null }),
    ).toBe(true);
  });

  test("an in-person event needs a name, address or link", () => {
    expect(hasVenue({ ...liveEvent, locationDetails: null })).toBe(false);
    expect(hasVenue({ ...liveEvent, locationDetails: {} })).toBe(false);
    expect(hasVenue({ ...liveEvent, locationDetails: { address: "1 Main" } })).toBe(
      true,
    );
  });
});

describe("string-encoded location details", () => {
  const base = { status: "published" as const, locationType: "offline" as const };

  test("reads a JSON string and a plain string", () => {
    const json = { ...base, locationDetails: JSON.stringify({ name: "Palace Grounds" }) };
    expect(hasVenue(json as never)).toBe(true);
    expect(getVenueLabel(json as never)).toBe("Palace Grounds");

    const plain = { ...base, locationDetails: "Town Hall" };
    expect(getVenueLabel(plain as never)).toBe("Town Hall");
  });

  test("an empty string or empty object counts as missing", () => {
    expect(hasVenue({ ...base, locationDetails: "  " } as never)).toBe(false);
    expect(hasVenue({ ...base, locationDetails: "{}" } as never)).toBe(false);
    expect(getVenueLabel({ ...base, locationDetails: null })).toBe(
      "Venue to be announced",
    );
  });
});

describe("getAttentionItems", () => {
  test("returns nothing when all is well", () => {
    expect(getAttentionItems(liveEvent, insights([tier()]))).toEqual([]);
  });

  test("puts approvals first and lists every problem", () => {
    const items = getAttentionItems(
      { status: "draft", locationType: "offline", locationDetails: null },
      insights([], 2),
    );
    expect(items.map((item) => item.kind)).toEqual([
      "approvals",
      "location",
      "tickets",
      "publish",
    ]);
    expect(items[0]!.message).toContain("2 registrations are");
  });

  test("flags sold-out tiers but not unlimited ones", () => {
    const items = getAttentionItems(
      liveEvent,
      insights([
        tier({ sold: 50, capacity: 50 }),
        tier({ ticketTypeId: "t2", sold: 500, capacity: null }),
      ]),
    );
    expect(items.map((item) => item.kind)).toEqual(["soldOut"]);
    expect(items[0]!.message).toBe("1 ticket tier is sold out.");
  });

  test("does not claim tickets are missing before insights load", () => {
    expect(getAttentionItems(liveEvent, null)).toEqual([]);
  });
});

describe("getShareTargets", () => {
  test("encodes the title and link", () => {
    const targets = getShareTargets("Summit & Expo", "https://x.test/a?b=1");
    const whatsapp = targets.find((target) => target.id === "whatsapp")!;
    expect(whatsapp.href).toBe(
      "https://wa.me/?text=Summit%20%26%20Expo%20https%3A%2F%2Fx.test%2Fa%3Fb%3D1",
    );
    expect(targets.map((target) => target.id)).toEqual([
      "whatsapp",
      "x",
      "linkedin",
      "email",
    ]);
  });
});

describe("buildTierSegments", () => {
  test("sizes segments against capacity so unsold seats stay empty", () => {
    const segments = buildTierSegments(
      [tier({ sold: 25 }), tier({ ticketTypeId: "t2", sold: 25 })],
      100,
    );
    expect(segments.map((segment) => segment.widthPercent)).toEqual([25, 25]);
  });

  test("fills the bar by sold total when there is no capacity", () => {
    const segments = buildTierSegments(
      [tier({ sold: 30 }), tier({ ticketTypeId: "t2", sold: 10 })],
      null,
    );
    expect(segments.map((segment) => segment.widthPercent)).toEqual([75, 25]);
  });

  test("handles an empty event and cycles tones", () => {
    expect(buildTierSegments([tier({ sold: 0 })], null)[0]!.widthPercent).toBe(0);
    const many = Array.from({ length: 7 }, (_, i) =>
      tier({ ticketTypeId: `t${i}`, sold: 1 }),
    );
    expect(buildTierSegments(many, 10).map((segment) => segment.tone)).toEqual([
      0, 1, 2, 3, 4, 0, 1,
    ]);
  });
});

describe("QR export", () => {
  test("pins currentColor to black and adds the svg namespace", () => {
    const out = prepareQrSvg('<svg width="10"><path fill="currentColor" d="M0 0"/></svg>');
    expect(out).not.toContain("currentColor");
    expect(out).toContain('fill="#000000"');
    expect(out).toContain('xmlns="http://www.w3.org/2000/svg"');
  });

  test("does not add the namespace twice", () => {
    const out = prepareQrSvg('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    expect(out.match(/xmlns=/g)?.length).toBe(1);
  });

  test("builds a safe file name from the slug", () => {
    expect(qrFileName("global-ai-summit-2026")).toBe("global-ai-summit-2026-qr.png");
    expect(qrFileName("../bad slug")).toBe("badslug-qr.png");
    expect(qrFileName("")).toBe("event-qr.png");
  });
});
