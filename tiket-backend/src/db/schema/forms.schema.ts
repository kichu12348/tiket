import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  integer,
  jsonb,
  index,
} from "drizzle-orm/pg-core";
import { v7 as uuidv7 } from "uuid";
import { formTypeEnum } from "./enums.schema";
import { users } from "./users.schema";
import { events } from "./events.schema";
import { tickets } from "./tickets.schema";
import type {
  FieldConditionConfig,
  VisibilityConditions,
} from "../../utils/registration-validation";

export type FormFieldType =
  | "text"
  | "long_text"
  | "email"
  | "phone"
  | "number"
  | "single_select"
  | "multi_select"
  | "datetime"
  | "rating"
  | "url"
  | "checkbox";

export interface FormFieldOptionsConfig {
  choices?: string[];
  min?: number | null;
  max?: number | null;
  allowCustom?: boolean | null;
  isMulti?: boolean | null;
  dateTimeMode?: "both" | "date" | "time" | null;
  conditions?: VisibilityConditions | FieldConditionConfig | null;
}

export type {
  VisibilityConditionOperator,
  VisibilityConditionRule,
  VisibilityConditionsConfig,
  VisibilityConditions,
} from "../../utils/registration-validation";

export interface FormFieldDefinition {
  id: string;
  eventId: string;
  name: string;
  label: string;
  fieldType: FormFieldType;
  isRequired: boolean;
  isLocked?: boolean;
  options: string[] | FormFieldOptionsConfig | null;
  conditions?: VisibilityConditions | FieldConditionConfig | null;
  sortOrder: number;
  page: number;
  createdAt: string | Date;
}

export interface TicketFormResponseItem {
  fieldId: string;
  /** `string[]` only for an active Multi Select question. */
  responseValue: string | string[];
}

export const forms = pgTable(
  "forms",
  {
    id: uuid("id").primaryKey().$defaultFn(uuidv7),
    eventId: uuid("event_id")
      .references(() => events.id, { onDelete: "cascade" })
      .notNull(),
    type: formTypeEnum("type").notNull().default("registration"),
    title: varchar("title", { length: 255 })
      .notNull()
      .default("Registration Form"),
    fields: jsonb("fields")
      .$type<FormFieldDefinition[]>()
      .notNull()
      .default([]),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [index("forms_event_type_idx").on(table.eventId, table.type)],
);

export const formResponses = pgTable(
  "form_responses",
  {
    id: uuid("id").primaryKey().$defaultFn(uuidv7),
    formId: uuid("form_id")
      .references(() => forms.id, { onDelete: "cascade" })
      .notNull(),
    eventId: uuid("event_id")
      .references(() => events.id, { onDelete: "cascade" })
      .notNull(),
    type: formTypeEnum("type").notNull().default("registration"),
    userId: uuid("user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    ticketId: uuid("ticket_id").references(() => tickets.id, {
      onDelete: "cascade",
    }),
    responses: jsonb("responses")
      .$type<TicketFormResponseItem[]>()
      .notNull()
      .default([]),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("form_responses_form_idx").on(table.formId),
    index("form_responses_event_idx").on(table.eventId),
    index("form_responses_ticket_idx").on(table.ticketId),
  ],
);

// Backward-compatibility type & value placeholder for existing test suites
export const formFields = {} as unknown as {
  $inferSelect: FormFieldDefinition;
  $inferInsert: FormFieldDefinition;
};
export type formFields = typeof formFields;

export const uploads = pgTable("uploads", {
  id: uuid("id").primaryKey().$defaultFn(uuidv7),
  eventId: uuid("event_id")
    .references(() => events.id)
    .notNull(),
  userId: uuid("user_id")
    .references(() => users.id)
    .notNull(),
  fieldId: uuid("field_id").notNull(),
  filename: varchar("filename", { length: 255 }).notNull(),
  contentType: varchar("content_type", { length: 120 }).notNull(),
  size: integer("size").notNull(),
  objectKey: text("object_key").notNull(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});
