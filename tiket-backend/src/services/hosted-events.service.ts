import { and, asc, eq, inArray, or } from "drizzle-orm";
import db from "@db";
import { eventTeamMembers, events } from "@db/schema";

/** Cancelled events and drafts are never shown on a profile. */
const SHOWN_STATUSES = ["published", "completed"] as const;
const MAX_UPCOMING = 50;
const MAX_PAST = 100;
const MAX_HOSTED_SCANNED = 500;

export interface HostedEvent {
  title: string;
  slug: string;
  coverImage: string | null;
  themeColor: string | null;
  startDate: string;
  endDate: string;
  timezone: string;
  locationType: "online" | "offline" | "hybrid";
  /** Venue name only; never the full address or a meeting link. */
  locationName: string | null;
}

export interface HostedEvents {
  hostedCount: number;
  upcoming: HostedEvent[];
  past: HostedEvent[];
}

interface HostedRow {
  title: string;
  slug: string;
  coverImage: string | null;
  theme: { color?: string | null } | null;
  startDate: Date;
  endDate: Date;
  timezone: string;
  locationType: "online" | "offline" | "hybrid";
  locationDetails: unknown;
}

const venueName = (details: unknown): string | null => {
  if (!details || typeof details !== "object") return null;
  const name = (details as { name?: unknown }).name;
  return typeof name === "string" && name.trim() ? name.trim() : null;
};

const toHostedEvent = (row: HostedRow): HostedEvent => ({
  title: row.title,
  slug: row.slug,
  coverImage: row.coverImage ?? null,
  themeColor: row.theme?.color ?? null,
  startDate: row.startDate.toISOString(),
  endDate: row.endDate.toISOString(),
  timezone: row.timezone,
  locationType: row.locationType,
  locationName: row.locationType === "online" ? null : venueName(row.locationDetails),
});

/**
 * Upcoming (still running or yet to start) soonest first, and past most
 * recent first. Rows arrive ordered by start date, oldest first.
 */
export function splitHostedEvents(rows: HostedRow[], now: Date): HostedEvents {
  const upcoming: HostedRow[] = [];
  const past: HostedRow[] = [];
  for (const row of rows) {
    (row.endDate.getTime() >= now.getTime() ? upcoming : past).push(row);
  }
  return {
    hostedCount: rows.length,
    upcoming: upcoming.slice(0, MAX_UPCOMING).map(toHostedEvent),
    past: past.reverse().slice(0, MAX_PAST).map(toHostedEvent),
  };
}

/**
 * Published events the user created (when they show as host) plus events
 * where they are a public team host.
 */
export async function getHostedEvents(
  userId: string,
  now: Date = new Date(),
): Promise<HostedEvents> {
  const teamRows = await db
    .select({ eventId: eventTeamMembers.eventId })
    .from(eventTeamMembers)
    .where(
      and(eq(eventTeamMembers.userId, userId), eq(eventTeamMembers.isPublic, true)),
    );
  const teamEventIds = teamRows.map((row) => row.eventId);

  const rows = await db
    .select({
      title: events.title,
      slug: events.slug,
      coverImage: events.coverImage,
      theme: events.theme,
      startDate: events.startDate,
      endDate: events.endDate,
      timezone: events.timezone,
      locationType: events.locationType,
      locationDetails: events.locationDetails,
    })
    .from(events)
    .where(
      and(
        inArray(events.status, [...SHOWN_STATUSES]),
        or(
          and(eq(events.organizationId, userId), eq(events.showCreatorAsHost, true)),
          teamEventIds.length > 0 ? inArray(events.id, teamEventIds) : undefined,
        ),
      ),
    )
    .orderBy(asc(events.startDate))
    .limit(MAX_HOSTED_SCANNED);

  return splitHostedEvents(rows as HostedRow[], now);
}
