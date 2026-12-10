import { describe, expect, test } from "bun:test";
import {
  normalizeProfileSocialLinks,
  normalizeProfileSocialUrl,
  socialHandleFromUrl,
  socialLinksToInputs,
  validateProfileSocialUrl,
} from "../socialLinks";

describe("socialHandleFromUrl", () => {
  test("pulls the handle out of a saved profile URL", () => {
    expect(socialHandleFromUrl("instagram", "https://instagram.com/ada")).toBe("ada");
    expect(socialHandleFromUrl("instagram", "https://www.instagram.com/ada.l/")).toBe("ada.l");
    expect(socialHandleFromUrl("twitter", "https://x.com/ada")).toBe("ada");
    expect(socialHandleFromUrl("twitter", "https://twitter.com/ada")).toBe("ada");
    expect(socialHandleFromUrl("youtube", "https://youtube.com/@chan")).toBe("chan");
    expect(socialHandleFromUrl("linkedin", "https://www.linkedin.com/in/ada-l")).toBe("ada-l");
  });

  test("keeps the whole URL when it is not a plain profile link", () => {
    expect(socialHandleFromUrl("youtube", "https://youtube.com/c/legacy")).toBe(
      "https://youtube.com/c/legacy",
    );
    expect(socialHandleFromUrl("linkedin", "https://linkedin.com/company/acme")).toBe(
      "https://linkedin.com/company/acme",
    );
  });

  test("website and community are always the full URL", () => {
    expect(socialHandleFromUrl("website", "https://ada.dev/")).toBe("https://ada.dev/");
    expect(socialHandleFromUrl("community", "https://chat.example/x")).toBe(
      "https://chat.example/x",
    );
  });

  test("empty stays empty", () => {
    expect(socialHandleFromUrl("instagram", null)).toBe("");
    expect(socialHandleFromUrl("instagram", undefined)).toBe("");
  });
});

describe("normalizeProfileSocialUrl", () => {
  test("builds a URL from a handle, with or without @", () => {
    expect(normalizeProfileSocialUrl("instagram", "ada")).toBe("https://instagram.com/ada");
    expect(normalizeProfileSocialUrl("instagram", "@ada")).toBe("https://instagram.com/ada");
    expect(normalizeProfileSocialUrl("twitter", "ada_l")).toBe("https://x.com/ada_l");
    expect(normalizeProfileSocialUrl("youtube", "@chan")).toBe("https://youtube.com/@chan");
    expect(normalizeProfileSocialUrl("linkedin", "ada")).toBe("https://linkedin.com/in/ada");
  });

  test("allows dots and dashes in handles", () => {
    expect(normalizeProfileSocialUrl("instagram", "ada.lovelace")).toBe(
      "https://instagram.com/ada.lovelace",
    );
    expect(normalizeProfileSocialUrl("youtube", "my-channel.x")).toBe(
      "https://youtube.com/@my-channel.x",
    );
  });

  test("accepts a pasted URL or path", () => {
    expect(normalizeProfileSocialUrl("instagram", "https://instagram.com/ada")).toBe(
      "https://instagram.com/ada",
    );
    expect(normalizeProfileSocialUrl("instagram", "instagram.com/ada")).toBe(
      "https://instagram.com/ada",
    );
  });

  test("rejects spaces and dangerous schemes", () => {
    expect(normalizeProfileSocialUrl("instagram", "ada lovelace")).toBeNull();
    expect(normalizeProfileSocialUrl("website", "javascript:alert(1)")).toBeNull();
    expect(normalizeProfileSocialUrl("website", "data:text/html,x")).toBeNull();
  });

  test("website gets https and community keeps its URL", () => {
    expect(normalizeProfileSocialUrl("website", "ada.dev")).toBe("https://ada.dev/");
    expect(normalizeProfileSocialUrl("community", "https://chat.example/x")).toBe(
      "https://chat.example/x",
    );
  });

  test("empty is null", () => {
    expect(normalizeProfileSocialUrl("instagram", "  ")).toBeNull();
    expect(normalizeProfileSocialUrl("instagram", null)).toBeNull();
  });
});

describe("validateProfileSocialUrl", () => {
  test("is silent for empty and valid input", () => {
    expect(validateProfileSocialUrl("instagram", "")).toBeNull();
    expect(validateProfileSocialUrl("instagram", "ada")).toBeNull();
  });

  test("names the platform on bad input", () => {
    expect(validateProfileSocialUrl("instagram", "a b")).toBe(
      "Invalid instagram URL or handle.",
    );
  });
});

describe("round trip", () => {
  test("a saved link survives inputs -> URLs unchanged", () => {
    const saved = {
      instagram: "https://instagram.com/ada.l",
      twitter: "https://x.com/ada",
      youtube: "https://youtube.com/@chan",
      linkedin: "https://linkedin.com/in/ada",
      website: "https://ada.dev/",
    };
    expect(normalizeProfileSocialLinks(socialLinksToInputs(saved))).toEqual(saved);
  });

  test("a non-handle URL also round-trips", () => {
    const saved = { youtube: "https://youtube.com/c/legacy" };
    expect(normalizeProfileSocialLinks(socialLinksToInputs(saved))).toEqual(saved);
  });
});
