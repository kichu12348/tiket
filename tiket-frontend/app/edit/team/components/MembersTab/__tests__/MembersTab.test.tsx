import {
  describe,
  expect,
  test,
  mock,
  spyOn,
  beforeEach,
  afterEach,
} from "bun:test";
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import type {
  EventRole,
  HostInvitation,
  InviteHostPayload,
  InviteHostResult,
  TeamMember,
  UpdateTeamMemberPayload,
} from "@/types/team";
import { toast } from "sonner";
import * as teamApi from "@/api/team";
import MembersTab from "../index";

const EVENT_ID = "evt-1";

const role: EventRole = {
  id: "role-1",
  eventId: EVENT_ID,
  name: "Co-host",
  permissions: ["manage_team"],
  createdAt: "2030-01-01T00:00:00.000Z",
};

const makeMember = (overrides: Partial<TeamMember> = {}): TeamMember => ({
  id: "member-1",
  eventId: EVENT_ID,
  userId: "user-1",
  roleId: role.id,
  isPublic: true,
  displayTitle: "Speaker",
  createdAt: "2030-01-01T00:00:00.000Z",
  user: { id: "user-1", name: "Alice Walker", email: "alice@example.com" },
  role: { id: role.id, name: role.name },
  ...overrides,
});

const makeInvitation = (
  overrides: Partial<HostInvitation> = {},
): HostInvitation => ({
  id: "inv-1",
  eventId: EVENT_ID,
  email: "bob@example.com",
  roleId: role.id,
  isPublic: true,
  displayTitle: null,
  status: "pending",
  invitedBy: "user-0",
  expiresAt: "2030-01-08T00:00:00.000Z",
  acceptedAt: null,
  createdAt: "2030-01-01T00:00:00.000Z",
  role: { id: role.id, name: role.name },
  ...overrides,
});

let mockMembers: TeamMember[] = [];
let mockInvitations: HostInvitation[] = [];

const updateTeamMemberImpl = async (
  _eventId: string,
  _memberId: string,
  _payload: UpdateTeamMemberPayload,
): Promise<TeamMember> => makeMember();

const inviteHostImpl = async (
  _eventId: string,
  payload: InviteHostPayload,
): Promise<InviteHostResult> => ({
  ...makeInvitation({
    id: "inv-fresh",
    email: payload.email,
    isPublic: payload.isPublic ?? true,
    displayTitle: payload.displayTitle ?? null,
  }),
  inviteUrl: "https://app.test/invites/host?token=fresh",
  emailSent: true,
});

const writeText = mock(async (_value: string) => undefined);

function installSpies() {
  return {
    mockUpdateTeamMember: spyOn(teamApi, "updateTeamMember").mockImplementation(
      updateTeamMemberImpl,
    ),
    mockRevokeHostInvitation: spyOn(
      teamApi,
      "revokeHostInvitation",
    ).mockImplementation(async () => ({ message: "ok" })),
    mockInviteHost: spyOn(teamApi, "inviteHost").mockImplementation(
      inviteHostImpl,
    ),
    getMembers: spyOn(teamApi, "getTeamMembers").mockImplementation(
      async () => [...mockMembers],
    ),
    getRoles: spyOn(teamApi, "getRoles").mockImplementation(async () => [role]),
    getInvitations: spyOn(teamApi, "getHostInvitations").mockImplementation(
      async () => [...mockInvitations],
    ),
    removeMember: spyOn(teamApi, "removeTeamMember").mockImplementation(
      async () => ({ message: "ok" }),
    ),
    toastSuccess: spyOn(toast, "success").mockImplementation(() => 1),
    toastError: spyOn(toast, "error").mockImplementation(() => 1),
    toastWarning: spyOn(toast, "warning").mockImplementation(() => 1),
  };
}
describe("MembersTab", () => {
  let spies: ReturnType<typeof installSpies>;

  beforeEach(() => {
    mockMembers = [makeMember()];
    mockInvitations = [makeInvitation()];
    spies = installSpies();
    writeText.mockClear();
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
  });

  afterEach(() => {
    for (const spy of Object.values(spies)) spy.mockRestore();
  });
  test("toggles a member's public visibility", async () => {
    render(<MembersTab eventId={EVENT_ID} />);
    const toggle = await screen.findByTestId("member-public-switch-member-1");
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByText("Speaker")).toBeDefined();

    fireEvent.click(toggle);

    await waitFor(() => {
      expect(spies.mockUpdateTeamMember).toHaveBeenCalledTimes(1);
    });
    expect(spies.mockUpdateTeamMember.mock.calls[0]).toEqual([
      EVENT_ID,
      "member-1",
      { isPublic: false },
    ]);
    await waitFor(() => {
      expect(toggle.getAttribute("aria-checked")).toBe("false");
      expect(spies.toastSuccess).toHaveBeenCalled();
    });
  });

  test("reverts the toggle and shows an error when the update fails", async () => {
    spies.mockUpdateTeamMember.mockImplementationOnce(async () => {
      throw new Error("boom");
    });
    render(<MembersTab eventId={EVENT_ID} />);
    const toggle = await screen.findByTestId("member-public-switch-member-1");

    fireEvent.click(toggle);

    await waitFor(() => {
      expect(spies.toastError).toHaveBeenCalledWith("boom");
    });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
  });

  test("lists pending invitations and revokes one", async () => {
    render(<MembersTab eventId={EVENT_ID} />);
    const row = await screen.findByTestId("pending-invitation-inv-1");
    expect(row.textContent).toContain("bob@example.com");
    expect(row.textContent).toContain("Co-host");
    expect(row.textContent).toContain("Public Host");

    mockInvitations = [];
    fireEvent.click(screen.getByTestId("revoke-invitation-inv-1"));

    await waitFor(() => {
      expect(spies.mockRevokeHostInvitation).toHaveBeenCalledWith(
        EVENT_ID,
        "inv-1",
      );
    });
    await waitFor(() => {
      expect(screen.queryByTestId("pending-invitation-inv-1")).toBeNull();
    });
  });

  test("does not list invitations that are no longer pending", async () => {
    mockInvitations = [makeInvitation({ status: "revoked" })];
    render(<MembersTab eventId={EVENT_ID} />);
    await screen.findByText("Alice Walker");
    expect(screen.queryByTestId("pending-invitations")).toBeNull();
  });

  test("copy link issues a fresh link for an older invitation and copies it", async () => {
    render(<MembersTab eventId={EVENT_ID} />);
    fireEvent.click(await screen.findByTestId("copy-invitation-inv-1"));

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        "https://app.test/invites/host?token=fresh",
      );
    });
    expect(spies.mockInviteHost.mock.calls[0]).toEqual([
      EVENT_ID,
      { email: "bob@example.com", roleId: role.id, isPublic: true },
    ]);
  });

  test("invite modal sends an email invitation with title and visibility", async () => {
    render(<MembersTab eventId={EVENT_ID} />);
    fireEvent.click(await screen.findByTestId("invite-member-btn"));

    fireEvent.change(await screen.findByTestId("member-email-input"), {
      target: { value: "carol@example.com" },
    });
    fireEvent.change(screen.getByTestId("member-display-title-input"), {
      target: { value: "Co-organizer" },
    });
    const publicSwitch = screen.getByTestId("invite-public-switch");
    expect(publicSwitch.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(publicSwitch);
    fireEvent.click(screen.getByTestId("member-submit-btn"));

    await waitFor(() => {
      expect(spies.mockInviteHost).toHaveBeenCalledTimes(1);
    });
    expect(spies.mockInviteHost.mock.calls[0]).toEqual([
      EVENT_ID,
      {
        email: "carol@example.com",
        roleId: role.id,
        isPublic: false,
        displayTitle: "Co-organizer",
      },
    ]);
    await waitFor(() => {
      expect(spies.toastSuccess).toHaveBeenCalledWith(
        "Invitation sent to carol@example.com",
      );
    });
  });

  test("invite modal lets the host pick a role and blocks sending without an email", async () => {
    const secondRole: EventRole = {
      ...role,
      id: "role-2",
      name: "Door Staff",
      permissions: ["scan_tickets"],
    };
    spies.getRoles.mockImplementation(async () => [role, secondRole]);
    render(<MembersTab eventId={EVENT_ID} />);
    fireEvent.click(await screen.findByTestId("invite-member-btn"));

    const submit = (await screen.findByTestId(
      "member-submit-btn",
    )) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    expect(
      screen.getByTestId("invite-role-role-1").getAttribute("aria-checked"),
    ).toBe("true");
    expect(screen.getByText("Scan Tickets")).toBeDefined();

    fireEvent.click(screen.getByTestId("invite-role-role-2"));
    expect(
      screen.getByTestId("invite-role-role-2").getAttribute("aria-checked"),
    ).toBe("true");

    fireEvent.change(screen.getByTestId("member-email-input"), {
      target: { value: "dave@example.com" },
    });
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);

    await waitFor(() => {
      expect(spies.mockInviteHost).toHaveBeenCalledTimes(1);
    });
    expect(spies.mockInviteHost.mock.calls[0]).toEqual([
      EVENT_ID,
      { email: "dave@example.com", roleId: "role-2", isPublic: true },
    ]);
  });
});
