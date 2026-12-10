import { describe, expect, test } from "bun:test";
import type { AuthenticatedUserProfile } from "@/api/auth";
import { buildProfilePatch, draftFromProfile } from "../profileDraft";

const profile: AuthenticatedUserProfile = {
  id: "u1",
  name: "Ada Lovelace",
  email: "ada@example.com",
  slug: "ada",
  description: "Mathematician",
  avatarUrl: null,
  socialLinks: { instagram: "https://instagram.com/ada" },
};

describe("draftFromProfile", () => {
  test("maps the saved profile into editable fields", () => {
    expect(draftFromProfile(profile)).toEqual({
      name: "Ada Lovelace",
      username: "ada",
      bio: "Mathematician",
      socialLinks: { instagram: "ada" },
    });
  });

  test("falls back to empty strings", () => {
    const draft = draftFromProfile({ id: "u", name: "A", email: "a@a.co" });
    expect(draft.username).toBe("");
    expect(draft.bio).toBe("");
    expect(draft.socialLinks).toEqual({});
  });
});

describe("buildProfilePatch", () => {
  test("is empty when nothing changed", () => {
    expect(buildProfilePatch(draftFromProfile(profile), profile)).toEqual({});
  });

  test("treats whitespace and case-only differences as unchanged", () => {
    const draft = {
      ...draftFromProfile(profile),
      name: "  Ada Lovelace ",
      username: " @ADA ",
      bio: " Mathematician ",
    };
    expect(buildProfilePatch(draft, profile)).toEqual({});
  });

  test("sends only changed fields, normalized", () => {
    const draft = {
      ...draftFromProfile(profile),
      name: "Ada King",
      username: "Ada_King",
    };
    expect(buildProfilePatch(draft, profile)).toEqual({
      name: "Ada King",
      slug: "ada_king",
    });
  });

  test("clearing the bio sends null", () => {
    const draft = { ...draftFromProfile(profile), bio: "  " };
    expect(buildProfilePatch(draft, profile)).toEqual({ description: null });
  });

  test("normalizes handles and sends the full link set, dropping cleared ones", () => {
    const draft = {
      ...draftFromProfile(profile),
      socialLinks: { instagram: "", twitter: "@ada", website: "ada.dev" },
    };
    expect(buildProfilePatch(draft, profile)).toEqual({
      socialLinks: {
        twitter: "https://x.com/ada",
        website: "https://ada.dev/",
      },
    });
  });

  test("a re-typed but equivalent link is not a change", () => {
    const draft = {
      ...draftFromProfile(profile),
      socialLinks: { instagram: "@ada" },
    };
    expect(buildProfilePatch(draft, profile)).toEqual({});
  });
});
