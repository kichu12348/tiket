import { eq } from "drizzle-orm";
import db from "@db";
import { users } from "@db/schema";
import type { UserSocialLinks } from "@db/schema";
import { HttpError } from "../utils/errors";
import { reserved } from "../utils/reserved";
import { buildFullCdnUrl, deleteObject } from "./storage.service";
import { getHostedEvents, type HostedEvent } from "./hosted-events.service";

export type UserRow = typeof users.$inferSelect;

export interface UpdateProfileInput {
  name?: string;
  description?: string | null;
  slug?: string;
  avatarUrl?: string | null;
  socialLinks?: UserSocialLinks;
}

export interface ProfileLogger {
  error: (details: unknown, message: string) => void;
}

export interface PrivateUser {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  slug: string;
  type: string;
  description: string | null;
  isVerified: boolean | null;
  socialLinks: UserSocialLinks;
  googleLinked: boolean;
  hasPassword: boolean;
  createdAt: string;
}

export interface PublicProfile {
  name: string;
  avatarUrl: string | null;
  description: string | null;
  slug: string;
  socialLinks: UserSocialLinks;
  /** ISO time the account was created. */
  joinedAt: string;
  hostedCount: number;
  upcomingEvents: HostedEvent[];
  pastEvents: HostedEvent[];
}

export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9_-]{2,29}$/;
export const MAX_NAME_LENGTH = 255;
export const MAX_BIO_LENGTH = 500;
export const MAX_SOCIAL_LINK_LENGTH = 300;

const SOCIAL_KEYS = [
  "website",
  "instagram",
  "twitter",
  "linkedin",
  "youtube",
  "community",
] as const;

/** `{uuid}.{ext}` as produced by `buildStorageKey`; no slashes, query or fragments. */
const AVATAR_FILE_PATTERN = /^[A-Za-z0-9-]+\.[a-z0-9]+$/;

export function parseUsername(raw: string): string {
  const username = raw.trim().toLowerCase();
  if (!USERNAME_PATTERN.test(username)) {
    throw new HttpError(
      400,
      "Username must be 3-30 characters: letters, numbers, _ or -, starting with a letter or number.",
    );
  }
  if (reserved.has(username)) {
    throw new HttpError(400, "That username is not available.");
  }
  return username;
}

export function parseSocialLinks(input: UserSocialLinks): UserSocialLinks {
  const links: UserSocialLinks = {};
  for (const key of SOCIAL_KEYS) {
    const raw = input[key];
    if (raw === undefined || raw === null) continue;
    const value = raw.trim();
    if (!value) continue;
    if (value.length > MAX_SOCIAL_LINK_LENGTH) {
      throw new HttpError(400, `The ${key} link is too long.`);
    }
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      throw new HttpError(400, `The ${key} link is not a valid URL.`);
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new HttpError(400, `The ${key} link must be an http(s) URL.`);
    }
    links[key] = url.toString();
  }
  return links;
}

/**
 * Returns the R2 object key when `url` points at one of this user's own avatar
 * files on our CDN, otherwise null. Never builds a key from anything else.
 */
export function ownAvatarKey(userId: string, url: string): string | null {
  const prefix = buildFullCdnUrl(`${userId}/avatar/`);
  if (!url.startsWith(prefix)) return null;
  const file = url.slice(prefix.length);
  if (!AVATAR_FILE_PATTERN.test(file)) return null;
  return `${userId}/avatar/${file}`;
}

function parseAvatarUrl(
  userId: string,
  value: string | null,
  current: string | null,
): string | null {
  if (value === null) return null;
  if (value === current) return value;
  if (!ownAvatarKey(userId, value)) {
    throw new HttpError(
      400,
      "Avatar must be an image uploaded to your account.",
    );
  }
  return value;
}

function isUniqueViolation(error: unknown): boolean {
  const seen = new Set<unknown>();
  let node: unknown = error;
  while (node && typeof node === "object" && !seen.has(node)) {
    seen.add(node);
    const record = node as Record<string, unknown>;
    if (record.code === "23505" || record.errno === "23505") return true;
    node = record.cause;
  }
  return false;
}

async function removeReplacedAvatar(
  userId: string,
  previous: string | null,
  next: string | null,
  log: ProfileLogger,
) {
  // Replacing or removing the photo deletes the previous own file.
  if (!previous || previous === next) return;
  const key = ownAvatarKey(userId, previous);
  if (!key) return;
  try {
    await deleteObject(key);
  } catch (error) {
    // A leftover file is harmless; the profile update already succeeded.
    log.error({ err: error, key }, "Failed to delete replaced avatar");
  }
}

export function toPrivateUser(row: UserRow): PrivateUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    avatarUrl: row.avatarUrl ?? null,
    slug: row.slug,
    type: row.type,
    description: row.description ?? null,
    isVerified: row.isVerified,
    socialLinks: row.profile?.socialLinks ?? {},
    googleLinked: Boolean(row.googleId),
    hasPassword: Boolean(row.passwordHash),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function updateProfile(
  userId: string,
  input: UpdateProfileInput,
  log: ProfileLogger,
): Promise<UserRow> {
  const [current] = await db.select().from(users).where(eq(users.id, userId));
  if (!current) throw new HttpError(404, "User not found.");

  const patch: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };

  if (input.name !== undefined) {
    const name = input.name.trim();
    if (!name) throw new HttpError(400, "Name is required.");
    if (name.length > MAX_NAME_LENGTH) {
      throw new HttpError(400, "Name is too long.");
    }
    patch.name = name;
  }
  if (input.description !== undefined) {
    const bio = input.description === null ? "" : input.description.trim();
    if (bio.length > MAX_BIO_LENGTH) {
      throw new HttpError(
        400,
        `Bio must be ${MAX_BIO_LENGTH} characters or fewer.`,
      );
    }
    patch.description = bio || null;
  }
  if (input.slug !== undefined) patch.slug = parseUsername(input.slug);
  if (input.avatarUrl !== undefined) {
    patch.avatarUrl = parseAvatarUrl(
      userId,
      input.avatarUrl,
      current.avatarUrl,
    );
  }
  if (input.socialLinks !== undefined) {
    patch.profile = {
      ...(current.profile ?? {}),
      socialLinks: parseSocialLinks(input.socialLinks),
    };
  }

  let updated: UserRow | undefined;
  try {
    [updated] = await db
      .update(users)
      .set(patch)
      .where(eq(users.id, userId))
      .returning();
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new HttpError(409, "That username is already taken.");
    }
    throw error;
  }
  if (!updated) throw new HttpError(404, "User not found.");

  if (patch.avatarUrl !== undefined) {
    await removeReplacedAvatar(
      userId,
      current.avatarUrl,
      updated.avatarUrl,
      log,
    );
  }
  return updated;
}

export async function getPublicProfile(
  username: string,
): Promise<PublicProfile | null> {
  const [row] = await db
    .select({
      id: users.id,
      name: users.name,
      avatarUrl: users.avatarUrl,
      description: users.description,
      slug: users.slug,
      profile: users.profile,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.slug, username.trim().toLowerCase()));
  if (!row) return null;
  const hosted = await getHostedEvents(row.id);
  return {
    name: row.name,
    avatarUrl: row.avatarUrl ?? null,
    description: row.description ?? null,
    slug: row.slug,
    socialLinks: row.profile?.socialLinks ?? {},
    joinedAt: row.createdAt.toISOString(),
    hostedCount: hosted.hostedCount,
    upcomingEvents: hosted.upcoming,
    pastEvents: hosted.past,
  };
}
