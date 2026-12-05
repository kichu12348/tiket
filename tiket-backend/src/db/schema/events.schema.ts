import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  boolean,
  integer,
  jsonb,
  bigserial,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { v7 as uuidv7 } from "uuid";
import { eventStatusEnum, locationTypeEnum } from "./enums.schema";
import { users } from "./users.schema";

export interface EventSocialLinks {
  website?: string | null;
  instagram?: string | null;
  twitter?: string | null;
  linkedin?: string | null;
  youtube?: string | null;
  community?: string | null;
}

export interface CustomInsightWidget {
  id: string;
  title: string;
  fieldId: string;
  chartType: "bar" | "donut" | "stat" | "table";
  filterTicketTypeId?: string | null;
  filterStatus?: "all" | "checked_in" | "active";
}

export interface EventBankAccount {
  accountHolderName: string;
  accountType?: "current" | "saving";
  phone: string;
  accountNumber: string;
  ifscCode: string;
  bankName: string;
  upiId?: string | null;
  updatedAt?: string;
}

export interface EventThemeSwatch {
  color: string;
  percentage?: number;
}

export interface EventThemePalette {
  colors: string[];
  vibrant: EventThemeSwatch[];
  neutral: EventThemeSwatch[];
}

export interface EventTheme {
  preset: "minimal";
  mode: "dark";
  color: string;
  extractedPalette?: EventThemePalette | null;
  fontFamily: string;
}

export const DEFAULT_EVENT_THEME: EventTheme = {
  preset: "minimal",
  mode: "dark",
  color: "#52525b",
  extractedPalette: null,
  fontFamily: "'Inter', sans-serif",
};

const DEFAULT_EVENT_THEME_SQL = sql.raw(
  `'${JSON.stringify(DEFAULT_EVENT_THEME).replaceAll("'", "''")}'::jsonb`,
);

export const events = pgTable("events", {
  id: uuid("id").primaryKey().$defaultFn(uuidv7),
  title: varchar("title", { length: 255 }).notNull(),
  slug: varchar("slug", { length: 255 }).unique().notNull(),
  description: text("description"),
  coverImage: text("cover_image"),
  theme: jsonb("theme")
    .$type<EventTheme>()
    .notNull()
    .default(DEFAULT_EVENT_THEME_SQL),
  locationType: locationTypeEnum("location_type").notNull().default("offline"),
  locationDetails: jsonb("location_details"), // Maps link, address, or meeting URL
  socialLinks: jsonb("social_links").$type<EventSocialLinks>(),
  startDate: timestamp("start_date").notNull(),
  endDate: timestamp("end_date").notNull(),
  timezone: varchar("timezone", { length: 50 }).notNull().default("UTC"),
  registrationStart: timestamp("registration_start"),
  registrationEnd: timestamp("registration_end"),
  requireApproval: boolean("require_approval").notNull().default(false),
  showCreatorAsHost: boolean("show_creator_as_host").notNull().default(true),
  capacity: integer("capacity"), // null means unlimited
  overbookingLimit: integer("overbooking_limit").notNull().default(0),
  platformFeeBps: integer("platform_fee_bps").notNull().default(400),
  gatewayFeeBps: integer("gateway_fee_bps").notNull().default(200),
  version: integer("version").notNull().default(0),
  status: eventStatusEnum("status").notNull().default("draft"),
  customInsightsConfig: jsonb("custom_insights_config")
    .$type<CustomInsightWidget[]>()
    .default([]),
  bankAccount: jsonb("bank_account").$type<EventBankAccount>(),
  organizationId: uuid("organization_id")
    .references(() => users.id)
    .notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const eventRoles = pgTable("event_roles", {
  id: uuid("id").primaryKey().$defaultFn(uuidv7),
  eventId: uuid("event_id")
    .references(() => events.id, { onDelete: "cascade" })
    .notNull(),
  name: varchar("name", { length: 100 }).notNull(), // admin, volunteer, scanner, etc.
  permissions: jsonb("permissions").notNull().default("[]"), // array of permissions
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const eventTeamMembers = pgTable("event_team_members", {
  id: uuid("id").primaryKey().$defaultFn(uuidv7),
  eventId: uuid("event_id")
    .references(() => events.id, { onDelete: "cascade" })
    .notNull(),
  userId: uuid("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  roleId: uuid("role_id")
    .references(() => eventRoles.id, { onDelete: "restrict" })
    .notNull(),
  isPublic: boolean("is_public").notNull().default(true),
  displayTitle: varchar("display_title", { length: 100 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const eventHostInvitations = pgTable(
  "event_host_invitations",
  {
    id: uuid("id").primaryKey().$defaultFn(uuidv7),
    eventId: uuid("event_id")
      .references(() => events.id, { onDelete: "cascade" })
      .notNull(),
    email: varchar("email", { length: 255 }).notNull(),
    roleId: uuid("role_id")
      .references(() => eventRoles.id, { onDelete: "cascade" })
      .notNull(),
    isPublic: boolean("is_public").notNull().default(true),
    displayTitle: varchar("display_title", { length: 100 }),
    tokenHash: varchar("token_hash", { length: 64 }).unique().notNull(),
    status: varchar("status", {
      enum: ["pending", "accepted", "revoked", "expired"],
    })
      .notNull()
      .default("pending"),
    invitedBy: uuid("invited_by").references(() => users.id, {
      onDelete: "set null",
    }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("event_host_invitations_event_email_idx").on(
      table.eventId,
      table.email,
    ),
    index("event_host_invitations_status_idx").on(table.status),
  ],
);

export const domainEvents = pgTable(
  "domain_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    eventId: uuid("event_id")
      .references(() => events.id)
      .notNull(),
    version: integer("version").notNull(),
    type: varchar("type", { length: 100 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("domain_event_version").on(table.eventId, table.version),
  ],
);


export const eventBlacklist = pgTable("event_blacklist", {
  id: uuid("id").primaryKey().$defaultFn(uuidv7),
  organizationId: uuid("organization_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  eventId: uuid("event_id").references(() => events.id, { onDelete: "cascade" }),
  targetUserId: uuid("target_user_id").references(() => users.id, {
    onDelete: "cascade",
  }),
  pattern: varchar("pattern", { length: 255 }),
  reason: text("reason"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

