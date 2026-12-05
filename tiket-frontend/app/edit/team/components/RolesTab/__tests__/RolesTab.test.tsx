import {
  describe,
  expect,
  test,
  spyOn,
  beforeEach,
  afterEach,
} from "bun:test";
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import type { CreateRolePayload, EventRole, UpdateRolePayload } from "@/types/team";
import { toast } from "sonner";
import * as teamApi from "@/api/team";
import { ALL_PERMISSION_IDS } from "../../../functions/permissions";
import RolesTab from "../index";

const EVENT_ID = "evt-1";

const makeRole = (overrides: Partial<EventRole> = {}): EventRole => ({
  id: "role-1",
  eventId: EVENT_ID,
  name: "Door Staff",
  permissions: ["scan_tickets"],
  createdAt: "2030-01-01T00:00:00.000Z",
  ...overrides,
});

let mockRoles: EventRole[] = [];

function installSpies() {
  return {
    getRoles: spyOn(teamApi, "getRoles").mockImplementation(async () => [
      ...mockRoles,
    ]),
    createRole: spyOn(teamApi, "createRole").mockImplementation(
      async (_eventId: string, payload: CreateRolePayload) =>
        makeRole({ id: "role-new", ...payload }),
    ),
    updateRole: spyOn(teamApi, "updateRole").mockImplementation(
      async (_eventId: string, _roleId: string, payload: UpdateRolePayload) =>
        makeRole({ ...payload }),
    ),
    toastSuccess: spyOn(toast, "success").mockImplementation(() => 1),
    toastError: spyOn(toast, "error").mockImplementation(() => 1),
  };
}

describe("RolesTab role modal", () => {
  let spies: ReturnType<typeof installSpies>;

  beforeEach(() => {
    mockRoles = [makeRole()];
    spies = installSpies();
    // Other test files mock this module, so call history may carry over.
    spies.createRole.mockClear();
    spies.updateRole.mockClear();
  });

  afterEach(() => {
    for (const spy of Object.values(spies)) spy.mockRestore();
  });

  test("create is disabled until a name is entered, then saves selected permissions", async () => {
    render(<RolesTab eventId={EVENT_ID} />);
    fireEvent.click(await screen.findByTestId("create-role-btn"));

    const submit = (await screen.findByTestId(
      "role-submit-btn",
    )) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    expect(screen.getByTestId("role-perm-count").textContent).toBe(
      `0 of ${ALL_PERMISSION_IDS.length} selected`,
    );

    fireEvent.change(screen.getByTestId("role-name-input"), {
      target: { value: "Volunteer" },
    });
    fireEvent.click(screen.getByTestId("perm-checkbox-view_guests"));
    fireEvent.click(screen.getByTestId("perm-checkbox-scan_tickets"));
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);

    await waitFor(() => {
      expect(spies.createRole).toHaveBeenCalledTimes(1);
    });
    expect(spies.createRole.mock.calls[0]).toEqual([
      EVENT_ID,
      { name: "Volunteer", permissions: ["view_guests", "scan_tickets"] },
    ]);
    await waitFor(() => {
      expect(spies.toastSuccess).toHaveBeenCalledWith(
        "Role created successfully",
      );
    });
    expect(screen.queryByTestId("role-name-input")).toBeNull();
  });

  test("select all toggles every permission and offers to clear them", async () => {
    render(<RolesTab eventId={EVENT_ID} />);
    fireEvent.click(await screen.findByTestId("create-role-btn"));

    const toggleAll = await screen.findByTestId("role-select-all");
    expect(toggleAll.textContent).toBe("Select all");
    fireEvent.click(toggleAll);

    expect(screen.getByTestId("role-perm-count").textContent).toBe(
      `${ALL_PERMISSION_IDS.length} of ${ALL_PERMISSION_IDS.length} selected`,
    );
    expect(screen.getByTestId("role-select-all").textContent).toBe("Clear all");

    fireEvent.click(screen.getByTestId("role-select-all"));
    expect(screen.getByTestId("role-perm-count").textContent).toBe(
      `0 of ${ALL_PERMISSION_IDS.length} selected`,
    );
  });

  test("editing prefills the role and saves changes", async () => {
    render(<RolesTab eventId={EVENT_ID} />);
    fireEvent.click(await screen.findByTitle("Edit Role"));

    const nameInput = (await screen.findByTestId(
      "role-name-input",
    )) as HTMLInputElement;
    expect(nameInput.value).toBe("Door Staff");
    expect(
      screen
        .getByTestId("perm-checkbox-scan_tickets")
        .getAttribute("aria-checked"),
    ).toBe("true");

    fireEvent.change(nameInput, { target: { value: "Gate Lead" } });
    fireEvent.click(screen.getByTestId("role-submit-btn"));

    await waitFor(() => {
      expect(spies.updateRole).toHaveBeenCalledTimes(1);
    });
    expect(spies.updateRole.mock.calls[0]).toEqual([
      EVENT_ID,
      "role-1",
      { name: "Gate Lead", permissions: ["scan_tickets"] },
    ]);
  });

  test("cancel closes the modal without saving", async () => {
    render(<RolesTab eventId={EVENT_ID} />);
    fireEvent.click(await screen.findByTestId("create-role-btn"));
    await screen.findByTestId("role-name-input");

    fireEvent.click(screen.getByText("Cancel"));

    expect(screen.queryByTestId("role-name-input")).toBeNull();
    expect(spies.createRole).not.toHaveBeenCalled();
  });
});
