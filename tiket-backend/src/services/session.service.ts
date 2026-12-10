import crypto from "crypto";
import { eq } from "drizzle-orm";
import type { FastifyRequest } from "fastify";
import db from "@db";
import { users } from "@db/schema";
import type { UserSession } from "@db/schema";

/** Matches the 30 day login token. A session older than this can no longer be in use. */
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const MAX_SESSIONS = 10;

export interface DeviceInfo {
  browser: string;
  os: string;
  device: UserSession["device"];
}

export interface SessionView extends UserSession {
  current: boolean;
}

export function parseUserAgent(userAgent?: string): DeviceInfo {
  const ua = userAgent ?? "";
  const os = /Windows/i.test(ua)
    ? "Windows"
    : /Android/i.test(ua)
      ? "Android"
      : /iPhone|iPad|iPod/i.test(ua)
        ? "iOS"
        : /Mac OS X|Macintosh/i.test(ua)
          ? "macOS"
          : /CrOS/i.test(ua)
            ? "ChromeOS"
            : /Linux|X11/i.test(ua)
              ? "Linux"
              : "Unknown";
  const browser = /Edg(e|A|iOS)?\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/i.test(ua)
      ? "Opera"
      : /Firefox\/|FxiOS\//.test(ua)
        ? "Firefox"
        : /Chrome\/|CriOS\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : "Unknown";
  const device = /Mobi|iPhone|iPad|iPod|Android/i.test(ua)
    ? "mobile"
    : "desktop";
  return { browser, os, device };
}

/** "Kottayam, IN" from Cloudflare's visitor-location headers, or null when absent. */
export function locationFromHeaders(
  headers: Record<string, string | string[] | undefined>,
): string | null {
  const one = (name: string) => {
    const value = headers[name];
    return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
  };
  const city = [...one("cf-ipcity")]
    .filter((char) => char.charCodeAt(0) > 31 && char.charCodeAt(0) !== 127)
    .join("")
    .slice(0, 60);
  const rawCountry = one("cf-ipcountry").toUpperCase();
  const country =
    /^[A-Z]{2}$/.test(rawCountry) && rawCountry !== "XX" && rawCountry !== "T1"
      ? rawCountry
      : "";
  return [city, country].filter(Boolean).join(", ") || null;
}

const isActive = (session: UserSession, now: number) => {
  const started = Date.parse(session.createdAt);
  return Number.isFinite(started) && now - started < SESSION_TTL_MS;
};

/**
 * Adds a sign-in and drops sessions past the token lifetime. This runs on each
 * new login, which is the only cleanup; no scheduled job is needed.
 */
export function addSession(
  existing: UserSession[] | null | undefined,
  entry: UserSession,
  now: number = Date.now(),
): UserSession[] {
  return [entry, ...(existing ?? []).filter((s) => isActive(s, now))]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, MAX_SESSIONS);
}

/**
 * Records this sign-in and returns its id for the login token. Failing to
 * record never blocks a login; the device just won't be listed.
 */
export async function startSession(
  userId: string,
  request: FastifyRequest,
): Promise<string> {
  const entry: UserSession = {
    id: crypto.randomUUID(),
    ...parseUserAgent(request.headers["user-agent"]),
    location: locationFromHeaders(request.headers),
    createdAt: new Date().toISOString(),
  };
  try {
    await db.transaction(async (tx) => {
      const [row] = await tx
        .select({ sessions: users.sessions })
        .from(users)
        .where(eq(users.id, userId))
        .for("update");
      await tx
        .update(users)
        .set({ sessions: addSession(row?.sessions, entry) })
        .where(eq(users.id, userId));
    });
  } catch (error) {
    request.log.error({ err: error }, "Failed to record login session");
  }
  return entry.id;
}

export async function listSessions(
  userId: string,
  currentSessionId: string | undefined,
  now: number = Date.now(),
): Promise<SessionView[]> {
  const [row] = await db
    .select({ sessions: users.sessions })
    .from(users)
    .where(eq(users.id, userId));
  return (row?.sessions ?? [])
    .filter((s) => isActive(s, now))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .map((s) => ({ ...s, current: s.id === currentSessionId }));
}
