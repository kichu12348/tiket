import "@/happydom";
import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { act, renderHook, waitFor } from "@testing-library/react";
import { AxiosError } from "axios";
import { toast } from "sonner";
import api from "@/lib/api";
import { API_ENDPOINTS } from "@/constants/config";
import type { AuthenticatedUserProfile } from "@/api/auth";
import { useProfileSettings } from "../useProfileSettings";
import { useAvatarUpload } from "../useAvatarUpload";

const user: AuthenticatedUserProfile = {
  id: "u1",
  name: "Ada Lovelace",
  email: "ada@example.com",
  slug: "ada",
  description: "Mathematician",
  avatarUrl: null,
  socialLinks: {},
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

const spies: { mockRestore: () => void }[] = [];
const track = <T extends { mockRestore: () => void }>(spy: T): T => {
  spies.push(spy);
  return spy;
};

beforeEach(() => {
  track(spyOn(toast, "success").mockImplementation((() => "") as never));
  track(spyOn(toast, "error").mockImplementation((() => "") as never));
});

afterEach(() => {
  for (const spy of spies) spy.mockRestore();
  spies.length = 0;
});

async function loaded() {
  const get = track(
    spyOn(api, "get").mockResolvedValue({ data: { user } } as never),
  );
  const hook = renderHook(() => useProfileSettings());
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  return { hook, get };
}

describe("useProfileSettings", () => {
  test("loads the signed-in user into the draft", async () => {
    const { hook, get } = await loaded();
    expect(get).toHaveBeenCalledWith(API_ENDPOINTS.AUTH.ME);
    expect(hook.result.current.draft).toEqual({
      name: "Ada Lovelace",
      username: "ada",
      bio: "Mathematician",
      socialLinks: {},
    });
    expect(hook.result.current.dirty).toBe(false);
  });

  test("reports a failed load", async () => {
    track(spyOn(api, "get").mockRejectedValue(new Error("down")));
    const hook = renderHook(() => useProfileSettings());
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    expect(hook.result.current.loadFailed).toBe(true);
    expect(hook.result.current.profile).toBeNull();
  });

  test("becomes dirty on edit and sends only the changed fields", async () => {
    const { hook } = await loaded();
    const patch = track(
      spyOn(api, "patch").mockResolvedValue({
        data: { user: { ...user, name: "Ada King", slug: "ada_king" } },
      } as never),
    );
    act(() => {
      hook.result.current.setField("name", " Ada King ");
      hook.result.current.setField("username", "Ada_King");
    });
    expect(hook.result.current.dirty).toBe(true);

    let ok = false;
    await act(async () => {
      ok = await hook.result.current.save();
    });
    expect(ok).toBe(true);
    expect(patch).toHaveBeenCalledWith(API_ENDPOINTS.AUTH.ME, {
      name: "Ada King",
      slug: "ada_king",
    });
    expect(hook.result.current.profile?.name).toBe("Ada King");
    expect(hook.result.current.dirty).toBe(false);
    expect(toast.success).toHaveBeenCalledWith("Profile saved");
  });

  test("does not call the API when validation fails", async () => {
    const { hook } = await loaded();
    const patch = track(spyOn(api, "patch"));
    act(() => {
      hook.result.current.setField("name", "  ");
      hook.result.current.setField("username", "admin");
    });
    let ok = true;
    await act(async () => {
      ok = await hook.result.current.save();
    });
    expect(ok).toBe(false);
    expect(patch).not.toHaveBeenCalled();
    expect(hook.result.current.errors.name).toBe("Name is required.");
    expect(hook.result.current.errors.username).toBe(
      "That username is not available.",
    );
  });

  test("clears a field's error when that field is edited", async () => {
    const { hook } = await loaded();
    act(() => hook.result.current.setField("name", ""));
    await act(async () => {
      await hook.result.current.save();
    });
    expect(hook.result.current.errors.name).toBeString();
    act(() => hook.result.current.setField("name", "A"));
    expect(hook.result.current.errors.name).toBeUndefined();
  });

  test("shows a taken username on the username field, not as a toast", async () => {
    const { hook } = await loaded();
    track(
      spyOn(api, "patch").mockRejectedValue(
        axiosFailure(409, "That username is already taken."),
      ),
    );
    act(() => hook.result.current.setField("username", "taken"));
    await act(async () => {
      await hook.result.current.save();
    });
    expect(hook.result.current.errors.username).toBe(
      "That username is already taken.",
    );
    expect(toast.error).not.toHaveBeenCalled();
    expect(hook.result.current.dirty).toBe(true);
  });

  test("toasts other save failures and keeps the draft", async () => {
    const { hook } = await loaded();
    track(spyOn(api, "patch").mockRejectedValue(new Error("Network Error")));
    act(() => hook.result.current.setField("name", "New"));
    await act(async () => {
      await hook.result.current.save();
    });
    expect(toast.error).toHaveBeenCalledWith("Network Error");
    expect(hook.result.current.draft.name).toBe("New");
  });

  test("saveAvatar updates only the avatar and keeps unsaved text edits", async () => {
    const { hook } = await loaded();
    const url = "https://cdn.test/u1/avatar/x.png";
    const patch = track(
      spyOn(api, "patch").mockResolvedValue({
        data: { user: { ...user, avatarUrl: url } },
      } as never),
    );
    act(() => hook.result.current.setField("name", "Draft Name"));
    await act(async () => {
      await hook.result.current.saveAvatar(url);
    });
    expect(patch).toHaveBeenCalledWith(API_ENDPOINTS.AUTH.ME, { avatarUrl: url });
    expect(hook.result.current.profile?.avatarUrl).toBe(url);
    expect(hook.result.current.draft.name).toBe("Draft Name");
  });
});

describe("useAvatarUpload", () => {
  const cdnUrl = "https://cdn.test/u1/avatar/new.png";
  const png = (size: number, type = "image/png") =>
    new File([new Uint8Array(size)], "me.png", { type });

  test("rejects a file over 1 MB without calling the API", async () => {
    const post = track(spyOn(api, "post"));
    const save = track(spyOn({ save: async () => {} }, "save"));
    const { result } = renderHook(() => useAvatarUpload(save));
    let ok = true;
    await act(async () => {
      ok = await result.current.upload(png(1024 * 1024 + 1));
    });
    expect(ok).toBe(false);
    expect(post).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect(result.current.error).toBe("Photo must be 1 MB or smaller.");
  });

  test("rejects an unsupported type", async () => {
    const save = track(spyOn({ save: async () => {} }, "save"));
    const { result } = renderHook(() => useAvatarUpload(save));
    await act(async () => {
      await result.current.upload(png(10, "image/svg+xml"));
    });
    expect(result.current.error).toBe("Use a JPEG, PNG or WebP image.");
    expect(save).not.toHaveBeenCalled();
  });

  test("requests an avatar upload URL with the size, uploads, then saves the CDN URL", async () => {
    const post = track(
      spyOn(api, "post").mockResolvedValue({
        data: {
          url: "https://r2.test/put",
          fileUrl: cdnUrl,
          filename: cdnUrl,
          max_size: 1,
        },
      } as never),
    );
    const put = track(
      spyOn(globalThis, "fetch").mockResolvedValue(
        new Response(null, { status: 200 }),
      ),
    );
    const save = track(spyOn({ save: async (_: string | null) => {} }, "save"));
    const { result } = renderHook(() => useAvatarUpload(save));
    let ok = false;
    await act(async () => {
      ok = await result.current.upload(png(500));
    });
    expect(ok).toBe(true);
    expect(post).toHaveBeenCalledWith(API_ENDPOINTS.EVENTS.GET_SIGNED_URL, {
      filename: "me.png",
      contentType: "image/png",
      eventId: undefined,
      objType: "avatar",
      size: 500,
    });
    expect(put.mock.calls[0]?.[0]).toBe("https://r2.test/put");
    expect(save).toHaveBeenCalledWith(cdnUrl);
    expect(result.current.busy).toBe(false);
    expect(result.current.preview).toBeNull();
  });

  test("a failed storage upload never saves and reports the error", async () => {
    track(
      spyOn(api, "post").mockResolvedValue({
        data: { url: "https://r2.test/put", fileUrl: cdnUrl, filename: cdnUrl },
      } as never),
    );
    track(
      spyOn(globalThis, "fetch").mockResolvedValue(
        new Response(null, { status: 403 }),
      ),
    );
    const save = track(spyOn({ save: async () => {} }, "save"));
    const { result } = renderHook(() => useAvatarUpload(save));
    let ok = true;
    await act(async () => {
      ok = await result.current.upload(png(500));
    });
    expect(ok).toBe(false);
    expect(save).not.toHaveBeenCalled();
    expect(result.current.error).toContain("Failed to upload image");
  });

  test("remove saves null", async () => {
    const save = track(spyOn({ save: async (_: string | null) => {} }, "save"));
    const { result } = renderHook(() => useAvatarUpload(save));
    await act(async () => {
      await result.current.remove();
    });
    expect(save).toHaveBeenCalledWith(null);
    expect(toast.success).toHaveBeenCalledWith("Photo removed");
  });

  test("a failed remove reports the error", async () => {
    const save = track(
      spyOn({ save: async (_: string | null) => {} }, "save").mockRejectedValue(
        new Error("nope"),
      ),
    );
    const { result } = renderHook(() => useAvatarUpload(save));
    await act(async () => {
      await result.current.remove();
    });
    expect(result.current.error).toBe("nope");
  });
});
