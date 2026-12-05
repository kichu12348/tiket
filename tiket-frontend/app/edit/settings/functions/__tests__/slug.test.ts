import { describe, expect, test } from "bun:test";
import { prepareSlug, sanitizeSlugInput } from "../slug";

describe("sanitizeSlugInput", () => {
  test("lowercases, turns spaces into hyphens and drops other characters", () => {
    expect(sanitizeSlugInput("My Cool Event!")).toBe("my-cool-event");
  });

  test("collapses repeated hyphens", () => {
    expect(sanitizeSlugInput("a---b  c")).toBe("a-b-c");
  });
});

describe("prepareSlug", () => {
  test("rejects an empty slug", () => {
    expect(prepareSlug("   ").error).toBe("Slug cannot be empty.");
  });

  test("strips hyphens from both ends", () => {
    expect(prepareSlug("-summit-2026-")).toEqual({
      slug: "summit-2026",
      error: null,
    });
  });

  test("rejects a slug shorter than three characters after trimming", () => {
    expect(prepareSlug("-ab-").error).toBe(
      "Slug must be at least 3 characters long.",
    );
  });
});
