import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  boolean,
  integer,
  smallint,
  index,
  jsonb,
} from "drizzle-orm/pg-core";
import { v7 as uuidv7 } from "uuid";
import { emailDeliveryStatusEnum, emailTemplateTypeEnum } from "./enums.schema";
import { users } from "./users.schema";
import { events } from "./events.schema";
import type { CompiledEmail, EmailDocumentJSON } from "@tiket/email-compiler";

export type {
  CompiledEmail,
  EmailDocumentJSON,
  EmailNodeJSON,
  StyleObject,
} from "@tiket/email-compiler";

/** An organizer's own SMTP account. Stored as written, password included. */
export interface OrganizerSmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  username: string;
  password: string;
  fromEmail: string;
  fromName?: string;
}

/** Values filled into a compiled body, keyed by the body's `variables`. */
export type EmailVars = Record<string, string>;

/**
 * A compiled email body (`{ html, variables }`) with its `{{tokens}}` left in
 * place. Rows are never updated: `hash` is the SHA-256 of `content.html`, so the
 * same body is stored once and an old log keeps the body it was sent with.
 */
export const emailBodies = pgTable("email_bodies", {
  id: uuid("id").primaryKey().$defaultFn(uuidv7),
  hash: varchar("hash", { length: 64 }).notNull().unique(),
  content: jsonb("content").$type<CompiledEmail>().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const emailTemplates = pgTable("email_templates", {
  id: uuid("id").primaryKey().$defaultFn(uuidv7),
  eventId: uuid("event_id")
    .references(() => events.id, { onDelete: "cascade" })
    .notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  type: emailTemplateTypeEnum("type").notNull().default("custom"),
  subject: text("subject").notNull(),
  /** Editor document. The source of truth; `bodyId` is its compiled form. */
  body: jsonb("body").$type<EmailDocumentJSON>().notNull(),
  bodyId: uuid("body_id").references(() => emailBodies.id),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const emailLogs = pgTable("email_logs", {
  id: uuid("id").primaryKey().$defaultFn(uuidv7),
  eventId: uuid("event_id")
    .references(() => events.id, { onDelete: "cascade" })
    .notNull(),
  templateId: uuid("template_id").references(() => emailTemplates.id, {
    onDelete: "set null",
  }),
  templateType: varchar("template_type", { length: 50 })
    .notNull()
    .default("custom"),
  recipientEmail: varchar("recipient_email", { length: 255 }).notNull(),
  recipientName: varchar("recipient_name", { length: 255 }),
  subject: text("subject").notNull(),
  /** The email is `renderCompiled(body, vars)`. */
  bodyId: uuid("body_id").references(() => emailBodies.id),
  vars: jsonb("vars").$type<EmailVars>().notNull().default({}),
  providerId: varchar("provider_id", { length: 64 }),
  status: emailDeliveryStatusEnum("status").notNull().default("sent"),
  errorMessage: text("error_message"),
  openedAt: timestamp("opened_at", { withTimezone: true }),
  openCount: integer("open_count").notNull().default(0),
  resentCount: integer("resent_count").notNull().default(0),
  lastResentAt: timestamp("last_resent_at", { withTimezone: true }),
  sentAt: timestamp("sent_at").defaultNow().notNull(),
});

export const emailConnections = pgTable("email_connections", {
  userId: uuid("user_id")
    .references(() => users.id)
    .primaryKey(),
  config: jsonb("config").$type<OrganizerSmtpConfig>().notNull(),
});

/** Lower runs first. */
export const DELIVERY_PRIORITY = {
  transactional: 0,
  default: 1,
  bulk: 2,
} as const;

export const deliveryJobs = pgTable(
  "delivery_jobs",
  {
    key: varchar("key", { length: 255 }).primaryKey(),
    eventId: uuid("event_id")
      .references(() => events.id)
      .notNull(),
    payload: jsonb("payload")
      .$type<{
        recipientEmail: string;
        recipientName?: string;
        subject: string;
        bodyId: string;
        vars: EmailVars;
        templateId?: string;
        templateType?: string;
      }>()
      .notNull(),
    status: varchar("status", {
      enum: ["queued", "processing", "sent", "failed", "uncertain"],
    })
      .notNull()
      .default("queued"),
    error: text("error"),
    priority: smallint("priority").notNull().default(DELIVERY_PRIORITY.default),
    /** The job is not picked up before this time (a full provider quota resets later). */
    runAfter: timestamp("run_after", { withTimezone: true })
      .notNull()
      .defaultNow(),
    attempts: integer("attempts").notNull().default(0),
    providerId: varchar("provider_id", { length: 64 }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("delivery_jobs_ready_idx").on(
      table.status,
      table.runAfter,
      table.priority,
    ),
  ],
);
