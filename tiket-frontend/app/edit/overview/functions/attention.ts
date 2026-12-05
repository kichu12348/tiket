import type { Event } from "@/types/event";
import type { EventInsightsData } from "@/types/attendee";

export type AttentionKind =
  | "approvals"
  | "location"
  | "publish"
  | "tickets"
  | "soldOut";

export interface AttentionItem {
  kind: AttentionKind;
  message: string;
  actionLabel: string;
}

type EventSnapshot = Pick<
  Event,
  "status" | "locationType" | "locationDetails"
>;

interface VenueFields {
  name?: string;
  address?: string;
  link?: string;
}

/** Location details arrive as an object, or as a JSON string on older events. */
function readVenue(event: EventSnapshot): VenueFields | null {
  const details: unknown = event.locationDetails;
  if (!details) return null;
  if (typeof details === "string") {
    const trimmed = details.trim();
    if (!trimmed) return null;
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (parsed && typeof parsed === "object") return parsed as VenueFields;
    } catch {
      // Plain text such as "Palace Grounds".
    }
    return { name: trimmed };
  }
  return typeof details === "object" ? (details as VenueFields) : null;
}

export function hasVenue(event: EventSnapshot): boolean {
  if (event.locationType === "online") return true;
  const venue = readVenue(event);
  return Boolean(venue && (venue.name || venue.address || venue.link));
}

/** Short place name for the header. */
export function getVenueLabel(event: EventSnapshot): string {
  if (event.locationType === "online") return "Online";
  const venue = readVenue(event);
  return (
    venue?.name || venue?.address || venue?.link || "Venue to be announced"
  );
}

/** Things the organizer should fix or decide, most urgent first. Empty when all is well. */
export function getAttentionItems(
  event: EventSnapshot,
  insights: EventInsightsData | null,
): AttentionItem[] {
  const items: AttentionItem[] = [];
  const pending = insights?.summary.pendingApprovalCount ?? 0;
  const tiers = insights?.tierBreakdown ?? [];
  const soldOutCount = tiers.filter(
    (tier) =>
      tier.capacity !== null && tier.capacity > 0 && tier.sold >= tier.capacity,
  ).length;

  if (pending > 0) {
    items.push({
      kind: "approvals",
      message: `${pending} ${pending === 1 ? "registration is" : "registrations are"} waiting for your approval.`,
      actionLabel: "Review",
    });
  }

  if (!hasVenue(event)) {
    items.push({
      kind: "location",
      message: "The venue is missing. Guests need it before the event starts.",
      actionLabel: "Add venue",
    });
  }

  if (insights && tiers.length === 0) {
    items.push({
      kind: "tickets",
      message: "No tickets yet. Add one so people can register.",
      actionLabel: "Add ticket",
    });
  }

  if (event.status === "draft") {
    items.push({
      kind: "publish",
      message: "This event is a draft. Publish it to open registration.",
      actionLabel: "Publish",
    });
  }

  if (soldOutCount > 0) {
    items.push({
      kind: "soldOut",
      message: `${soldOutCount} ${soldOutCount === 1 ? "ticket tier is" : "ticket tiers are"} sold out.`,
      actionLabel: "Manage tickets",
    });
  }

  return items;
}
