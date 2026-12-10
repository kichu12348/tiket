import "@/happydom";
import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { AxiosError } from "axios";
import { toast } from "sonner";
import api from "@/lib/api";
import { API_ENDPOINTS } from "@/constants/config";
import type { AuthenticatedUserProfile } from "@/api/auth";
import type { DeviceSession } from "@/types/profile";
import SettingsPage from "../page";

const user: AuthenticatedUserProfile = {
  id: "u1",
  name: "Ada Lovelace",
  email: "ada@example.com",
  slug: "ada",
  description: "Mathematician",
  avatarUrl: null,
  googleLinked: true,
  socialLinks: { instagram: "https://instagram.com/ada" },
};

const thisDevice: DeviceSession = {
  id: "s1",
  browser: "Chrome",
  os: "Windows",
  device: "desktop",
  location: "Kottayam, IN",
  createdAt: new Date().toISOString(),
  current: true,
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

interface Backend {
  profile?: AuthenticatedUserProfile | Error;
  sessions?: DeviceSession[] | Error;
}

function mockBackend({
  profile = user,
  sessions = [thisDevice],
}: Backend = {}) {
  return track(
    spyOn(api, "get").mockImplementation((async (url: string) => {
      if (url === API_ENDPOINTS.AUTH.SESSIONS) {
        if (sessions instanceof Error) throw sessions;
        return { data: { sessions } };
      }
      if (profile instanceof Error) throw profile;
      return { data: { user: profile } };
    }) as never),
  );
}

async function renderLoaded(backend: Backend = {}) {
  mockBackend(backend);
  render(<SettingsPage />);
  await screen.findByLabelText("Name");
}

const saveButton = () =>
  screen.getByTestId("settings-save") as HTMLButtonElement;

describe("SettingsPage", () => {
  test("shows a skeleton, then the saved profile", async () => {
    mockBackend();
    render(<SettingsPage />);
    expect(screen.getByTestId("settings-loading")).toBeInTheDocument();
    await screen.findByLabelText("Name");
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe(
      "Ada Lovelace",
    );
    expect((screen.getByLabelText("Username") as HTMLInputElement).value).toBe(
      "ada",
    );
    expect((screen.getByLabelText("Bio") as HTMLTextAreaElement).value).toBe(
      "Mathematician",
    );
    expect(screen.queryByTestId("settings-loading")).not.toBeInTheDocument();
  });

  test("shows saved Instagram as just the handle next to its domain", async () => {
    await renderLoaded();
    expect((screen.getByLabelText("Instagram") as HTMLInputElement).value).toBe(
      "ada",
    );
    expect(screen.getByText("instagram.com/")).toBeInTheDocument();
    expect(screen.getByText("x.com/")).toBeInTheDocument();
    expect(screen.getByText("youtube.com/@")).toBeInTheDocument();
    expect(screen.getByText("linkedin.com/in/")).toBeInTheDocument();
    expect(screen.getByLabelText("Website")).toBeInTheDocument();
  });

  test("has the account menu in the navbar", async () => {
    await renderLoaded();
    expect(
      screen.getByRole("button", { name: "Account menu" }),
    ).toBeInTheDocument();
  });

  test("shows an error with a sign-in link when the profile can't load", async () => {
    mockBackend({ profile: new Error("down") });
    render(<SettingsPage />);
    expect(await screen.findByTestId("settings-error")).toHaveTextContent(
      "couldn't load your profile",
    );
    expect(screen.getByRole("link", { name: "sign in again" })).toHaveAttribute(
      "href",
      "/signin",
    );
  });

  test("links back to home and to the public profile", async () => {
    await renderLoaded();
    expect(screen.getByTestId("settings-back")).toHaveAttribute(
      "href",
      "/home",
    );
    expect(screen.getByTestId("settings-view-profile")).toHaveAttribute(
      "href",
      "/usr/ada",
    );
  });

  test("Save is disabled until something changes", async () => {
    await renderLoaded();
    expect(saveButton().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Ada King" },
    });
    expect(saveButton().disabled).toBe(false);
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Ada Lovelace" },
    });
    expect(saveButton().disabled).toBe(true);
  });

  test("saves changed fields and confirms", async () => {
    await renderLoaded();
    const patch = track(
      spyOn(api, "patch").mockResolvedValue({
        data: { user: { ...user, name: "Ada King", slug: "ada_king" } },
      } as never),
    );
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Ada King" },
    });
    fireEvent.change(screen.getByLabelText("Username"), {
      target: { value: "Ada_King" },
    });
    fireEvent.click(saveButton());
    await waitFor(() => expect(patch).toHaveBeenCalledTimes(1));
    expect(patch).toHaveBeenCalledWith(API_ENDPOINTS.AUTH.ME, {
      name: "Ada King",
      slug: "ada_king",
    });
    await waitFor(() => expect(saveButton().disabled).toBe(true));
    expect(toast.success).toHaveBeenCalledWith("Profile saved");
  });

  test("shows validation errors inline and does not call the API", async () => {
    await renderLoaded();
    const patch = track(spyOn(api, "patch"));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: " " } });
    fireEvent.change(screen.getByLabelText("Username"), {
      target: { value: "settings" },
    });
    fireEvent.change(screen.getByLabelText("Website"), {
      target: { value: "javascript:alert(1)" },
    });
    fireEvent.click(saveButton());
    expect(await screen.findByText("Name is required.")).toBeInTheDocument();
    expect(
      screen.getByText("That username is not available."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Invalid website URL or handle."),
    ).toBeInTheDocument();
    expect(patch).not.toHaveBeenCalled();
  });

  test("rejects a handle with spaces", async () => {
    await renderLoaded();
    fireEvent.change(screen.getByLabelText("Instagram"), {
      target: { value: "ada lovelace" },
    });
    fireEvent.click(saveButton());
    expect(
      await screen.findByText("Invalid instagram URL or handle."),
    ).toBeInTheDocument();
  });

  test("shows a taken username next to the field", async () => {
    await renderLoaded();
    track(
      spyOn(api, "patch").mockRejectedValue(
        axiosFailure(409, "That username is already taken."),
      ),
    );
    fireEvent.change(screen.getByLabelText("Username"), {
      target: { value: "taken" },
    });
    fireEvent.click(saveButton());
    expect(
      await screen.findByText("That username is already taken."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Username")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  test("builds full URLs from typed handles and drops cleared links", async () => {
    await renderLoaded();
    const patch = track(
      spyOn(api, "patch").mockResolvedValue({ data: { user } } as never),
    );
    fireEvent.change(screen.getByLabelText("X / Twitter"), {
      target: { value: "@ada" },
    });
    fireEvent.change(screen.getByLabelText("Instagram"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByLabelText("YouTube"), {
      target: { value: "ada.channel" },
    });
    fireEvent.click(saveButton());
    await waitFor(() => expect(patch).toHaveBeenCalledTimes(1));
    expect(patch).toHaveBeenCalledWith(API_ENDPOINTS.AUTH.ME, {
      socialLinks: {
        twitter: "https://x.com/ada",
        youtube: "https://youtube.com/@ada.channel",
      },
    });
  });

  test("keeps dots in an Instagram handle", async () => {
    await renderLoaded();
    const patch = track(
      spyOn(api, "patch").mockResolvedValue({ data: { user } } as never),
    );
    fireEvent.change(screen.getByLabelText("Instagram"), {
      target: { value: "ada.lovelace" },
    });
    fireEvent.click(saveButton());
    await waitFor(() => expect(patch).toHaveBeenCalledTimes(1));
    expect(patch).toHaveBeenCalledWith(API_ENDPOINTS.AUTH.ME, {
      socialLinks: { instagram: "https://instagram.com/ada.lovelace" },
    });
  });

  test("counts the bio and flags it over 500 characters", async () => {
    await renderLoaded();
    expect(screen.getByText("13/500")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Bio"), {
      target: { value: "x".repeat(501) },
    });
    expect(screen.getByText("501/500")).toBeInTheDocument();
  });

  describe("connected accounts", () => {
    test("shows Google as linked with the account email", async () => {
      await renderLoaded();
      expect(screen.getByTestId("settings-google-status")).toHaveTextContent(
        "Linked",
      );
      expect(screen.getByTestId("settings-google")).toHaveTextContent(
        "ada@example.com",
      );
    });

    test("shows Google as not linked", async () => {
      await renderLoaded({ profile: { ...user, googleLinked: false } });
      expect(screen.getByTestId("settings-google-status")).toHaveTextContent(
        "Not linked",
      );
      expect(screen.getByTestId("settings-google")).not.toHaveTextContent(
        "ada@example.com",
      );
    });

    test("offers no other providers, passwords, 2FA or passkeys", async () => {
      await renderLoaded();
      for (const text of [
        "Apple",
        "Zoom",
        "Solana",
        "Ethereum",
        "Passkey",
        "Two-Factor",
        "Password",
      ]) {
        expect(screen.queryByText(new RegExp(text, "i"))).toBeNull();
      }
    });
  });

  describe("active devices", () => {
    test("lists devices and tags this one", async () => {
      await renderLoaded({
        sessions: [
          thisDevice,
          {
            ...thisDevice,
            id: "s2",
            browser: "Safari",
            os: "iOS",
            device: "mobile",
            location: null,
            current: false,
            createdAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
          },
        ],
      });
      const rows = await screen.findAllByTestId("settings-device");
      expect(rows).toHaveLength(2);
      expect(rows[0]).toHaveTextContent("Chrome on Windows");
      expect(rows[0]).toHaveTextContent("Kottayam, IN");
      expect(
        within(rows[0]!).getByTestId("settings-device-current"),
      ).toHaveTextContent("This device");
      expect(rows[1]).toHaveTextContent("Safari on iOS");
      expect(rows[1]).toHaveTextContent("Signed in 3 days ago");
      expect(
        within(rows[1]!).queryByTestId("settings-device-current"),
      ).toBeNull();
    });

    test("has no sign-out buttons for other devices", async () => {
      await renderLoaded({
        sessions: [thisDevice, { ...thisDevice, id: "s2", current: false }],
      });
      await screen.findAllByTestId("settings-device");
      expect(screen.queryByRole("button", { name: /sign out/i })).toBeNull();
    });

    test("explains an empty list", async () => {
      await renderLoaded({ sessions: [] });
      expect(
        await screen.findByTestId("settings-devices-empty"),
      ).toBeInTheDocument();
    });

    test("shows an error when devices can't load but the rest of the page works", async () => {
      await renderLoaded({ sessions: new Error("down") });
      expect(
        await screen.findByText("We couldn't load your devices."),
      ).toBeInTheDocument();
      expect(screen.getByLabelText("Name")).toBeInTheDocument();
    });
  });

  describe("photo", () => {
    const cdnUrl = "https://cdn.test/u1/avatar/new.png";
    const choose = (file: File) =>
      fireEvent.change(screen.getByTestId("settings-avatar-input"), {
        target: { files: [file] },
      });

    test("offers Upload but not Remove when there is no photo", async () => {
      await renderLoaded();
      expect(screen.getByTestId("settings-avatar-change")).toHaveAttribute(
        "aria-label",
        "Upload photo",
      );
      expect(
        screen.queryByTestId("settings-avatar-remove"),
      ).not.toBeInTheDocument();
    });

    test("uploads a photo and saves it without touching text edits", async () => {
      await renderLoaded();
      track(
        spyOn(api, "post").mockResolvedValue({
          data: {
            url: "https://r2.test/put",
            fileUrl: cdnUrl,
            filename: cdnUrl,
          },
        } as never),
      );
      track(
        spyOn(globalThis, "fetch").mockResolvedValue(
          new Response(null, { status: 200 }),
        ),
      );
      const patch = track(
        spyOn(api, "patch").mockResolvedValue({
          data: { user: { ...user, avatarUrl: cdnUrl } },
        } as never),
      );
      fireEvent.change(screen.getByLabelText("Name"), {
        target: { value: "Unsaved" },
      });
      choose(new File([new Uint8Array(100)], "me.png", { type: "image/png" }));
      await waitFor(() => expect(patch).toHaveBeenCalledTimes(1));
      expect(patch).toHaveBeenCalledWith(API_ENDPOINTS.AUTH.ME, {
        avatarUrl: cdnUrl,
      });
      expect(
        await screen.findByTestId("settings-avatar-remove"),
      ).toBeInTheDocument();
      expect(screen.getByTestId("settings-avatar-change")).toHaveAttribute(
        "aria-label",
        "Change photo",
      );
      expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe(
        "Unsaved",
      );
    });

    test("rejects a file over 1 MB with a message and no request", async () => {
      await renderLoaded();
      const post = track(spyOn(api, "post"));
      choose(
        new File([new Uint8Array(1024 * 1024 + 1)], "big.png", {
          type: "image/png",
        }),
      );
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Photo must be 1 MB or smaller.",
      );
      expect(post).not.toHaveBeenCalled();
    });

    test("rejects an SVG", async () => {
      await renderLoaded();
      choose(new File(["<svg/>"], "x.svg", { type: "image/svg+xml" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Use a JPEG, PNG or WebP image.",
      );
    });

    test("removes an existing photo", async () => {
      await renderLoaded({ profile: { ...user, avatarUrl: cdnUrl } });
      const patch = track(
        spyOn(api, "patch").mockResolvedValue({
          data: { user: { ...user, avatarUrl: null } },
        } as never),
      );
      fireEvent.click(screen.getByTestId("settings-avatar-remove"));
      await waitFor(() => expect(patch).toHaveBeenCalledTimes(1));
      expect(patch).toHaveBeenCalledWith(API_ENDPOINTS.AUTH.ME, {
        avatarUrl: null,
      });
      await waitFor(() =>
        expect(
          screen.queryByTestId("settings-avatar-remove"),
        ).not.toBeInTheDocument(),
      );
    });
  });
});
