import "@/happydom";
import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { renderHook, waitFor } from "@testing-library/react";
import * as authApi from "@/api/auth";
import { useCurrentUser } from "../useCurrentUser";

describe("useCurrentUser", () => {
  let getMeSpy: ReturnType<typeof spyOn>;

  afterEach(() => {
    getMeSpy?.mockRestore();
  });

  test("returns the navbar fields of the signed-in user", async () => {
    getMeSpy = spyOn(authApi, "getMe").mockResolvedValue({
      id: "u1",
      name: "Ada Lovelace",
      email: "ada@example.com",
      avatarUrl: null,
      slug: "ada",
    });
    const { result } = renderHook(() => useCurrentUser());
    expect(result.current).toBeNull();
    await waitFor(() => {
      expect(result.current).toEqual({
        name: "Ada Lovelace",
        avatarUrl: null,
        slug: "ada",
      });
    });
  });

  test("does not fetch when disabled", () => {
    getMeSpy = spyOn(authApi, "getMe").mockResolvedValue(null);
    const { result } = renderHook(() => useCurrentUser(false));
    expect(result.current).toBeNull();
    expect(getMeSpy).not.toHaveBeenCalled();
  });
});
