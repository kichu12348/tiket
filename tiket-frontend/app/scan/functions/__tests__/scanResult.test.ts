import { describe, expect, test } from "bun:test";
import type { ScanResultPayload } from "@/types/operations";
import {
  buildErrorResult,
  buildSuccessResult,
  formatScanTime,
  getScanErrorMessage,
  getScanTitle,
  normalizeCode,
} from "../scanResult";

const payload: ScanResultPayload = {
  message: "Attendee checked in (#1 today, 1 total).",
  status: "used",
  checkInDate: "2030-01-01",
  todayCheckInCount: 1,
  totalCheckIns: 1,
  checkedInAt: "2030-01-01T10:00:00.000Z",
  ticket: { id: "tkt-1", status: "used" },
};

describe("scan result helpers", () => {
  test("normalizeCode trims and upper-cases", () => {
    expect(normalizeCode("  exo-1001 ")).toBe("EXO-1001");
  });

  test("buildSuccessResult carries the ticket id and counts", () => {
    const result = buildSuccessResult("EXO-1001", payload);
    expect(result.status).toBe("success");
    expect(result.ticketId).toBe("tkt-1");
    expect(result.todayCheckInCount).toBe(1);
    expect(result.message).toContain("checked in");
  });

  test("getScanErrorMessage prefers the API error over the generic message", () => {
    expect(
      getScanErrorMessage({
        response: { data: { error: "Ticket has already been checked in." } },
        message: "Request failed with status code 409",
      }),
    ).toBe("Ticket has already been checked in.");
    expect(getScanErrorMessage(new Error("Network Error"))).toBe(
      "Network Error",
    );
    expect(getScanErrorMessage(null)).toBe(
      "This ticket could not be checked in.",
    );
  });

  test("buildErrorResult has no ticket id so it cannot be undone", () => {
    const result = buildErrorResult("EXO-9", new Error("Ticket not found."));
    expect(result.status).toBe("error");
    expect(result.ticketId).toBeUndefined();
    expect(result.message).toBe("Ticket not found.");
  });

  test("getScanTitle falls back to the code until the guest is known", () => {
    const result = buildSuccessResult("EXO-1001", payload);
    expect(getScanTitle(result)).toBe("EXO-1001");
    expect(getScanTitle({ ...result, attendeeName: "Alice Johnson" })).toBe(
      "Alice Johnson",
    );
  });

  test("formatScanTime tolerates invalid dates", () => {
    expect(formatScanTime("not-a-date")).toBe("");
    expect(formatScanTime("2030-01-01T10:00:00.000Z")).not.toBe("");
  });
});
