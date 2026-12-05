import { describe, expect, test } from "bun:test";
import {
  ALL_PERMISSION_IDS,
  getPermissionLabel,
  summarizeRolePermissions,
} from "../permissions";

describe("permissions helpers", () => {
  test("every permission id is unique", () => {
    expect(new Set(ALL_PERMISSION_IDS).size).toBe(ALL_PERMISSION_IDS.length);
  });

  test("getPermissionLabel falls back to the raw id", () => {
    expect(getPermissionLabel("view_guests")).toBe("View Guests");
    expect(getPermissionLabel("legacy_permission")).toBe("legacy_permission");
  });

  test("summarizeRolePermissions previews the first labels", () => {
    expect(summarizeRolePermissions({ permissions: [] })).toBe(
      "No permissions",
    );
    expect(summarizeRolePermissions({ permissions: ["scan_tickets"] })).toBe(
      "Scan Tickets",
    );
    expect(
      summarizeRolePermissions({
        permissions: ["manage_tickets", "view_guests", "scan_tickets", "manage_team"],
      }),
    ).toBe("Manage Tickets, View Guests +2 more");
  });
});
