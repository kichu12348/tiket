import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  boolean,
  jsonb,
} from "drizzle-orm/pg-core";
import { v7 as uuidv7 } from "uuid";
import { userTypeEnum } from "./enums.schema";

export interface UserSocialLinks {
  website?: string | null;
  instagram?: string | null;
  twitter?: string | null;
  linkedin?: string | null;
  youtube?: string | null;
  community?: string | null;
}

/** Non-relational profile data. Never query or join on these values. */
export interface UserProfileData {
  socialLinks?: UserSocialLinks;
}

/** One signed-in device. Stores a coarse label only, never an IP or raw user agent. */
export interface UserSession {
  id: string;
  browser: string;
  os: string;
  device: "desktop" | "mobile";
  location: string | null;
  /** ISO timestamp of the sign-in. */
  createdAt: string;
}

export const users = pgTable("users", {
  id: uuid("id").primaryKey().$defaultFn(uuidv7),
  name: varchar("name", { length: 255 }).notNull(),
  email: varchar("email", { length: 255 }).unique().notNull(),
  passwordHash: text("password_hash"),
  googleId: varchar("google_id", { length: 255 }).unique(),
  avatarUrl: text("avatar_url"),
  type: userTypeEnum("type").notNull().default("individual"),
  description: text("description"),
  profile: jsonb("profile").$type<UserProfileData>(),
  /** Active devices. Pruned only when a new login happens; no cron needed. */
  sessions: jsonb("sessions").$type<UserSession[]>(),
  isVerified: boolean("is_verified").default(false),
  otpHash: text("otp_hash"),
  otpExpiresAt: timestamp("otp_expires_at"),
  slug: varchar("slug", { length: 255 }).unique().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
