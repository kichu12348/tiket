import "@/happydom";
import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError } from "axios";
import { toast } from "sonner";
import api from "@/lib/api";
import { API_ENDPOINTS } from "@/constants/config";
import { ConfirmProvider } from "@/components/ConfirmModal";
import type { AuthenticatedUserProfile } from "@/api/auth";
import SettingsPage from "../page";

const user: AuthenticatedUserProfile = {
  id: "u1",
  name: "Ada Lovelace",
  email: "ada@example.com",
  slug: "ada",
  description: null,
  avatarUrl: null,
  googleLinked: true,
  hasPassword: false,
  socialLinks: {},
};

const spies: { mockRestore: () => void }[] = [];
const track = <T extends { mockRestore: () => void }>(spy: T): T => {
  spies.push(spy);
  return spy;
};

function axiosFailure(status: number, error: string) {
  return new AxiosError("failed", "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    data: { error },
    statusText: "",
    headers: {},
    config: { headers: {} } as never,
  });
}

beforeEach(() => {
  track(spyOn(toast, "success").mockImplementation((() => "") as never));
  track(spyOn(toast, "error").mockImplementation((() => "") as never));
});

afterEach(() => {
  for (const spy of spies) spy.mockRestore();
  spies.length = 0;
});

async function renderLoaded(profile: AuthenticatedUserProfile = user) {
  track(
    spyOn(api, "get").mockImplementation((async (url: string) =>
      url === API_ENDPOINTS.AUTH.SESSIONS
        ? { data: { sessions: [] } }
        : { data: { user: profile } }) as never),
  );
  render(
    <>
      <SettingsPage />
      <ConfirmProvider />
    </>,
  );
  await screen.findByLabelText("Name");
}

const openModal = () => fireEvent.click(screen.getByTestId("settings-password-open"));
const typeInto = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = () => fireEvent.click(screen.getByTestId("password-submit"));

describe("Password card", () => {
  test("offers Set password when there is none, Change password when there is", async () => {
    await renderLoaded();
    expect(screen.getByTestId("settings-password-open")).toHaveTextContent("Set password");
    expect(screen.getByTestId("settings-password")).toHaveTextContent("You haven't set a password");
  });

  test("offers Change password when one exists", async () => {
    await renderLoaded({ ...user, hasPassword: true });
    expect(screen.getByTestId("settings-password-open")).toHaveTextContent("Change password");
  });

  describe("setting the first password", () => {
    test("explains the emailed code and asks for no current password", async () => {
      await renderLoaded();
      openModal();
      expect(screen.getByRole("heading", { name: "Set a password" })).toBeInTheDocument();
      expect(screen.getByText("We'll email a 6-digit code to ada@example.com.")).toBeInTheDocument();
      expect(screen.queryByLabelText("Current password")).toBeNull();
      expect(screen.getByLabelText("Email code")).toBeInTheDocument();
    });

    test("Send code emails a code and starts a resend countdown", async () => {
      await renderLoaded();
      const post = track(spyOn(api, "post").mockResolvedValue({ data: { message: "Code sent" } } as never));
      openModal();
      fireEvent.click(screen.getByTestId("password-send-code"));
      await waitFor(() => expect(post).toHaveBeenCalledWith(API_ENDPOINTS.AUTH.PASSWORD_CODE, {}));
      const button = await screen.findByTestId("password-send-code");
      await waitFor(() => expect(button).toHaveTextContent("Resend in 60s"));
      expect((button as HTMLButtonElement).disabled).toBe(true);
      expect(screen.getByText("Code sent to ada@example.com. It expires in 10 minutes.")).toBeInTheDocument();
    });

    test("shows the server's message when a code can't be sent", async () => {
      await renderLoaded();
      track(
        spyOn(api, "post").mockRejectedValue(
          axiosFailure(429, "Please wait a minute before requesting another code."),
        ),
      );
      openModal();
      fireEvent.click(screen.getByTestId("password-send-code"));
      expect(await screen.findByTestId("password-form-error")).toHaveTextContent(
        "Please wait a minute",
      );
      expect(screen.getByTestId("password-send-code")).toHaveTextContent("Send code");
    });

    test("validates before calling the API", async () => {
      await renderLoaded();
      const put = track(spyOn(api, "put"));
      openModal();
      typeInto("New password", "short");
      typeInto("Confirm new password", "different");
      submit();
      expect(await screen.findByText("Enter the 6-digit code from your email.")).toBeInTheDocument();
      expect(screen.getByText("Use at least 8 characters.")).toBeInTheDocument();
      expect(screen.getByText("Passwords don't match.")).toBeInTheDocument();
      expect(put).not.toHaveBeenCalled();
    });

    test("saves with the code, closes, and the row becomes Change password", async () => {
      await renderLoaded();
      const put = track(spyOn(api, "put").mockResolvedValue({ data: { hasPassword: true } } as never));
      openModal();
      typeInto("Email code", "123456");
      typeInto("New password", "correct horse");
      typeInto("Confirm new password", "correct horse");
      submit();
      await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
      expect(put).toHaveBeenCalledWith(API_ENDPOINTS.AUTH.PASSWORD, {
        newPassword: "correct horse",
        code: "123456",
      });
      await waitFor(() => expect(screen.queryByRole("heading", { name: "Set a password" })).toBeNull());
      expect(screen.getByTestId("settings-password-open")).toHaveTextContent("Change password");
      expect(toast.success).toHaveBeenCalledWith("Password set");
    });

    test("a wrong code is shown next to the code field and the modal stays open", async () => {
      await renderLoaded();
      track(spyOn(api, "put").mockRejectedValue(axiosFailure(400, "That code isn't right.")));
      openModal();
      typeInto("Email code", "000000");
      typeInto("New password", "correct horse");
      typeInto("Confirm new password", "correct horse");
      submit();
      expect(await screen.findByText("That code isn't right.")).toBeInTheDocument();
      expect(screen.getByLabelText("Email code")).toHaveAttribute("aria-invalid", "true");
      expect(screen.getByRole("heading", { name: "Set a password" })).toBeInTheDocument();
    });

    test("Cancel closes without saving", async () => {
      await renderLoaded();
      const put = track(spyOn(api, "put"));
      openModal();
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.queryByRole("heading", { name: "Set a password" })).toBeNull();
      expect(put).not.toHaveBeenCalled();
    });
  });

  describe("changing an existing password", () => {
    const hasPassword = { ...user, hasPassword: true };

    test("asks for the current password, not a code", async () => {
      await renderLoaded(hasPassword);
      openModal();
      expect(screen.getByRole("heading", { name: "Change password" })).toBeInTheDocument();
      expect(screen.getByLabelText("Current password")).toBeInTheDocument();
      expect(screen.queryByLabelText("Email code")).toBeNull();
    });

    test("saves with the current password", async () => {
      await renderLoaded(hasPassword);
      const put = track(spyOn(api, "put").mockResolvedValue({ data: { hasPassword: true } } as never));
      openModal();
      typeInto("Current password", "old password");
      typeInto("New password", "brand new one");
      typeInto("Confirm new password", "brand new one");
      submit();
      await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
      expect(put).toHaveBeenCalledWith(API_ENDPOINTS.AUTH.PASSWORD, {
        newPassword: "brand new one",
        currentPassword: "old password",
      });
      expect(toast.success).toHaveBeenCalledWith("Password updated");
    });

    test("a wrong current password shows on that field", async () => {
      await renderLoaded(hasPassword);
      track(spyOn(api, "put").mockRejectedValue(axiosFailure(400, "Current password is incorrect.")));
      openModal();
      typeInto("Current password", "nope nope");
      typeInto("New password", "brand new one");
      typeInto("Confirm new password", "brand new one");
      submit();
      expect(await screen.findByText("Current password is incorrect.")).toBeInTheDocument();
      expect(screen.getByLabelText("Current password")).toHaveAttribute("aria-invalid", "true");
    });

    test("Forgot your current password switches to the emailed-code reset and back", async () => {
      await renderLoaded(hasPassword);
      openModal();
      fireEvent.click(screen.getByTestId("password-forgot"));
      expect(screen.getByRole("heading", { name: "Reset password" })).toBeInTheDocument();
      expect(screen.queryByLabelText("Current password")).toBeNull();
      expect(screen.getByLabelText("Email code")).toBeInTheDocument();

      fireEvent.click(screen.getByTestId("password-use-current"));
      expect(screen.getByRole("heading", { name: "Change password" })).toBeInTheDocument();
      expect(screen.getByLabelText("Current password")).toBeInTheDocument();
    });

    test("reset saves with the code instead of the current password", async () => {
      await renderLoaded(hasPassword);
      const put = track(spyOn(api, "put").mockResolvedValue({ data: { hasPassword: true } } as never));
      openModal();
      typeInto("Current password", "forgotten?");
      fireEvent.click(screen.getByTestId("password-forgot"));
      typeInto("Email code", "654321");
      typeInto("New password", "brand new one");
      typeInto("Confirm new password", "brand new one");
      submit();
      await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
      expect(put).toHaveBeenCalledWith(API_ENDPOINTS.AUTH.PASSWORD, {
        newPassword: "brand new one",
        code: "654321",
      });
    });
  });
});

describe("Unlink Google", () => {
  const confirmUnlink = async () => {
    await screen.findByText("Unlink Google?");
    const buttons = screen.getAllByRole("button", { name: "Unlink" });
    fireEvent.click(buttons[buttons.length - 1]!);
  };

  test("is offered only while Google is linked", async () => {
    await renderLoaded({ ...user, googleLinked: false });
    expect(screen.queryByTestId("settings-google-unlink")).toBeNull();
  });

  test("asks first, then unlinks and shows Not linked", async () => {
    await renderLoaded();
    const del = track(spyOn(api, "delete").mockResolvedValue({ data: { googleLinked: false } } as never));
    fireEvent.click(screen.getByTestId("settings-google-unlink"));
    expect(
      await screen.findByText(/You can still sign in with an email code/),
    ).toBeInTheDocument();
    expect(del).not.toHaveBeenCalled();
    await confirmUnlink();
    await waitFor(() => expect(del).toHaveBeenCalledWith(API_ENDPOINTS.AUTH.GOOGLE));
    await waitFor(() =>
      expect(screen.getByTestId("settings-google-status")).toHaveTextContent("Not linked"),
    );
    expect(screen.queryByTestId("settings-google-unlink")).toBeNull();
    expect(toast.success).toHaveBeenCalledWith("Google unlinked");
  });

  test("Cancel keeps Google linked and makes no request", async () => {
    await renderLoaded();
    const del = track(spyOn(api, "delete"));
    fireEvent.click(screen.getByTestId("settings-google-unlink"));
    await screen.findByText("Unlink Google?");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByText("Unlink Google?")).toBeNull());
    expect(del).not.toHaveBeenCalled();
    expect(screen.getByTestId("settings-google-status")).toHaveTextContent("Linked");
  });

  test("a failed request keeps it linked and tells the user", async () => {
    await renderLoaded();
    track(spyOn(api, "delete").mockRejectedValue(axiosFailure(500, "Internal Server Error")));
    fireEvent.click(screen.getByTestId("settings-google-unlink"));
    await confirmUnlink();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Internal Server Error"));
    expect(within(screen.getByTestId("settings-google")).getByTestId("settings-google-status")).toHaveTextContent(
      "Linked",
    );
    expect(toast.success).not.toHaveBeenCalledWith("Google unlinked");
  });
});
