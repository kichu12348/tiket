import { describe, expect, test } from "bun:test";
import type { Event } from "@/types/event";
import { buildEventHead, getEventUrl } from "../functions/buildEventHead";
import type { HeadMeta } from "../functions/buildEventHead";
import { htmlToText } from "../functions/htmlToText";
import { buildInfoHead } from "../info/functions/buildInfoHead";
import {
  availability,
  event as baseEvent,
  freeTier,
  proTier,
} from "../components/RegistrationModal/__tests__/fixtures";

const ORIGIN = "https://tiket.example.com";

function head(overrides: Partial<Event> = {}, tiers = [freeTier]) {
  return buildEventHead({
    event: { ...baseEvent, ...overrides },
    availability: availability(tiers),
    origin: ORIGIN,
  });
}

function named(meta: HeadMeta[], name: string): string | undefined {
  const entry = meta.find((m) => "name" in m && m.name === name);
  return entry && "content" in entry ? entry.content : undefined;
}

function property(meta: HeadMeta[], prop: string): string | undefined {
  const entry = meta.find((m) => "property" in m && m.property === prop);
  return entry && "content" in entry ? entry.content : undefined;
}

function jsonLd(meta: HeadMeta[]) {
  const entry = meta.find((m) => "script:ld+json" in m);
  if (!entry || !("script:ld+json" in entry)) throw new Error("no JSON-LD");
  return entry["script:ld+json"] as Record<string, unknown>;
}

describe("htmlToText", () => {
  test("strips tags and decodes entities into one line", () => {
    expect(
      htmlToText(
        "<h2>Join us</h2><p>Talks &amp; demos<br>for <b>builders</b>&nbsp;only</p>",
      ),
    ).toBe("Join us Talks & demos for builders only");
  });

  test("drops script and style contents", () => {
    expect(
      htmlToText(
        "<style>p{color:red}</style><p>Hi</p><script>alert(1)</script>",
      ),
    ).toBe("Hi");
  });

  test("cuts long text at a word and adds an ellipsis", () => {
    const text = htmlToText(`<p>${"word ".repeat(80)}</p>`, 40);
    expect(text.length).toBeLessThanOrEqual(40);
    expect(text.endsWith("…")).toBe(true);
    expect(text).not.toContain("wor…");
  });

  test("is empty for nothing", () => {
    expect(htmlToText(null)).toBe("");
    expect(htmlToText("")).toBe("");
    expect(htmlToText("<p> </p>")).toBe("");
  });
});

describe("buildEventHead", () => {
  test("sets the title, an excerpt description and the canonical link", () => {
    const { meta, links } = head({
      description: "<p>An <b>evening</b> of talks.</p>",
    });
    expect(meta).toContainEqual({ title: "Guest Flow Summit | Tiket" });
    expect(named(meta, "description")).toBe("An evening of talks.");
    expect(links).toEqual([
      { rel: "canonical", href: `${ORIGIN}/guest-flow-summit` },
    ]);
  });

  test("writes a description from the date when there is none", () => {
    expect(named(head({ description: null }).meta, "description")).toBe(
      "Guest Flow Summit on January 10, 2099. Register on Tiket.",
    );
  });

  test("builds the event URL from an encoded slug", () => {
    expect(getEventUrl(ORIGIN, "a b")).toBe(`${ORIGIN}/a%20b`);
  });

  test("adds Open Graph and Twitter tags with an absolute cover image", () => {
    const { meta } = head({
      coverImage: "covers/summit.png",
      description: "Hello",
    });
    expect(property(meta, "og:type")).toBe("website");
    expect(property(meta, "og:site_name")).toBe("Tiket");
    expect(property(meta, "og:title")).toBe("Guest Flow Summit");
    expect(property(meta, "og:description")).toBe("Hello");
    expect(property(meta, "og:url")).toBe(`${ORIGIN}/guest-flow-summit`);
    const image = property(meta, "og:image");
    expect(image).toStartWith("http");
    expect(image).toContain("covers/summit.png");
    expect(image).toContain("w=1200");
    expect(named(meta, "twitter:image")).toBe(image);
    expect(named(meta, "twitter:card")).toBe("summary_large_image");
    expect(property(meta, "og:image:alt")).toBe("Guest Flow Summit");
  });

  test("uses the small Twitter card and no image tags without a cover", () => {
    const { meta } = head({ coverImage: null });
    expect(named(meta, "twitter:card")).toBe("summary");
    expect(property(meta, "og:image")).toBeUndefined();
    expect(named(meta, "twitter:image")).toBeUndefined();
    expect(jsonLd(meta).image).toBeUndefined();
  });

  test("keeps drafts out of search results and indexes everything else", () => {
    expect(named(head({ status: "draft" }).meta, "robots")).toBe(
      "noindex, nofollow",
    );
    for (const status of ["published", "completed", "cancelled"] as const) {
      expect(named(head({ status }).meta, "robots")).toBe("index, follow");
    }
  });
});

describe("buildEventHead JSON-LD", () => {
  test("describes the event for search engines", () => {
    const data = jsonLd(head({ description: "<p>Talks</p>" }).meta);
    expect(data["@context"]).toBe("https://schema.org");
    expect(data["@type"]).toBe("Event");
    expect(data.name).toBe("Guest Flow Summit");
    expect(data.description).toBe("Talks");
    expect(data.url).toBe(`${ORIGIN}/guest-flow-summit`);
    expect(data.startDate).toBe(baseEvent.startDate);
    expect(data.endDate).toBe(baseEvent.endDate);
    expect(data.eventStatus).toBe("https://schema.org/EventScheduled");
  });

  test("marks a cancelled event as cancelled", () => {
    expect(jsonLd(head({ status: "cancelled" }).meta).eventStatus).toBe(
      "https://schema.org/EventCancelled",
    );
  });

  test("an online event points at the event page and never exposes the meeting link", () => {
    const data = jsonLd(
      head({
        locationType: "online",
        locationDetails: { link: "https://meet.example.com/secret" },
      }).meta,
    );
    expect(data.eventAttendanceMode).toBe(
      "https://schema.org/OnlineEventAttendanceMode",
    );
    expect(data.location).toEqual({
      "@type": "VirtualLocation",
      url: `${ORIGIN}/guest-flow-summit`,
    });
    expect(JSON.stringify(data)).not.toContain("meet.example.com");
  });

  test("an in-person event lists the place, its address and coordinates", () => {
    const data = jsonLd(
      head({
        locationType: "offline",
        locationDetails: {
          name: "Hall A",
          address: "1 MG Road",
          city: "Kochi",
          state: "Kerala",
          country: "India",
          lat: 9.93,
          lng: 76.26,
        },
      }).meta,
    );
    expect(data.eventAttendanceMode).toBe(
      "https://schema.org/OfflineEventAttendanceMode",
    );
    expect(data.location).toEqual({
      "@type": "Place",
      name: "Hall A",
      address: {
        "@type": "PostalAddress",
        streetAddress: "1 MG Road",
        addressLocality: "Kochi",
        addressRegion: "Kerala",
        addressCountry: "India",
      },
      geo: { "@type": "GeoCoordinates", latitude: 9.93, longitude: 76.26 },
    });
  });

  test("reads location details that arrive as a JSON string", () => {
    const data = jsonLd(
      head({
        locationType: "offline",
        locationDetails: JSON.stringify({
          name: "Hall B",
          city: "Pune",
        }) as never,
      }).meta,
    );
    expect(data.location).toMatchObject({ "@type": "Place", name: "Hall B" });
  });

  test("a hybrid event lists both the place and the virtual location", () => {
    const data = jsonLd(
      head({
        locationType: "hybrid",
        locationDetails: { name: "Hall A", link: "https://meet.example.com/x" },
      }).meta,
    );
    expect(data.eventAttendanceMode).toBe(
      "https://schema.org/MixedEventAttendanceMode",
    );
    const location = data.location as { "@type": string }[];
    expect(location.map((l) => l["@type"])).toEqual([
      "Place",
      "VirtualLocation",
    ]);
    expect(JSON.stringify(data)).not.toContain("meet.example.com");
  });

  test("an in-person event with no venue details has no location rather than an empty one", () => {
    expect(
      jsonLd(head({ locationType: "offline", locationDetails: null }).meta)
        .location,
    ).toBeUndefined();
  });

  test("offers come from visible tiers with price, sold-out state and sale window", () => {
    const data = jsonLd(
      head({}, [
        freeTier,
        { ...proTier, remaining: 0, salesStart: "2099-01-01T00:00:00.000Z" },
        { ...proTier, id: "hidden", name: "Secret", isHidden: true },
      ]).meta,
    );
    expect(data.offers).toEqual([
      {
        "@type": "Offer",
        name: "General Admission",
        price: 0,
        priceCurrency: "INR",
        availability: "https://schema.org/InStock",
        url: `${ORIGIN}/guest-flow-summit`,
      },
      {
        "@type": "Offer",
        name: "Pro Pass",
        price: 500,
        priceCurrency: "INR",
        availability: "https://schema.org/SoldOut",
        url: `${ORIGIN}/guest-flow-summit`,
        validFrom: "2099-01-01T00:00:00.000Z",
      },
    ]);
  });

  test("a closed tier is not offered as in stock", () => {
    const data = jsonLd(head({}, [{ ...freeTier, isClosed: true }]).meta);
    expect(data.offers).toMatchObject([
      { availability: "https://schema.org/SoldOut" },
    ]);
  });

  test("leaves offers out when there is no availability", () => {
    const { meta } = buildEventHead({
      event: baseEvent,
      availability: null,
      origin: ORIGIN,
    });
    expect(jsonLd(meta).offers).toBeUndefined();
  });
});

describe("buildInfoHead", () => {
  test("keeps a registration page out of search results", () => {
    const { meta } = buildInfoHead("Guest Flow Summit");
    expect(meta).toContainEqual({
      title: "Your registration · Guest Flow Summit | Tiket",
    });
    expect(named(meta, "robots")).toBe("noindex, nofollow");
  });
});
