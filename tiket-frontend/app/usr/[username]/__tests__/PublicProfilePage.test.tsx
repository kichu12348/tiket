import "@/happydom";
import { afterEach, describe, expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { testRouterState } from "@/testing-library";
import type { PublicProfile } from "@/types/profile";
import PublicProfilePage from "../page";
import { buildProfileHead } from "../functions/buildProfileHead";
import { safeHttpUrl } from "../functions/safeHttpUrl";

const profile: PublicProfile = {
  name: "Ada Lovelace",
  avatarUrl: null,
  description: "Mathematician.\nFirst programmer.",
  slug: "ada",
  socialLinks: {
    website: "https://ada.dev/",
    instagram: "https://instagram.com/ada",
  },
};

afterEach(() => {
  testRouterState.loaderData = {};
});

function renderProfile(data: PublicProfile) {
  testRouterState.loaderData = data as unknown as Record<string, unknown>;
  return render(<PublicProfilePage />);
}

describe("PublicProfilePage", () => {
  test("shows name, username, bio and initials when there is no photo", () => {
    renderProfile(profile);
    expect(screen.getByRole("heading", { name: "Ada Lovelace" })).toBeInTheDocument();
    expect(screen.getByText("@ada")).toBeInTheDocument();
    expect(screen.getByTestId("public-profile-bio")).toHaveTextContent(
      "Mathematician. First programmer.",
    );
    expect(screen.getByText("AL")).toBeInTheDocument();
  });

  test("renders social links that open safely in a new tab", () => {
    renderProfile(profile);
    const link = screen.getByTestId("public-profile-link-website");
    expect(link).toHaveAttribute("href", "https://ada.dev/");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByTestId("public-profile-link-instagram")).toBeInTheDocument();
    expect(screen.queryByTestId("public-profile-link-twitter")).not.toBeInTheDocument();
  });

  test("never renders a non-http(s) link", () => {
    renderProfile({
      ...profile,
      socialLinks: { website: "javascript:alert(1)", youtube: "data:text/html,hi" },
    });
    expect(screen.queryByTestId("public-profile-link-website")).not.toBeInTheDocument();
    expect(screen.queryByTestId("public-profile-link-youtube")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Social links")).not.toBeInTheDocument();
  });

  test("omits the bio when empty", () => {
    renderProfile({ ...profile, description: null });
    expect(screen.queryByTestId("public-profile-bio")).not.toBeInTheDocument();
  });

  test("renders a bio containing markup as plain text", () => {
    renderProfile({ ...profile, description: "<img src=x onerror=alert(1)>" });
    expect(screen.getByTestId("public-profile-bio").textContent).toBe(
      "<img src=x onerror=alert(1)>",
    );
    expect(document.querySelector("img[onerror]")).toBeNull();
  });
});

describe("safeHttpUrl", () => {
  test("allows http and https only", () => {
    expect(safeHttpUrl("https://a.dev")).toBe("https://a.dev/");
    expect(safeHttpUrl("http://a.dev/x")).toBe("http://a.dev/x");
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "ftp://a.dev", "nope", "", null, undefined]) {
      expect(safeHttpUrl(bad)).toBeNull();
    }
  });
});

describe("buildProfileHead", () => {
  test("sets the title, description and share tags", () => {
    const { meta } = buildProfileHead({
      ...profile,
      avatarUrl: "https://cdn.test/a.png",
    });
    expect(meta).toContainEqual({ title: "Ada Lovelace | Tiket" });
    expect(meta).toContainEqual({
      name: "description",
      content: "Mathematician. First programmer.",
    });
    expect(meta).toContainEqual({
      property: "og:image",
      content: "https://cdn.test/a.png",
    });
    expect(meta).toContainEqual({ name: "twitter:card", content: "summary" });
  });

  test("falls back to a generic description and skips the image without a photo", () => {
    const { meta } = buildProfileHead({ ...profile, description: null });
    expect(meta).toContainEqual({
      name: "description",
      content: "Ada Lovelace on Tiket.",
    });
    expect(meta.some((m) => "property" in m && m.property === "og:image")).toBe(false);
  });

  test("truncates a long bio to 160 characters", () => {
    const { meta } = buildProfileHead({ ...profile, description: "word ".repeat(100) });
    const description = meta.find(
      (m): m is { name: string; content: string } =>
        "name" in m && m.name === "description",
    );
    expect(description!.content.length).toBeLessThanOrEqual(160);
    expect(description!.content.endsWith("…")).toBe(true);
  });
});
