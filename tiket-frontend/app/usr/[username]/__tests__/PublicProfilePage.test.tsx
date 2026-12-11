import "@/happydom";
import { afterEach, describe, expect, test } from "bun:test";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { testRouterState } from "@/testing-library";
import type { PublicProfile, PublicProfileEvent } from "@/types/profile";
import type { AuthenticatedUser } from "@/app/[eventSlug]/api/eventApi";
import PublicProfilePage from "../page";
import { buildProfileHead } from "../functions/buildProfileHead";
import { safeHttpUrl } from "../functions/safeHttpUrl";

const event = (
  overrides: Partial<PublicProfileEvent> = {},
): PublicProfileEvent => ({
  title: "Web3 Summit",
  slug: "web3-summit",
  coverImage: null,
  themeColor: "#52525b",
  startDate: new Date(Date.now() + 5 * 86_400_000).toISOString(),
  endDate: new Date(Date.now() + 5 * 86_400_000 + 7_200_000).toISOString(),
  timezone: "UTC",
  locationType: "offline",
  locationName: "Grand Hall",
  ...overrides,
});

const past = (i: number): PublicProfileEvent =>
  event({
    title: `Past ${i}`,
    slug: `past-${i}`,
    startDate: new Date(Date.now() - (i + 1) * 86_400_000).toISOString(),
    endDate: new Date(
      Date.now() - (i + 1) * 86_400_000 + 3_600_000,
    ).toISOString(),
  });

const profile: PublicProfile = {
  name: "Ada Lovelace",
  avatarUrl: null,
  description: "Mathematician.\nFirst programmer.",
  slug: "ada",
  socialLinks: {
    website: "https://ada.dev/",
    instagram: "https://instagram.com/ada",
  },
  joinedAt: "2025-09-12T10:00:00.000Z",
  hostedCount: 51,
  upcomingEvents: [event()],
  pastEvents: [past(0), past(1)],
};

afterEach(() => {
  testRouterState.loaderData = {};
});

function renderProfile(
  data: Partial<PublicProfile> = {},
  viewer: AuthenticatedUser | null = null,
) {
  testRouterState.loaderData = {
    profile: { ...profile, ...data },
    viewer,
  } as unknown as Record<string, unknown>;
  return render(<PublicProfilePage />);
}

describe("PublicProfilePage header", () => {
  test("shows name, username, join month and hosted count", () => {
    renderProfile();
    expect(
      screen.getByRole("heading", { name: "Ada Lovelace", level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByText("@ada")).toBeInTheDocument();
    expect(screen.getByTestId("public-profile-joined")).toHaveTextContent(
      "Joined September 2025",
    );
    expect(screen.getByTestId("public-profile-hosted")).toHaveTextContent(
      "51 Hosted",
    );
    expect(screen.getByText("AL")).toBeInTheDocument();
  });

  test("shows the bio as plain text", () => {
    renderProfile({ description: "<img src=x onerror=alert(1)>" });
    expect(screen.getByTestId("public-profile-bio").textContent).toBe(
      "<img src=x onerror=alert(1)>",
    );
    expect(document.querySelector("img[onerror]")).toBeNull();
  });

  test("omits the bio when empty", () => {
    renderProfile({ description: null });
    expect(screen.queryByTestId("public-profile-bio")).not.toBeInTheDocument();
  });

  test("renders social links that open safely in a new tab", () => {
    renderProfile();
    const link = screen.getByTestId("public-profile-link-website");
    expect(link).toHaveAttribute("href", "https://ada.dev/");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(
      screen.getByTestId("public-profile-link-instagram"),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId("public-profile-link-twitter"),
    ).not.toBeInTheDocument();
  });

  test("never renders a non-http(s) link", () => {
    renderProfile({
      socialLinks: {
        website: "javascript:alert(1)",
        youtube: "data:text/html,hi",
      },
    });
    expect(
      screen.queryByTestId("public-profile-link-website"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("public-profile-link-youtube"),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Social links")).not.toBeInTheDocument();
  });
});

describe("PublicProfilePage navbar", () => {
  test("shows Sign In to a signed-out visitor", () => {
    renderProfile();
    expect(screen.getByRole("link", { name: "Sign In" })).toBeInTheDocument();
  });

  test("shows the account menu to a signed-in visitor", () => {
    renderProfile(
      {},
      { id: "v1", name: "Grace", email: "g@x.co", slug: "grace" },
    );
    expect(
      screen.getByRole("button", { name: "Account menu" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Sign In" })).toBeNull();
  });
});

describe("PublicProfilePage events", () => {
  test("lists hosted events with time, title, host and venue, linking to the public page", () => {
    renderProfile();
    const section = screen.getByTestId("profile-upcoming");
    expect(
      within(section).getByRole("heading", { name: "Hosting" }),
    ).toBeInTheDocument();
    const row = within(section).getByTestId("profile-event");
    expect(row).toHaveAttribute("href", "/web3-summit");
    expect(row).toHaveTextContent("Web3 Summit");
    expect(row).toHaveTextContent("By Ada Lovelace");
    expect(row).toHaveTextContent("Grand Hall");
  });

  test("an online event shows Virtual event instead of a venue", () => {
    renderProfile({
      upcomingEvents: [event({ locationType: "online", locationName: null })],
    });
    expect(
      within(screen.getByTestId("profile-upcoming")).getByTestId(
        "profile-event",
      ),
    ).toHaveTextContent("Virtual event");
  });

  test("an event with no venue shows no place line", () => {
    renderProfile({ upcomingEvents: [event({ locationName: null })] });
    expect(
      within(screen.getByTestId("profile-upcoming")).getByTestId(
        "profile-event",
      ),
    ).not.toHaveTextContent("Grand Hall");
  });

  test("has no Upcoming/Past toggle", () => {
    renderProfile();
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.queryByText("Upcoming")).toBeNull();
  });

  test("shows past events below, five at first, then all after View all", () => {
    renderProfile({ pastEvents: Array.from({ length: 8 }, (_, i) => past(i)) });
    const section = screen.getByTestId("profile-past");
    expect(
      within(section).getByRole("heading", { name: "Past Events" }),
    ).toBeInTheDocument();
    expect(within(section).getAllByTestId("profile-event")).toHaveLength(5);

    fireEvent.click(screen.getByTestId("profile-past-view-all"));
    expect(within(section).getAllByTestId("profile-event")).toHaveLength(8);
    expect(screen.queryByTestId("profile-past-view-all")).toBeNull();
  });

  test("no View all when there are five or fewer past events", () => {
    renderProfile({ pastEvents: Array.from({ length: 5 }, (_, i) => past(i)) });
    expect(screen.queryByTestId("profile-past-view-all")).toBeNull();
    expect(
      within(screen.getByTestId("profile-past")).getAllByTestId(
        "profile-event",
      ),
    ).toHaveLength(5);
  });

  test("with only past events, Hosting says there is nothing upcoming", () => {
    renderProfile({ upcomingEvents: [] });
    expect(
      within(screen.getByTestId("profile-upcoming")).getByText(
        "No upcoming events.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByTestId("profile-past")).toBeInTheDocument();
  });

  test("with only upcoming events there is no Past Events section", () => {
    renderProfile({ pastEvents: [] });
    expect(screen.queryByTestId("profile-past")).toBeNull();
    expect(screen.getByTestId("profile-upcoming")).toBeInTheDocument();
  });

  test("with no events at all, shows one friendly line and no sections", () => {
    renderProfile({ upcomingEvents: [], pastEvents: [], hostedCount: 0 });
    expect(screen.getByTestId("profile-no-events")).toHaveTextContent(
      "Ada Lovelace hasn't hosted any events yet.",
    );
    expect(screen.queryByTestId("profile-upcoming")).toBeNull();
    expect(screen.queryByTestId("profile-past")).toBeNull();
  });

  test("an event title containing markup renders as text", () => {
    renderProfile({ upcomingEvents: [event({ title: "<b>Bold</b> party" })] });
    expect(
      within(screen.getByTestId("profile-upcoming")).getByTestId(
        "profile-event",
      ),
    ).toHaveTextContent("<b>Bold</b> party");
    expect(document.querySelector("h3 b")).toBeNull();
  });
});

describe("safeHttpUrl", () => {
  test("allows http and https only", () => {
    expect(safeHttpUrl("https://a.dev")).toBe("https://a.dev/");
    expect(safeHttpUrl("http://a.dev/x")).toBe("http://a.dev/x");
    for (const bad of [
      "javascript:alert(1)",
      "data:text/html,x",
      "ftp://a.dev",
      "nope",
      "",
      null,
      undefined,
    ]) {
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
    expect(meta.some((m) => "property" in m && m.property === "og:image")).toBe(
      false,
    );
  });

  test("truncates a long bio to 160 characters", () => {
    const { meta } = buildProfileHead({
      ...profile,
      description: "word ".repeat(100),
    });
    const description = meta.find(
      (m): m is { name: string; content: string } =>
        "name" in m && m.name === "description",
    );
    expect(description!.content.length).toBeLessThanOrEqual(160);
    expect(description!.content.endsWith("…")).toBe(true);
  });
});
