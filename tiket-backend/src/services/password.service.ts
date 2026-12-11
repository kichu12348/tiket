import crypto from "crypto";
import { and, eq, isNotNull } from "drizzle-orm";
import db from "@db";
import { users } from "@db/schema";
import { HttpError } from "../utils/errors";
import { getRedisClient } from "../utils/redis";
import { deliverMail } from "./mail.service";

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const CODE_TTL_SECONDS = 10 * 60;
export const CODE_COOLDOWN_SECONDS = 60;
/** Wrong codes, and wrong current passwords, allowed per window. */
export const MAX_ATTEMPTS = 5;

export interface SetPasswordInput {
  newPassword: string;
  currentPassword?: string;
  code?: string;
}

const keys = (userId: string) => ({
  code: `pwcode:${userId}`,
  codeTries: `pwcode:tries:${userId}`,
  cooldown: `pwcode:cool:${userId}`,
  passwordTries: `pwcheck:tries:${userId}`,
});

/** Redis is the only store for these short-lived secrets; if it is down, fail closed. */
async function redis(command: string, args: string[]): Promise<unknown> {
  try {
    return await getRedisClient().send(command, args);
  } catch {
    throw new HttpError(
      503,
      "We couldn't verify that right now. Try again in a moment.",
    );
  }
}

const codeSecret = () =>
  process.env.OTP_HASH_SECERT || process.env.JWT_SECRET || "";

/** Bound to the user and to this purpose, so a sign-in code can't be replayed here. */
export function hashPasswordCode(userId: string, code: string): string {
  return crypto
    .createHmac("sha256", codeSecret())
    .update(`password:${userId}:${code}`)
    .digest("base64");
}

function sameHash(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

/** Counts a try; throws once the window's allowance is used up. */
async function countTry(key: string, onLimit: () => Promise<void>) {
  const tries = Number(await redis("INCR", [key]));
  if (tries === 1) await redis("EXPIRE", [key, String(CODE_TTL_SECONDS)]);
  if (tries > MAX_ATTEMPTS) {
    await onLimit();
    throw new HttpError(429, "Too many attempts. Please try again later.");
  }
}

export async function sendPasswordCode(userId: string): Promise<void> {
  const [user] = await db
    .select({ id: users.id, email: users.email, name: users.name })
    .from(users)
    .where(eq(users.id, userId));
  if (!user) throw new HttpError(404, "User not found.");

  const k = keys(userId);
  const claimed = await redis("SET", [
    k.cooldown,
    "1",
    "NX",
    "EX",
    String(CODE_COOLDOWN_SECONDS),
  ]);
  if (claimed !== "OK") {
    throw new HttpError(429, "Please wait a minute before requesting another code.");
  }

  const code = crypto.randomInt(100000, 1000000).toString();
  await redis("SET", [
    k.code,
    hashPasswordCode(userId, code),
    "EX",
    String(CODE_TTL_SECONDS),
  ]);
  await redis("DEL", [k.codeTries]);
  try {
    await deliverMail({
      recipientEmail: user.email,
      recipientName: user.name,
      subject: "Your Tiket password code",
      body: `<p>Your code is <strong>${code}</strong>. It expires in 10 minutes.</p><p>If you didn't ask for it, you can ignore this email.</p>`,
    });
  } catch (error) {
    // No email went out, so don't make the user wait out the cooldown.
    await redis("DEL", [k.code, k.cooldown]).catch(() => undefined);
    throw error;
  }
}

async function verifyPasswordCode(userId: string, code: string) {
  const k = keys(userId);
  await countTry(k.codeTries, async () => {
    await redis("DEL", [k.code]);
  });
  const stored = await redis("GET", [k.code]);
  if (typeof stored !== "string") {
    throw new HttpError(400, "That code has expired. Request a new one.");
  }
  if (!sameHash(stored, hashPasswordCode(userId, code))) {
    throw new HttpError(400, "That code isn't right.");
  }
  await redis("DEL", [k.code, k.codeTries]);
}

async function verifyCurrentPassword(
  userId: string,
  password: string,
  hash: string,
) {
  const k = keys(userId);
  await countTry(k.passwordTries, async () => undefined);
  if (!(await Bun.password.verify(password, hash))) {
    throw new HttpError(400, "Current password is incorrect.");
  }
  await redis("DEL", [k.passwordTries]);
}

/**
 * Sets or changes the password. Someone with no password must prove they own
 * the email with a code. Someone with one proves it with the current password,
 * or, if they forgot it, with a code.
 */
export async function setPassword(
  userId: string,
  input: SetPasswordInput,
): Promise<void> {
  const { newPassword } = input;
  if (
    newPassword.length < PASSWORD_MIN_LENGTH ||
    newPassword.length > PASSWORD_MAX_LENGTH
  ) {
    throw new HttpError(
      400,
      `Password must be ${PASSWORD_MIN_LENGTH}-${PASSWORD_MAX_LENGTH} characters.`,
    );
  }

  const [user] = await db
    .select({ passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.id, userId));
  if (!user) throw new HttpError(404, "User not found.");

  const code = input.code?.trim();
  if (user.passwordHash && input.currentPassword) {
    await verifyCurrentPassword(userId, input.currentPassword, user.passwordHash);
  } else if (code) {
    await verifyPasswordCode(userId, code);
  } else {
    throw new HttpError(
      400,
      user.passwordHash
        ? "Enter your current password or the code we emailed you."
        : "Enter the code we emailed you.",
    );
  }

  const passwordHash = await Bun.password.hash(newPassword, {
    algorithm: "bcrypt",
    cost: 10,
  });
  await db
    .update(users)
    .set({ passwordHash, updatedAt: new Date() })
    .where(eq(users.id, userId));
}

/** Removes the Google link. Email-code sign-in always remains, so nobody is locked out. */
export async function unlinkGoogle(userId: string): Promise<void> {
  const rows = await db
    .update(users)
    .set({ googleId: null, updatedAt: new Date() })
    .where(and(eq(users.id, userId), isNotNull(users.googleId)))
    .returning({ id: users.id });
  if (rows.length === 0) {
    throw new HttpError(400, "Google isn't linked to this account.");
  }
}
