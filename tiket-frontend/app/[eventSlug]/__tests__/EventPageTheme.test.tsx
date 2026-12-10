import "@/happydom";
import { afterEach, describe, expect, mock, test } from "bun:test";
import { render } from "@testing-library/react";
import { generateBrandTheme } from "@/lib/color";
import { testRouterState } from "@/testing-library";
import type { Event } from "@/types/event";
import { buildBodyThemeCss } from "../functions/buildBodyThemeCss";

mock.module("../components/EventLocation", () => ({
  default: () => <div data-testid="mock-event-location" />,
}));

import EventPage from "@/app/[eventSlug]/page";

const COLOR = "#2563eb";

const event: Event = {
  id: "event-theme",
  title: "Themed Summit",
  description: "<p>Hello</p>",
  coverImage: null,
  theme: {
    preset: "minimal",
    mode: "dark",
    color: COLOR,
    extractedPalette: null,
    fontFamily: "'Poppins', sans-serif",
  },
  locationType: "online",
  locationDetails: { link: "https://meet.example.com/abc" },
  socialLinks: null,
  startDate: "2099-01-10T10:00:00.000Z",
  endDate: "2099-01-10T18:00:00.000Z",
  timezone: "UTC",
  registrationStart: null,
  registrationEnd: null,
  requireApproval: false,
  capacity: null,
  status: "published",
  slug: "themed-summit",
  organizationId: "org-1",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

afterEach(() => {
  testRouterState.loaderData = {};
});

describe("buildBodyThemeCss", () => {
  test("puts the brand ramp and the brand background on body", () => {
    const brand = generateBrandTheme(COLOR);
    const css = buildBodyThemeCss(brand);
    expect(css.startsWith("body{")).toBe(true);
    expect(css.endsWith("}")).toBe(true);
    expect(css).toContain(`--brand-70:${brand["--brand-70"]}`);
    expect(css).toContain(
      `--brand-80-translucent:${brand["--brand-80-translucent"]}`,
    );
    // The html/body glow gradient would otherwise show through.
    expect(css).toContain("background-color:var(--brand-70)");
    expect(css).toContain("background-image:none");
  });

  test("drops anything that is not a custom property set to a hex value", () => {
    const css = buildBodyThemeCss({
      "--brand-70": "#112233",
      "--evil": "red;}body{display:none",
      "color": "#ffffff",
      "--bad name": "#ffffff",
    });
    expect(css).toContain("--brand-70:#112233");
    expect(css).not.toContain("evil");
    expect(css).not.toContain("display:none");
    expect(css).not.toContain("color:#ffffff");
    expect(css).not.toContain("bad name");
  });
});

describe("EventPage theme", () => {
  function renderPage() {
    testRouterState.loaderData = {
      event,
      user: null,
      hosts: [],
      availability: { available: true, tiers: [] },
    };
    return render(<EventPage />);
  }

  test("sets the brand colors on the body, not on the page wrapper", () => {
    const { container } = renderPage();
    const brand = generateBrandTheme(COLOR);

    const style = container.querySelector("style");
    expect(style?.textContent).toContain(`--brand-70:${brand["--brand-70"]}`);
    expect(style?.textContent?.startsWith("body{")).toBe(true);

    const wrapper = container.querySelector("div");
    expect(wrapper?.style.getPropertyValue("--brand-70")).toBe("");
    expect(wrapper?.style.getPropertyValue("--event-font")).toContain(
      "Poppins",
    );
    expect(wrapper?.style.fontFamily).toContain("Poppins");
  });

  test("falls back to the neutral palette when the event has no color", () => {
    testRouterState.loaderData = {
      event: { ...event, theme: { ...event.theme, color: "" } },
      user: null,
      hosts: [],
      availability: { available: true, tiers: [] },
    };
    const { container } = render(<EventPage />);
    const fallback = generateBrandTheme(null);
    expect(container.querySelector("style")?.textContent).toContain(
      `--brand-70:${fallback["--brand-70"]}`,
    );
  });
});
