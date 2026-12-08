import db from "@db";
import { eventTeamMembers, events, tickets, users } from "@db/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { HttpError } from "../utils/errors";
import { assertNotBlacklisted } from "./inventory.service";
import { REGISTERED_STATUSES } from "./checkout.service";

export const EMAIL_NOT_ALLOWED_MESSAGE =
  "This email can't be used to register for this event.";
export const EMAIL_ALREADY_REGISTERED_MESSAGE =
  "You're already registered with this email. Sign in to view your ticket.";

const NO_USER_ID = "00000000-0000-0000-0000-000000000000";

export interface GuestIdentity {
  name: string;
  email: string;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

async function findUserByEmail(email: string) {
  const [user] = await db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(eq(sql`lower(${users.email})`, normalizeEmail(email)))
    .limit(1);
  return user ?? null;
}

/**
 * Early answer to "can this email register for this event?", asked before the
 * visitor pays or submits. Checkout repeats the same rules authoritatively.
 */
export async function assertGuestEmailAllowed(eventId: string, email: string) {
  const [event] = await db
    .select({
      id: events.id,
      organizationId: events.organizationId,
      status: events.status,
    })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);
  if (!event || event.status !== "published")
    throw new HttpError(404, "Event not found.");
  const user = await findUserByEmail(email);
  if (user) {
    if (event.organizationId === user.id)
      throw new HttpError(403, EMAIL_NOT_ALLOWED_MESSAGE);
    const [member] = await db
      .select({ id: eventTeamMembers.id })
      .from(eventTeamMembers)
      .where(
        and(
          eq(eventTeamMembers.eventId, event.id),
          eq(eventTeamMembers.userId, user.id),
        ),
      )
      .limit(1);
    if (member) throw new HttpError(403, EMAIL_NOT_ALLOWED_MESSAGE);
  }
  try {
    await assertNotBlacklisted(db, event, {
      id: user?.id ?? NO_USER_ID,
      email: normalizeEmail(email),
    });
  } catch (err) {
    if (err instanceof HttpError)
      throw new HttpError(403, EMAIL_NOT_ALLOWED_MESSAGE);
    throw err;
  }
  if (user) {
    const [existing] = await db
      .select({ id: tickets.id })
      .from(tickets)
      .where(
        and(
          eq(tickets.eventId, event.id),
          eq(tickets.userId, user.id),
          inArray(tickets.status, [...REGISTERED_STATUSES]),
        ),
      )
      .limit(1);
    if (existing) throw new HttpError(409, EMAIL_ALREADY_REGISTERED_MESSAGE);
  }
}

/**
 * Finds the account for a guest's email or creates an unverified one. An
 * existing account keeps its own name. No login session is ever issued here.
 */
export async function findOrCreateGuestUser(guest: GuestIdentity) {
  const email = normalizeEmail(guest.email);
  const existing = await findUserByEmail(email);
  if (existing) return existing;
  await db
    .insert(users)
    .values({
      name: guest.name.trim(),
      email,
      slug: randomBytes(8).toString("hex"),
      isVerified: false,
    })
    .onConflictDoNothing({ target: users.email });
  const created = await findUserByEmail(email);
  if (!created) throw new HttpError(500, "Could not create the account.");
  return created;
}
