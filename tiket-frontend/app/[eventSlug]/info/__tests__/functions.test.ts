import { describe, expect, test } from "bun:test";
import { buildReceiptRows } from "../components/ReceiptSection/functions/buildReceiptRows";
import { buildMapUrl } from "../components/LocationCard/functions/buildMapUrl";
import { getPrimaryPassId } from "../components/RegistrationHero/functions/getPrimaryPassId";
import { getTicketNote } from "../components/TicketList/components/TicketCard/functions/getTicketNote";
import {
  formatDateTime,
  formatSchedule,
  formatShortDate,
} from "../functions/formatSchedule";
import { getInfoView } from "../functions/getInfoView";
import { getStatusCopy } from "../functions/getStatusCopy";
import { lineItem, ticket } from "./fixtures";

describe("getInfoView", () => {
  const base = {
    isSignedIn: true,
    isHostOrTeam: false,
    isLoading: false,
    hasData: false,
    statusCode: undefined as number | undefined,
    error: null as string | null,
  };

  test("signed out wins over everything", () => {
    expect(getInfoView({ ...base, isSignedIn: false, isLoading: true })).toBe("signin");
  });
  test("a 401 means the login is no longer valid", () => {
    expect(getInfoView({ ...base, statusCode: 401, error: "Unauthorized" })).toBe("signin");
  });
  test("loading, then ready", () => {
    expect(getInfoView({ ...base, isLoading: true })).toBe("loading");
    expect(getInfoView({ ...base, hasData: true })).toBe("ready");
  });
  test("404 is not registered, or host for event team", () => {
    expect(getInfoView({ ...base, statusCode: 404, error: "x" })).toBe("not-registered");
    expect(
      getInfoView({ ...base, statusCode: 404, error: "x", isHostOrTeam: true }),
    ).toBe("host");
  });
  test("other failures are errors", () => {
    expect(getInfoView({ ...base, statusCode: 500, error: "boom" })).toBe("error");
  });
});

describe("getStatusCopy", () => {
  test("only mentions a refund when money was paid", () => {
    expect(getStatusCopy("declined", true).text).toContain("refunded");
    expect(getStatusCopy("declined", false).text).not.toContain("refund");
  });
  test("pending approval says it is not an entry pass", () => {
    expect(getStatusCopy("pending_approval", false).text).toContain(
      "not an entry pass",
    );
  });
});

describe("buildReceiptRows", () => {
  test("drops zero amounts and marks the discount as a deduction", () => {
    const rows = buildReceiptRows(
      lineItem({ unitPricePaise: 5000, discountPaise: 500, taxPaise: 0 }),
    );
    expect(rows.map((r) => r.key)).toEqual(["price", "discount"]);
    expect(rows.find((r) => r.key === "discount")?.isDeduction).toBe(true);
    expect(rows.find((r) => r.key === "price")?.isDeduction).toBe(false);
  });
  test("a free ticket has no rows", () => {
    expect(
      buildReceiptRows(lineItem({ unitPricePaise: 0, totalPaise: 0 })),
    ).toEqual([]);
  });
});

describe("formatSchedule", () => {
  test("uses the event timezone, not the viewer's", () => {
    const kolkata = formatSchedule(
      "2099-01-10T20:00:00.000Z",
      "2099-01-10T22:00:00.000Z",
      "Asia/Kolkata",
    );
    // 20:00 UTC is already the next day in Kolkata.
    expect(kolkata.dayNumber).toBe("11");
    expect(kolkata.timeLabel).toBe("1:30 AM - 3:30 AM");
    const newYork = formatSchedule(
      "2099-01-10T20:00:00.000Z",
      null,
      "America/New_York",
    );
    expect(newYork.dayNumber).toBe("10");
    expect(newYork.timeLabel).toBe("3:00 PM");
  });
  test("survives an unknown timezone and a bad date", () => {
    expect(() =>
      formatSchedule("2099-01-10T20:00:00.000Z", null, "Not/AZone"),
    ).not.toThrow();
    expect(formatSchedule("garbage", null, "UTC").dateLabel).toBe("Date TBA");
    expect(formatDateTime("garbage", "UTC")).toBe("garbage");
  });
});

describe("buildMapUrl", () => {
  const details = {
    name: "Hall A",
    address: "1 MG Road",
    city: null,
    state: null,
    country: null,
    link: null,
    placeId: null,
    lat: null,
    lng: null,
  };
  test("prefers coordinates, then the address", () => {
    expect(buildMapUrl({ ...details, lat: 9.9, lng: 76.2 })).toContain("query=9.9,76.2");
    expect(buildMapUrl(details)).toContain("query=1%20MG%20Road");
  });
  test("adds the place id when known", () => {
    expect(buildMapUrl({ ...details, placeId: "abc" })).toContain("&query_place_id=abc");
  });
  test("returns null with nothing to search", () => {
    expect(buildMapUrl(null)).toBeNull();
    expect(buildMapUrl({ ...details, name: null, address: null })).toBeNull();
  });
});

describe("formatShortDate", () => {
  test("uses the given timezone and falls back to the input", () => {
    // 20:00 UTC is already the next day in Kolkata.
    expect(formatShortDate("2099-01-10T20:00:00.000Z", "Asia/Kolkata")).toBe(
      "Jan 11, 2099",
    );
    expect(formatShortDate("garbage", "UTC")).toBe("garbage");
  });
});

describe("getPrimaryPassId", () => {
  test("is the ticket id when exactly one ticket can get you in", () => {
    expect(
      getPrimaryPassId([
        ticket({ id: "a", status: "active" }),
        ticket({ id: "b", status: "cancelled" }),
      ]),
    ).toBe("a");
    expect(getPrimaryPassId([ticket({ id: "u", status: "used" })])).toBe("u");
  });
  test("is null with none or several", () => {
    expect(getPrimaryPassId([])).toBeNull();
    expect(getPrimaryPassId([ticket({ status: "pending_approval" })])).toBeNull();
    expect(
      getPrimaryPassId([ticket({ id: "a" }), ticket({ id: "b" })]),
    ).toBeNull();
  });
});

describe("getTicketNote", () => {
  const refundRequest = {
    id: "rr-1",
    status: "pending" as const,
    amountPaise: 100000,
    createdAt: "2099-01-02T00:00:00.000Z",
  };
  test("is null when there is nothing to say", () => {
    expect(getTicketNote(ticket(), "Asia/Kolkata")).toBeNull();
  });
  test("shows only one note, check-in first, then transfer, then refund", () => {
    const all = ticket({
      checkedInAt: "2099-01-10T10:00:00.000Z",
      pendingTransferTo: "friend@example.com",
      refundRequest,
    });
    expect(getTicketNote(all, "Asia/Kolkata")?.testId).toBe("ticket-checked-in");
    expect(
      getTicketNote({ ...all, checkedInAt: null }, "Asia/Kolkata")?.testId,
    ).toBe("ticket-transfer-pending");
    expect(
      getTicketNote(
        { ...all, checkedInAt: null, pendingTransferTo: null },
        "Asia/Kolkata",
      )?.testId,
    ).toBe("ticket-refund-request");
  });
});