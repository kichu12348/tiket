import "@/happydom";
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
import { testRouterState } from "@/testing-library";
import api, { setClientToken } from "@/lib/api";
import * as authServer from "@/api/authServer";
import { API_ENDPOINTS } from "@/constants/config";
import type { HostInvitationLookup, HostInvitationStatus } from "@/types/team";
import HostInvitePage from "../page";

const TOKEN = "a".repeat(64);
const INVITED_EMAIL = "newbie@example.com";

const makeLookup = (
  overrides: {
    status?: HostInvitationStatus;
    accountExists?: boolean;
  } = {},
): HostInvitationLookup => ({
  accountExists: overrides.accountExists ?? false,
  invitation: {
    id: "inv-1",
    email: INVITED_EMAIL,
    status: overrides.status ?? "pending",
    expiresAt: "2030-01-08T00:00:00.000Z",
    isPublic: true,
    displayTitle: "Speaker",
    inviterName: "Olivia Organizer",
    role: { id: "role-1", name: "Co-host" },
    event: {
      id: "evt-1",
      title: "Global AI Summit",
      slug: "global-ai-summit",
      coverImage: null,
      startDate: "2030-06-01T09:00:00.000Z",
    },
  },
});

interface Scenario {
  lookup: HostInvitationLookup | "not-found";
  signedInEmail: string | null;
}

const navigate = mock();

function installSpies(scenario: Scenario) {
  const getSpy = spyOn(api, "get").mockImplementation((async (url: string) => {
    if (url === API_ENDPOINTS.TEAM.INVITATION_BY_TOKEN(TOKEN)) {
      if (scenario.lookup === "not-found") throw new Error("not found");
      return { data: scenario.lookup };
    }
    if (url === API_ENDPOINTS.AUTH.ME) {
      if (!scenario.signedInEmail) throw new Error("unauthorized");
      return {
        data: {
          user: {
            id: "user-1",
            name: "Someone",
            email: scenario.signedInEmail,
          },
        },
      };
    }
    return { data: {} };
  }) as never);
  const postSpy = spyOn(api, "post").mockImplementation((async (
    url: string,
  ) => {
    if (url === API_ENDPOINTS.TEAM.INVITATION_ACCEPT(TOKEN)) {
      return {
        data: {
          eventId: "evt-1",
          roleId: "role-1",
          message: "Invitation accepted.",
        },
      };
    }
    return { data: {} };
  }) as never);
  const otpSendSpy = spyOn(authServer, "otpSendServer").mockResolvedValue({
    message: "OTP sent successfully",
  });
  const otpVerifySpy = spyOn(authServer, "otpVerifyServer").mockResolvedValue({
    token: "jwt-invitee",
    message: "Login successful",
  });
  const logoutSpy = spyOn(authServer, "logoutServer").mockResolvedValue({
    message: "Logged out successfully",
  });
  const acceptCalls = () =>
    postSpy.mock.calls.filter(
      ([url]) => url === API_ENDPOINTS.TEAM.INVITATION_ACCEPT(TOKEN),
    );
  return {
    getSpy,
    postSpy,
    otpSendSpy,
    otpVerifySpy,
    logoutSpy,
    acceptCalls,
    restore: () => {
      getSpy.mockRestore();
      postSpy.mockRestore();
      otpSendSpy.mockRestore();
      otpVerifySpy.mockRestore();
      logoutSpy.mockRestore();
    },
  };
}

describe("HostInvitePage", () => {
  let spies: ReturnType<typeof installSpies> | null = null;

  const setup = (scenario: Partial<Scenario> = {}) => {
    spies = installSpies({
      lookup: makeLookup(),
      signedInEmail: null,
      ...scenario,
    });
    if (scenario.signedInEmail) setClientToken("jwt-existing");
    return spies;
  };

  beforeEach(() => {
    setClientToken(null);
    testRouterState.search = { token: TOKEN };
    testRouterState.navigate = navigate;
    navigate.mockClear();
  });

  afterEach(() => {
    spies?.restore();
    spies = null;
    setClientToken(null);
  });

  test("unregistered invitee enters a name and code, then is auto-accepted", async () => {
    const { otpSendSpy, otpVerifySpy, acceptCalls } = setup();
    render(<HostInvitePage />);

    const emailInput = (await screen.findByTestId(
      "invite-email-input",
    )) as HTMLInputElement;
    expect(emailInput.value).toBe(INVITED_EMAIL);
    expect(emailInput.disabled).toBe(true);
    expect(screen.getByText("Olivia Organizer")).toBeDefined();
    expect(screen.getAllByText("Global AI Summit").length).toBeGreaterThan(0);
    expect(screen.getByText("Co-host")).toBeDefined();

    fireEvent.change(screen.getByTestId("invite-name-input"), {
      target: { value: "New Person" },
    });
    fireEvent.click(screen.getByTestId("invite-submit-btn"));

    await waitFor(() => {
      expect(otpSendSpy).toHaveBeenCalledWith({
        data: { email: INVITED_EMAIL, name: "New Person" },
      });
    });

    const otpInput = await screen.findByTestId("invite-otp-input");
    fireEvent.change(otpInput, { target: { value: "12ab3456" } });
    expect((otpInput as HTMLInputElement).value).toBe("123456");
    fireEvent.click(screen.getByTestId("invite-submit-btn"));

    await waitFor(() => {
      expect(otpVerifySpy).toHaveBeenCalledWith({
        data: { email: INVITED_EMAIL, otp: "123456" },
      });
    });
    await waitFor(() => {
      expect(acceptCalls()).toHaveLength(1);
      expect(navigate).toHaveBeenCalledWith({ href: "/edit/evt-1/overview" });
    });
    expect(otpVerifySpy.mock.invocationCallOrder[0]).toBeLessThan(
      spies!.postSpy.mock.invocationCallOrder[0] ?? 0,
    );
  });

  test("invitee with an existing account is not asked for a name", async () => {
    const { otpSendSpy } = setup({ lookup: makeLookup({ accountExists: true }) });
    render(<HostInvitePage />);

    await screen.findByTestId("invite-email-input");
    expect(screen.queryByTestId("invite-name-input")).toBeNull();

    fireEvent.click(screen.getByTestId("invite-submit-btn"));
    await waitFor(() => {
      expect(otpSendSpy).toHaveBeenCalledWith({
        data: { email: INVITED_EMAIL, name: undefined },
      });
    });
  });

  test("shows Accept Invitation when signed in with the invited email", async () => {
    const { acceptCalls, otpSendSpy } = setup({
      signedInEmail: "Newbie@Example.com",
    });
    render(<HostInvitePage />);

    fireEvent.click(await screen.findByTestId("accept-invitation-btn"));

    await waitFor(() => {
      expect(acceptCalls()).toHaveLength(1);
      expect(navigate).toHaveBeenCalledWith({ href: "/edit/evt-1/overview" });
    });
    expect(otpSendSpy).not.toHaveBeenCalled();
  });

  test("offers to switch accounts when signed in with a different email", async () => {
    const { acceptCalls, logoutSpy } = setup({
      signedInEmail: "mallory@example.com",
    });
    render(<HostInvitePage />);

    const notice = await screen.findByTestId("invite-wrong-account");
    expect(notice.textContent).toContain(INVITED_EMAIL);
    expect(notice.textContent).toContain("mallory@example.com");
    expect(screen.queryByTestId("accept-invitation-btn")).toBeNull();

    fireEvent.click(screen.getByTestId("switch-account-btn"));

    await waitFor(() => {
      expect(logoutSpy).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByTestId("invite-email-input")).toBeDefined();
    expect(acceptCalls()).toHaveLength(0);
  });

  test("explains expired invitations and offers no way to accept", async () => {
    setup({ lookup: makeLookup({ status: "expired" }) });
    render(<HostInvitePage />);

    expect(await screen.findByTestId("invite-expired")).toBeDefined();
    expect(screen.getByText("This invitation has expired")).toBeDefined();
    expect(screen.queryByTestId("invite-submit-btn")).toBeNull();
    expect(screen.queryByTestId("accept-invitation-btn")).toBeNull();
  });

  test("shows an invalid state when the token is unknown", async () => {
    setup({ lookup: "not-found" });
    render(<HostInvitePage />);

    expect(await screen.findByTestId("invite-invalid")).toBeDefined();
  });

  test("shows an invalid state when the link has no token", async () => {
    const { getSpy } = setup();
    testRouterState.search = { token: "" };
    render(<HostInvitePage />);

    expect(await screen.findByTestId("invite-invalid")).toBeDefined();
    expect(
      getSpy.mock.calls.filter(([url]) =>
        String(url).includes("/api/teams/invitations/"),
      ),
    ).toHaveLength(0);
  });
});
