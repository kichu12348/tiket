import { getImageUrl } from "@/constants/config";
import type { Availability } from "@/types/commerce";
import type { Event, LocationDetails } from "@/types/event";
import { htmlToText } from "./htmlToText";

const SITE_NAME = "Tiket";
const CURRENCY = "INR";

type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };
type JsonObject = { [key: string]: JsonValue };

export type HeadMeta =
  | { title: string }
  | { name: string; content: string }
  | { property: string; content: string }
  | { "script:ld+json": JsonObject };

export interface HeadLink {
  rel: string;
  href: string;
}

export interface EventHead {
  meta: HeadMeta[];
  links: HeadLink[];
}

export interface EventHeadInput {
  event: Event;
  availability: Availability | null;
  /** Public origin of this site, e.g. https://tiket.example.com. */
  origin: string;
}

/** The page URL a crawler should treat as the one true address of this event. */
export function getEventUrl(origin: string, slug: string): string {
  return `${origin}/${encodeURIComponent(slug)}`;
}

function parseLocation(
  raw: Event["locationDetails"] | string,
): LocationDetails {
  if (typeof raw === "string") {
    try {
      const parsed: unknown = JSON.parse(raw);
      return parsed && typeof parsed === "object"
        ? (parsed as LocationDetails)
        : {};
    } catch {
      return {};
    }
  }
  return raw ?? {};
}

function formatLongDate(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("en-US", {
      dateStyle: "long",
      timeZone,
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(date);
  }
}

function buildDescription(event: Event, maxLength: number): string {
  const text = htmlToText(event.description, maxLength);
  if (text) return text;
  const date = formatLongDate(event.startDate, event.timezone);
  return date
    ? `${event.title} on ${date}. Register on ${SITE_NAME}.`
    : `Register for ${event.title} on ${SITE_NAME}.`;
}

function absoluteUrl(url: string, origin: string): string {
  try {
    return new URL(url, origin).toString();
  } catch {
    return "";
  }
}

function buildPlace(details: LocationDetails): JsonObject | null {
  const address: JsonObject = {};
  if (details.address) address.streetAddress = details.address;
  if (details.city) address.addressLocality = details.city;
  if (details.state) address.addressRegion = details.state;
  if (details.country) address.addressCountry = details.country;
  const hasAddress = Object.keys(address).length > 0;
  if (!details.name && !hasAddress) return null;

  const place: JsonObject = {
    "@type": "Place",
    name: details.name || details.city || details.address || "",
  };
  if (hasAddress) place.address = { "@type": "PostalAddress", ...address };
  if (typeof details.lat === "number" && typeof details.lng === "number") {
    place.geo = {
      "@type": "GeoCoordinates",
      latitude: details.lat,
      longitude: details.lng,
    };
  }
  return place;
}

/**
 * Where the event happens, for schema.org. An online meeting link is never
 * included: it is shared only with registrants, so the event page stands in.
 */
function buildLocation(event: Event, url: string): JsonValue | null {
  const virtual: JsonObject = { "@type": "VirtualLocation", url };
  if (event.locationType === "online") return virtual;
  const place = buildPlace(parseLocation(event.locationDetails));
  if (event.locationType === "hybrid")
    return place ? [place, virtual] : virtual;
  return place;
}

const ATTENDANCE_MODE: Record<Event["locationType"], string> = {
  online: "https://schema.org/OnlineEventAttendanceMode",
  offline: "https://schema.org/OfflineEventAttendanceMode",
  hybrid: "https://schema.org/MixedEventAttendanceMode",
};

function buildOffers(
  availability: Availability | null,
  url: string,
): JsonObject[] {
  const offers: JsonObject[] = [];
  for (const tier of availability?.tiers ?? []) {
    if (tier.isHidden) continue;
    const price = Number(tier.price);
    if (!Number.isFinite(price) || price < 0) continue;
    // A closed tier cannot be bought either, which schema.org also calls SoldOut.
    const soldOut =
      tier.isSoldOut === true || tier.isClosed === true || tier.remaining === 0;
    const offer: JsonObject = {
      "@type": "Offer",
      name: tier.name,
      price,
      priceCurrency: CURRENCY,
      availability: soldOut
        ? "https://schema.org/SoldOut"
        : "https://schema.org/InStock",
      url,
    };
    // Same precedence the event page uses for a tier's sale window.
    const validFrom = tier.salesStart ?? tier.saleStart;
    const validThrough = tier.salesEnd ?? tier.saleEnd;
    if (validFrom) offer.validFrom = validFrom;
    if (validThrough) offer.validThrough = validThrough;
    offers.push(offer);
  }
  return offers;
}

function buildJsonLd(
  event: Event,
  availability: Availability | null,
  url: string,
  image: string | null,
): JsonObject {
  const data: JsonObject = {
    "@context": "https://schema.org",
    "@type": "Event",
    name: event.title,
    description: buildDescription(event, 500),
    url,
    startDate: event.startDate,
    endDate: event.endDate,
    eventStatus:
      event.status === "cancelled"
        ? "https://schema.org/EventCancelled"
        : "https://schema.org/EventScheduled",
    eventAttendanceMode: ATTENDANCE_MODE[event.locationType],
  };
  const location = buildLocation(event, url);
  if (location) data.location = location;
  if (image) data.image = [image];
  const offers = buildOffers(availability, url);
  if (offers.length > 0) data.offers = offers;
  return data;
}

/**
 * Head tags for the public event page: title, description, canonical, Open
 * Graph, Twitter card, robots and schema.org Event data. Drafts are only meant
 * for the event team, so they are kept out of search results.
 */
export function buildEventHead({
  event,
  availability,
  origin,
}: EventHeadInput): EventHead {
  const url = getEventUrl(origin, event.slug);
  const title = `${event.title} | ${SITE_NAME}`;
  const description = buildDescription(event, 160);
  const cover = event.coverImage
    ? absoluteUrl(
        getImageUrl(event.coverImage, { width: 1200, ext: "jpeg" }),
        origin,
      )
    : "";
  const image = cover || null;

  const meta: HeadMeta[] = [
    { title },
    { name: "description", content: description },
    {
      name: "robots",
      content: event.status === "draft" ? "noindex, nofollow" : "index, follow",
    },
    { property: "og:type", content: "website" },
    { property: "og:site_name", content: SITE_NAME },
    { property: "og:title", content: event.title },
    { property: "og:description", content: description },
    { property: "og:url", content: url },
    {
      name: "twitter:card",
      content: image ? "summary_large_image" : "summary",
    },
    { name: "twitter:title", content: event.title },
    { name: "twitter:description", content: description },
  ];
  if (image) {
    meta.push(
      { property: "og:image", content: image },
      { property: "og:image:alt", content: event.title },
      { name: "twitter:image", content: image },
    );
  }
  meta.push({ "script:ld+json": buildJsonLd(event, availability, url, image) });

  return { meta, links: [{ rel: "canonical", href: url }] };
}
