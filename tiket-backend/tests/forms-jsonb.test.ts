import { describe, expect, spyOn, test } from "bun:test";
import type { FastifyReply, FastifyRequest } from "fastify";
import {
  validateFormResponses,
  sortFormFields,
  sanitizeFieldOptions,
  isProtectedStandardField,
  type FormResponse,
} from "../src/utils/registration-validation";
import db from "../src/db";
import {
  forms,
  formResponses,
  formTypeEnum,
  tickets,
  type FormFieldDefinition,
} from "../src/db/schema";
import type { Database } from "../src/db/types";
import {
  seedDefaultFormForEvent,
  createField,
  getFields,
  deleteField,
  replaceFormFields,
} from "../src/controllers/form.controller";
import { getAttendeeFormResponses } from "../src/controllers/attendee.controller";
import { getTicketPass } from "../src/controllers/ticket.controller";
import { createCheckout } from "../src/services/checkout.service";
import * as permissions from "../src/utils/permissions";
import * as inventoryService from "../src/services/inventory.service";
import * as notificationsService from "../src/services/notifications.service";
import * as redisLockService from "../src/services/redis-lock.service";
import * as realtimeService from "../src/services/realtime.service";

describe("Forms JSONB Schema & Validation", () => {
  const sampleFields: FormFieldDefinition[] = [
    {
      id: "field-1",
      eventId: "event-1",
      name: "fullName",
      label: "Full Name",
      fieldType: "text",
      isRequired: true,
      options: null,
      sortOrder: 0,
      page: 1,
      createdAt: new Date().toISOString(),
    },
    {
      id: "field-2",
      eventId: "event-1",
      name: "workEmail",
      label: "Work Email",
      fieldType: "email",
      isRequired: true,
      options: null,
      sortOrder: 1,
      page: 1,
      createdAt: new Date().toISOString(),
    },
    {
      id: "field-3",
      eventId: "event-1",
      name: "tshirtSize",
      label: "T-Shirt Size",
      fieldType: "single_select",
      isRequired: false,
      options: ["S", "M", "L", "XL"],
      sortOrder: 0,
      page: 2,
      createdAt: new Date().toISOString(),
    },
    {
      id: "field-4",
      eventId: "event-1",
      name: "dietaryNeeds",
      label: "Dietary Needs",
      fieldType: "multi_select",
      isRequired: false,
      options: ["Vegetarian", "Vegan", "Gluten-Free", "Halal"],
      sortOrder: 1,
      page: 2,
      createdAt: new Date().toISOString(),
    },
    {
      id: "field-5",
      eventId: "event-1",
      name: "experienceRating",
      label: "Experience Rating",
      fieldType: "rating",
      isRequired: false,
      options: null,
      sortOrder: 2,
      page: 2,
      createdAt: new Date().toISOString(),
    },
    {
      id: "field-6",
      eventId: "event-1",
      name: "portfolioUrl",
      label: "Portfolio URL",
      fieldType: "url",
      isRequired: false,
      options: null,
      sortOrder: 0,
      page: 3,
      createdAt: new Date().toISOString(),
    },
    {
      id: "field-7",
      eventId: "event-1",
      name: "veganNotes",
      label: "Vegan Preference Details",
      fieldType: "text",
      isRequired: true,
      options: null,
      conditions: [
        {
          fieldId: "field-4",
          allowedValues: ["Vegan"],
        },
      ],
      sortOrder: 1,
      page: 3,
      createdAt: new Date().toISOString(),
    },
  ];

  test("validates required text and email fields successfully", () => {
    const responses: FormResponse[] = [
      { fieldId: "field-1", responseValue: "Ada Lovelace" },
      { fieldId: "field-2", responseValue: "ada@example.com" },
    ];

    expect(() => validateFormResponses(sampleFields, responses)).not.toThrow();
  });

  test("throws when a required field is missing or empty", () => {
    const responses: FormResponse[] = [
      { fieldId: "field-2", responseValue: "ada@example.com" },
    ];

    expect(() => validateFormResponses(sampleFields, responses)).toThrow(
      "Full Name is required.",
    );
  });

  test("rejects invalid email formatting", () => {
    const responses: FormResponse[] = [
      { fieldId: "field-1", responseValue: "Ada Lovelace" },
      { fieldId: "field-2", responseValue: "not-an-email" },
    ];

    expect(() => validateFormResponses(sampleFields, responses)).toThrow(
      "Invalid answer for Work Email.",
    );
  });

  test("validates single_select allowed choices", () => {
    const valid: FormResponse[] = [
      { fieldId: "field-1", responseValue: "Ada Lovelace" },
      { fieldId: "field-2", responseValue: "ada@example.com" },
      { fieldId: "field-3", responseValue: "M" },
    ];
    expect(() => validateFormResponses(sampleFields, valid)).not.toThrow();

    const invalid: FormResponse[] = [
      { fieldId: "field-1", responseValue: "Ada Lovelace" },
      { fieldId: "field-2", responseValue: "ada@example.com" },
      { fieldId: "field-3", responseValue: "XXXL" },
    ];
    expect(() => validateFormResponses(sampleFields, invalid)).toThrow(
      "Invalid answer for T-Shirt Size.",
    );
  });

  test("validates multi_select JSON array and choices", () => {
    const valid: FormResponse[] = [
      { fieldId: "field-1", responseValue: "Ada Lovelace" },
      { fieldId: "field-2", responseValue: "ada@example.com" },
      {
        fieldId: "field-4",
        responseValue: JSON.stringify(["Vegetarian", "Halal"]),
      },
    ];
    expect(() => validateFormResponses(sampleFields, valid)).not.toThrow();

    const invalid: FormResponse[] = [
      { fieldId: "field-1", responseValue: "Ada Lovelace" },
      { fieldId: "field-2", responseValue: "ada@example.com" },
      {
        fieldId: "field-4",
        responseValue: JSON.stringify(["Vegetarian", "Keto"]),
      },
    ];
    expect(() => validateFormResponses(sampleFields, invalid)).toThrow(
      "Invalid answer for Dietary Needs.",
    );
  });

  test("validates rating field range (1 to 5)", () => {
    const valid: FormResponse[] = [
      { fieldId: "field-1", responseValue: "Ada Lovelace" },
      { fieldId: "field-2", responseValue: "ada@example.com" },
      { fieldId: "field-5", responseValue: "5" },
    ];
    expect(() => validateFormResponses(sampleFields, valid)).not.toThrow();

    const invalid: FormResponse[] = [
      { fieldId: "field-1", responseValue: "Ada Lovelace" },
      { fieldId: "field-2", responseValue: "ada@example.com" },
      { fieldId: "field-5", responseValue: "10" },
    ];
    expect(() => validateFormResponses(sampleFields, invalid)).toThrow(
      "Invalid answer for Experience Rating.",
    );
  });

  test("validates url format", () => {
    const valid: FormResponse[] = [
      { fieldId: "field-1", responseValue: "Ada Lovelace" },
      { fieldId: "field-2", responseValue: "ada@example.com" },
      {
        fieldId: "field-6",
        responseValue: "https://example.com/ada",
      },
    ];
    expect(() => validateFormResponses(sampleFields, valid)).not.toThrow();

    const invalid: FormResponse[] = [
      { fieldId: "field-1", responseValue: "Ada Lovelace" },
      { fieldId: "field-2", responseValue: "ada@example.com" },
      { fieldId: "field-6", responseValue: "not-a-url" },
    ];
    expect(() => validateFormResponses(sampleFields, invalid)).toThrow(
      "Invalid answer for Portfolio URL.",
    );
  });

  test("allows custom unlisted responses on select and multi_select only with allowCustom", () => {
    const customFields: FormFieldDefinition[] = [
      {
        id: "cf-1",
        eventId: "event-1",
        name: "role",
        label: "Your Role",
        fieldType: "single_select",
        isRequired: true,
        options: {
          choices: ["Engineer", "Designer", "Product Manager"],
          allowCustom: true,
        },
        sortOrder: 0,
        page: 1,
        createdAt: new Date().toISOString(),
      },
      {
        id: "cf-2",
        eventId: "event-1",
        name: "skills",
        label: "Skills",
        fieldType: "multi_select",
        isRequired: false,
        options: {
          choices: ["React", "Bun", "PostgreSQL"],
          allowCustom: true,
        },
        sortOrder: 1,
        page: 1,
        createdAt: new Date().toISOString(),
      },
    ];

    // Single select custom value
    const customSingle: FormResponse[] = [
      { fieldId: "cf-1", responseValue: "Chief Happiness Officer" },
    ];
    expect(() =>
      validateFormResponses(customFields, customSingle),
    ).not.toThrow();

    // Multi select accepts unlisted choices when allowCustom is stored
    const customMulti: FormResponse[] = [
      { fieldId: "cf-1", responseValue: "Engineer" },
      { fieldId: "cf-2", responseValue: JSON.stringify(["React", "Rust"]) },
    ];
    expect(() =>
      validateFormResponses(customFields, customMulti),
    ).not.toThrow();
    // ...but not blank or oversized ones
    for (const bad of [" ", "x".repeat(256)]) {
      expect(() =>
        validateFormResponses(customFields, [
          { fieldId: "cf-1", responseValue: "Engineer" },
          { fieldId: "cf-2", responseValue: JSON.stringify(["React", bad]) },
        ]),
      ).toThrow();
    }
    // Without allowCustom, unlisted choices are still rejected
    const strictFields = customFields.map((f) => ({
      ...f,
      options: { choices: ["Engineer", "Designer", "React", "Bun"] },
    }));
    expect(() => validateFormResponses(strictFields, customMulti)).toThrow();
    expect(() =>
      validateFormResponses(strictFields, [
        { fieldId: "cf-1", responseValue: "Chief Happiness Officer" },
      ]),
    ).toThrow();
  });
  test("enforces conditional visibility and requirement", () => {
    // When condition is NOT met (Dietary Needs = ["Vegetarian"]), field-7 is hidden and not required
    const withoutCondition: FormResponse[] = [
      { fieldId: "field-1", responseValue: "Ada Lovelace" },
      { fieldId: "field-2", responseValue: "ada@example.com" },
      { fieldId: "field-4", responseValue: JSON.stringify(["Vegetarian"]) },
    ];
    expect(() =>
      validateFormResponses(sampleFields, withoutCondition),
    ).not.toThrow();

    // When condition IS met (Dietary Needs includes "Vegan"), field-7 is required
    const conditionMetMissing: FormResponse[] = [
      { fieldId: "field-1", responseValue: "Ada Lovelace" },
      { fieldId: "field-2", responseValue: "ada@example.com" },
      { fieldId: "field-4", responseValue: JSON.stringify(["Vegan"]) },
    ];
    expect(() =>
      validateFormResponses(sampleFields, conditionMetMissing),
    ).toThrow("Vegan Preference Details is required.");

    // When condition is met and field-7 is answered
    const conditionMetProvided: FormResponse[] = [
      { fieldId: "field-1", responseValue: "Ada Lovelace" },
      { fieldId: "field-2", responseValue: "ada@example.com" },
      { fieldId: "field-4", responseValue: JSON.stringify(["Vegan"]) },
      { fieldId: "field-7", responseValue: "Strict oat milk only" },
    ];
    expect(() =>
      validateFormResponses(sampleFields, conditionMetProvided),
    ).not.toThrow();
  });

  test("JSONB page deletion drops page fields and shifts higher pages down", () => {
    const pageNumToDelete = 2;
    const currentFields = [...sampleFields];

    const remainingAndShifted = currentFields
      .filter((f) => f.page !== pageNumToDelete)
      .map((f) => (f.page > pageNumToDelete ? { ...f, page: f.page - 1 } : f));

    // Page 2 fields (field-3, field-4, field-5) should be deleted
    expect(remainingAndShifted.some((f) => f.id === "field-3")).toBe(false);
    expect(remainingAndShifted.some((f) => f.id === "field-4")).toBe(false);
    expect(remainingAndShifted.some((f) => f.id === "field-5")).toBe(false);

    // Page 1 fields should remain on page 1
    const p1 = remainingAndShifted.filter((f) => f.page === 1);
    expect(p1.map((f) => f.id)).toEqual(["field-1", "field-2"]);

    // Former Page 3 fields (field-6, field-7) should now be shifted to page 2
    const p2 = remainingAndShifted.filter((f) => f.page === 2);
    expect(p2.map((f) => f.id)).toEqual(["field-6", "field-7"]);
  });

  test("JSONB field CRUD operations mutate array cleanly", () => {
    let fields = [...sampleFields];

    // Create
    const newField: FormFieldDefinition = {
      id: "field-8",
      eventId: "event-1",
      name: "github",
      label: "GitHub Profile",
      fieldType: "url",
      isRequired: false,
      options: null,
      sortOrder: 2,
      page: 1,
      createdAt: new Date().toISOString(),
    };
    fields = [...fields, newField];
    expect(fields.find((f) => f.id === "field-8")).toBeDefined();

    // Update
    fields = fields.map((f) =>
      f.id === "field-8" ? { ...f, label: "GitHub Handle / URL" } : f,
    );
    expect(fields.find((f) => f.id === "field-8")?.label).toBe(
      "GitHub Handle / URL",
    );

    // Delete
    fields = fields.filter((f) => f.id !== "field-8");
    expect(fields.find((f) => f.id === "field-8")).toBeUndefined();
  });

  test("forms and form_responses tables have multi-type columns and tickets.formResponses is removed", () => {
    expect(formTypeEnum.enumValues).toEqual([
      "registration",
      "feedback",
      "custom",
    ]);

    expect(forms).toBeDefined();
    expect(forms.id).toBeDefined();
    expect(forms.eventId).toBeDefined();
    expect(forms.type).toBeDefined();
    expect(forms.title).toBeDefined();
    expect(forms.fields).toBeDefined();
    expect(forms.createdAt).toBeDefined();
    expect(forms.updatedAt).toBeDefined();

    expect(formResponses).toBeDefined();
    expect(formResponses.id).toBeDefined();
    expect(formResponses.formId).toBeDefined();
    expect(formResponses.eventId).toBeDefined();
    expect(formResponses.type).toBeDefined();
    expect(formResponses.userId).toBeDefined();
    expect(formResponses.ticketId).toBeDefined();
    expect(formResponses.responses).toBeDefined();
    expect(formResponses.createdAt).toBeDefined();
    expect(formResponses.updatedAt).toBeDefined();

    expect("formResponses" in tickets).toBe(false);
  });

  test("seedDefaultFormForEvent seeds registration form once and is idempotent", async () => {
    const insertedValues: unknown[] = [];
    let updatedCount = 0;

    const emptyMockDb = {
      select: () => ({
        from: () => ({
          where: () => Promise.resolve([]),
        }),
      }),
      insert: () => ({
        values: (val: unknown) => {
          insertedValues.push(val);
          return Promise.resolve();
        },
      }),
    } as unknown as Database;

    await seedDefaultFormForEvent("event-seed-1", emptyMockDb);
    expect(insertedValues).toHaveLength(1);
    const inserted = insertedValues[0] as {
      eventId: string;
      type: string;
      title: string;
      fields: FormFieldDefinition[];
    };
    expect(inserted.eventId).toBe("event-seed-1");
    expect(inserted.type).toBe("registration");
    expect(inserted.title).toBe("Registration Form");
    expect(inserted.fields.map((f) => f.name)).toEqual(["name", "email"]);

    const existingMockDb = {
      select: () => ({
        from: () => ({
          where: () =>
            Promise.resolve([
              {
                id: "form-existing",
                eventId: "event-seed-1",
                type: "registration",
                title: "Registration Form",
                fields: inserted.fields,
              },
            ]),
        }),
      }),
      insert: () => ({
        values: () => {
          insertedValues.push("unexpected");
          return Promise.resolve();
        },
      }),
      update: () => ({
        set: () => ({
          where: () => {
            updatedCount += 1;
            return Promise.resolve();
          },
        }),
      }),
    } as unknown as Database;

    await seedDefaultFormForEvent("event-seed-1", existingMockDb);
    expect(insertedValues).toHaveLength(1);
    expect(updatedCount).toBe(0);
  });

  test("createCheckout inserts form_responses with type 'registration' and omits tickets.formResponses", async () => {
    const insertedTables: Array<{ table: unknown; values: unknown }> = [];
    const spyLock = spyOn(redisLockService, "withRedisLock").mockImplementation(
      async (_key, _ttl, fn) => fn(),
    );
    const spyLockEvent = spyOn(inventoryService, "lockEvent").mockResolvedValue(
      {
        id: "evt-1",
        title: "Test Event",
        slug: "test-event",
        organizationId: "org-1",
        status: "published",
        capacity: 100,
        overbookingLimit: 0,
        requireApproval: false,
        platformFeeBps: 0,
        registrationStart: null,
        registrationEnd: null,
        startDate: new Date(Date.now() + 86400000),
        endDate: new Date(Date.now() + 172800000),
      } as unknown as Awaited<ReturnType<typeof inventoryService.lockEvent>>,
    );
    const spyNotBlacklisted = spyOn(
      inventoryService,
      "assertNotBlacklisted",
    ).mockResolvedValue();
    const spyExpireHolds = spyOn(
      inventoryService,
      "expireHolds",
    ).mockResolvedValue();
    const spyValidateCoupon = spyOn(
      inventoryService,
      "validateCoupon",
    ).mockResolvedValue(undefined);
    const spyAllocated = spyOn(
      inventoryService,
      "allocatedByTier",
    ).mockResolvedValue(new Map());
    const spyCapacity = spyOn(
      inventoryService,
      "assertCapacity",
    ).mockImplementation(() => {});
    const spyEmit = spyOn(inventoryService, "emitEvent").mockResolvedValue(
      undefined,
    );
    const spyEmail = spyOn(
      notificationsService,
      "enqueueOrderEmail",
    ).mockResolvedValue();
    const spyRealtime = spyOn(
      realtimeService,
      "publishEventChange",
    ).mockResolvedValue();

    const registrationField: FormFieldDefinition = {
      id: "field-company",
      eventId: "evt-1",
      name: "company",
      label: "Company",
      fieldType: "text",
      isRequired: true,
      options: null,
      sortOrder: 0,
      page: 1,
      createdAt: new Date().toISOString(),
    };

    const tierRow = {
      id: "tier-1",
      eventId: "evt-1",
      name: "General",
      price: "0.00",
      passFeeToCustomer: true,
      isHidden: false,
      isClosed: false,
      saleStart: null,
      saleEnd: null,
      codePrefix: "TKT",
      codeLength: 6,
      isRefundable: false,
      refundableUntil: null,
      isTransferable: false,
      maxTransfers: 0,
      quantityLimit: 100,
    };

    let selectCount = 0;
    const mockTx = {
      execute: () => Promise.resolve(),
      select: () => ({
        from: () => {
          selectCount += 1;
          const current = selectCount;
          const builder = {
            innerJoin: () => builder,
            where: () => {
              if (current === 1) return Promise.resolve([]); // orders idempotency
              if (current === 2) {
                return { limit: () => Promise.resolve([]) }; // eventTeamMembers
              }
              if (current === 3) {
                return {
                  limit: () =>
                    Promise.resolve([{ id: "buyer-1", email: "b@test.com" }]),
                }; // users
              }
              if (current === 4) {
                return { limit: () => Promise.resolve([]) }; // existing ticket
              }
              if (current === 5) return Promise.resolve([tierRow]); // tier
              if (current === 6) return Promise.resolve([tierRow]); // allEventTiers
              if (current === 7) {
                return Promise.resolve([
                  { id: "form-reg-1", fields: [registrationField] },
                ]); // registration form
              }
              return { limit: () => Promise.resolve([]) }; // generateUniqueTicketCode
            },
          };
          return builder;
        },
      }),
      insert: (table: unknown) => ({
        values: (values: unknown) => {
          insertedTables.push({ table, values });
          return {
            returning: () => {
              if (table === tickets) {
                return Promise.resolve([{ id: "ticket-created-1" }]);
              }
              return Promise.resolve([
                {
                  id: "order-created-1",
                  eventId: "evt-1",
                  userId: "buyer-1",
                  totalPaise: 0,
                },
              ]);
            },
          };
        },
      }),
    };

    const origTransaction = db.transaction;
    (db as unknown as { transaction: typeof db.transaction }).transaction =
      (async (cb: (tx: unknown) => Promise<unknown>) =>
        cb(mockTx)) as typeof db.transaction;

    try {
      await createCheckout(
        {
          eventId: "evt-1",
          ticketTypeId: "tier-1",
          formResponses: [
            { fieldId: "field-company", responseValue: "Acme Labs" },
          ],
        },
        "buyer-1",
        "idem-key-12345678",
      );

      const ticketInsert = insertedTables.find(
        (entry) => entry.table === tickets,
      );
      expect(ticketInsert).toBeDefined();
      expect(
        "formResponses" in (ticketInsert!.values as Record<string, unknown>),
      ).toBe(false);

      const formResponseInsert = insertedTables.find(
        (entry) => entry.table === formResponses,
      );
      expect(formResponseInsert).toBeDefined();
      expect(formResponseInsert!.values).toEqual({
        formId: "form-reg-1",
        eventId: "evt-1",
        type: "registration",
        userId: "buyer-1",
        ticketId: "ticket-created-1",
        responses: [{ fieldId: "field-company", responseValue: "Acme Labs" }],
      });
    } finally {
      db.transaction = origTransaction;
      spyLock.mockRestore();
      spyLockEvent.mockRestore();
      spyNotBlacklisted.mockRestore();
      spyExpireHolds.mockRestore();
      spyValidateCoupon.mockRestore();
      spyAllocated.mockRestore();
      spyCapacity.mockRestore();
      spyEmit.mockRestore();
      spyEmail.mockRestore();
      spyRealtime.mockRestore();
    }
  });

  test("getAttendeeFormResponses and getTicketPass return saved answers from form_responses", async () => {
    const spyVerify = spyOn(
      permissions,
      "verifyEventPermission",
    ).mockResolvedValue(true);

    let mode: "attendee" | "pass" = "attendee";
    let selectIdx = 0;

    const origSelect = db.select;
    (db as unknown as { select: typeof db.select }).select = (() => ({
      from: () => {
        selectIdx += 1;
        const call = selectIdx;
        const builder = {
          innerJoin: () => builder,
          where: () => {
            if (mode === "attendee") {
              if (call === 1) return Promise.resolve([{ id: "ticket-1" }]);
              if (call === 2) {
                return Promise.resolve([
                  {
                    fields: [
                      {
                        id: "f-org",
                        label: "Organization",
                        fieldType: "text",
                        sortOrder: 0,
                      },
                    ],
                  },
                ]);
              }
              return Promise.resolve([
                {
                  responses: [
                    { fieldId: "f-org", responseValue: "Tiket Corp" },
                  ],
                },
              ]);
            }

            if (call === 1) {
              return Promise.resolve([
                {
                  ticket: {
                    id: "ticket-1",
                    userId: "buyer-1",
                    qrCode: "TKT-001",
                    status: "active",
                    createdAt: new Date("2026-11-20T00:00:00Z"),
                  },
                  event: {
                    id: "evt-1",
                    title: "Summit",
                    slug: "summit",
                    organizationId: "org-1",
                    startDate: new Date("2026-12-01T10:00:00Z"),
                    endDate: null,
                    locationType: "online",
                    locationDetails: null,
                    timezone: "UTC",
                    coverImage: null,
                  },
                  ticketType: {
                    id: "tier-1",
                    name: "General",
                    price: "0.00",
                    description: null,
                    isTransferable: false,
                    isRefundable: false,
                    templateImageUrl: "https://cdn.example.com/tier-bg.png",
                    templateConfig: {
                      canvasWidth: 2082,
                      canvasHeight: 576,
                      layers: [],
                    },
                  },
                  attendee: {
                    id: "buyer-1",
                    name: "Ada",
                    email: "ada@test.com",
                  },
                  order: {
                    id: "order-1",
                    totalAmount: "0.00",
                    paymentStatus: "success",
                    createdAt: new Date("2026-11-20T00:00:00Z"),
                  },
                },
              ]);
            }
            if (call === 2) return Promise.resolve([]); // orderItems
            if (call === 3) {
              return Promise.resolve([
                {
                  fields: [
                    {
                      id: "f-org",
                      name: "organization",
                      label: "Organization",
                    },
                  ],
                },
              ]);
            }
            if (call === 4) {
              return {
                limit: () =>
                  Promise.resolve([
                    {
                      responses: [
                        { fieldId: "f-org", responseValue: "Tiket Corp" },
                      ],
                    },
                  ]),
              };
            }
            return {
              orderBy: () => ({
                limit: () => Promise.resolve([]),
              }),
            };
          },
        };
        return builder;
      },
    })) as unknown as typeof db.select;

    interface MockReply {
      statusCode: number;
      body: unknown;
      status: (code: number) => MockReply;
      send: (payload: unknown) => MockReply;
    }

    const makeReply = (): MockReply => {
      const reply: MockReply = {
        statusCode: 200,
        body: null,
        status(code: number) {
          this.statusCode = code;
          return this;
        },
        send(payload: unknown) {
          this.body = payload;
          return this;
        },
      };
      return reply;
    };

    try {
      const attendeeReply = makeReply();
      await getAttendeeFormResponses(
        {
          jwtVerify: async () => ({}),
          user: { id: "org-1" },
          params: { eventId: "evt-1", ticketId: "ticket-1" },
        } as unknown as FastifyRequest<{
          Params: { eventId: string; ticketId: string };
        }>,
        attendeeReply as unknown as FastifyReply,
      );

      expect(attendeeReply.statusCode).toBe(200);
      expect(attendeeReply.body).toEqual({
        responses: [
          {
            fieldId: "f-org",
            label: "Organization",
            fieldType: "text",
            value: "Tiket Corp",
          },
        ],
      });

      mode = "pass";
      selectIdx = 0;
      const passReply = makeReply();
      await getTicketPass(
        {
          jwtVerify: async () => ({}),
          user: { id: "buyer-1", email: "ada@test.com" },
          params: { ticketId: "ticket-1" },
        } as unknown as FastifyRequest<{ Params: { ticketId: string } }>,
        passReply as unknown as FastifyReply,
      );

      expect(passReply.statusCode).toBe(200);
      const passBody = passReply.body as {
        responses: unknown[];
        ticketType: {
          templateImageUrl: string | null;
          templateConfig: unknown;
        };
      };
      expect("template" in (passReply.body as Record<string, unknown>)).toBe(
        false,
      );
      expect(passBody.ticketType.templateImageUrl).toBe(
        "https://cdn.example.com/tier-bg.png",
      );
      expect(passBody.ticketType.templateConfig).toEqual({
        canvasWidth: 2082,
        canvasHeight: 576,
        layers: [],
      });
      expect(passBody.responses).toEqual([
        {
          fieldId: "f-org",
          name: "organization",
          label: "Organization",
          value: "Tiket Corp",
        },
      ]);
    } finally {
      db.select = origSelect;
      spyVerify.mockRestore();
    }
  });

  test("locked standard form fields are marked as isLocked and cannot be removed", () => {
    const lockedField: FormFieldDefinition = {
      id: "locked-name",
      eventId: "event-1",
      name: "name",
      label: "Full Name",
      fieldType: "text",
      isRequired: true,
      isLocked: true,
      options: null,
      sortOrder: 0,
      page: 1,
      createdAt: new Date().toISOString(),
    };

    expect(lockedField.isLocked).toBe(true);
    expect(lockedField.isRequired).toBe(true);

    // Verify deletion guard logic
    const canDelete = (field: FormFieldDefinition) =>
      !field.isLocked && field.name !== "name" && field.name !== "email";

    expect(canDelete(lockedField)).toBe(false);

    const normalField: FormFieldDefinition = {
      id: "normal-field",
      eventId: "event-1",
      name: "company",
      label: "Company",
      fieldType: "text",
      isRequired: false,
      isLocked: false,
      options: null,
      sortOrder: 2,
      page: 1,
      createdAt: new Date().toISOString(),
    };

    expect(canDelete(normalField)).toBe(true);
  });

  test("multi_select with isMulti: false validates as a single selection", () => {
    const singleSelectField: FormFieldDefinition = {
      id: "select-field",
      eventId: "event-1",
      name: "favoriteFruit",
      label: "Favorite Fruit",
      fieldType: "multi_select",
      isRequired: true,
      options: {
        choices: ["Apple", "Banana", "Cherry"],
        isMulti: false,
      },
      sortOrder: 0,
      page: 1,
      createdAt: new Date().toISOString(),
    };

    // Valid single choice passes
    expect(() =>
      validateFormResponses(
        [singleSelectField],
        [{ fieldId: "select-field", responseValue: "Banana" }],
      ),
    ).not.toThrow();

    // Unlisted choice fails: custom answers are single_select (Dropdown) only
    expect(() =>
      validateFormResponses(
        [singleSelectField],
        [{ fieldId: "select-field", responseValue: "Mango" }],
      ),
    ).toThrow();
  });

  test("sortFormFields orders Page 1 standard fields (name, email, phone) ahead of legacy custom fields with sortOrder 0", () => {
    const legacyFields: FormFieldDefinition[] = [
      {
        id: "locked-name",
        eventId: "evt-1",
        name: "name",
        label: "Full Name",
        fieldType: "text",
        isRequired: true,
        isLocked: true,
        options: null,
        sortOrder: 0,
        page: 1,
        createdAt: "2026-11-28T20:01:37.865Z",
      },
      {
        id: "dup-email",
        eventId: "evt-1",
        name: "email",
        label: "email",
        fieldType: "email",
        isRequired: true,
        isLocked: false,
        options: [""],
        sortOrder: 0,
        page: 1,
        createdAt: "2026-11-28T20:05:22.051Z",
      },
      {
        id: "locked-email",
        eventId: "evt-1",
        name: "email",
        label: "Email",
        fieldType: "email",
        isRequired: true,
        isLocked: true,
        options: null,
        sortOrder: 1,
        page: 1,
        createdAt: "2026-11-28T20:01:37.865Z",
      },
      {
        id: "std-phone",
        eventId: "evt-1",
        name: "phone",
        label: "Phone",
        fieldType: "phone",
        isRequired: false,
        isLocked: false,
        options: null,
        sortOrder: 2,
        page: 1,
        createdAt: "2026-11-28T20:02:00.000Z",
      },
    ];

    const sorted = sortFormFields(legacyFields);
    expect(sorted.map((f) => f.id)).toEqual([
      "locked-name",
      "locked-email",
      "std-phone",
      "dup-email",
    ]);

    expect(sanitizeFieldOptions("email", [""])).toBeNull();
    expect(sanitizeFieldOptions("single_select", ["", " Yes ", "  "])).toEqual([
      "Yes",
    ]);

    expect(isProtectedStandardField(legacyFields[2]!, legacyFields)).toBe(true);
    expect(isProtectedStandardField(legacyFields[1]!, legacyFields)).toBe(
      false,
    );
  });

  test("createField, getFields, deleteField, and replaceFormFields enforce standard ordering, sanitize options, and allow deleting unlocked duplicates", async () => {
    const spyVerify = spyOn(
      permissions,
      "verifyEventPermission",
    ).mockResolvedValue(true);

    let storedFields: FormFieldDefinition[] = [
      {
        id: "locked-name",
        eventId: "evt-1",
        name: "name",
        label: "Full Name",
        fieldType: "text",
        isRequired: true,
        isLocked: true,
        options: null,
        conditions: null,
        sortOrder: 0,
        page: 1,
        createdAt: "2026-11-28T20:01:37.865Z",
      },
      {
        id: "dup-email",
        eventId: "evt-1",
        name: "email",
        label: "email",
        fieldType: "email",
        isRequired: true,
        isLocked: false,
        options: [""],
        conditions: null,
        sortOrder: 0,
        page: 1,
        createdAt: "2026-11-28T20:05:22.051Z",
      },
      {
        id: "locked-email",
        eventId: "evt-1",
        name: "email",
        label: "Email",
        fieldType: "email",
        isRequired: true,
        isLocked: true,
        options: null,
        conditions: null,
        sortOrder: 1,
        page: 1,
        createdAt: "2026-11-28T20:01:37.865Z",
      },
    ];

    const origSelect = db.select;
    const origTransaction = db.transaction;

    const makeBuilder = () => {
      const builder = {
        from: () => builder,
        where: () => {
          const res = Promise.resolve([
            { id: "form-1", eventId: "evt-1", fields: storedFields },
          ]);
          return Object.assign(res, {
            for: () =>
              Promise.resolve([
                { id: "form-1", eventId: "evt-1", fields: storedFields },
              ]),
          });
        },
      };
      return builder;
    };

    (db as unknown as { select: typeof db.select }).select = (() =>
      makeBuilder()) as unknown as typeof db.select;

    (db as unknown as { transaction: typeof db.transaction }).transaction =
      (async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          select: () => makeBuilder(),
          update: () => ({
            set: (val: { fields: FormFieldDefinition[] }) => ({
              where: () => {
                storedFields = val.fields;
                return Promise.resolve();
              },
            }),
          }),
          insert: () => ({
            values: (val: { fields: FormFieldDefinition[] }) => {
              storedFields = val.fields;
              return Promise.resolve();
            },
          }),
        })) as typeof db.transaction;

    interface MockReply {
      statusCode: number;
      body: unknown;
      status: (code: number) => MockReply;
      send: (payload: unknown) => MockReply;
    }
    const makeReply = (): MockReply => ({
      statusCode: 200,
      body: null,
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      send(payload: unknown) {
        this.body = payload;
        return this;
      },
    });

    try {
      // 1. Delete unlocked duplicate email field succeeds; deleting locked email fails
      const delDupReply = makeReply();
      await deleteField(
        {
          jwtVerify: async () => ({}),
          user: { id: "org-1" },
          params: { eventId: "evt-1", fieldId: "dup-email" },
        } as unknown as FastifyRequest<{
          Params: { eventId: string; fieldId: string };
        }>,
        delDupReply as unknown as FastifyReply,
      );
      expect(delDupReply.statusCode).toBe(200);
      expect(storedFields.some((f) => f.id === "dup-email")).toBe(false);

      const delLockedReply = makeReply();
      await deleteField(
        {
          jwtVerify: async () => ({}),
          user: { id: "org-1" },
          params: { eventId: "evt-1", fieldId: "locked-email" },
        } as unknown as FastifyRequest<{
          Params: { eventId: string; fieldId: string };
        }>,
        delLockedReply as unknown as FastifyReply,
      );
      expect(delLockedReply.statusCode).toBe(400);

      // 2. Duplicate standard "email" rejected
      const dupReply = makeReply();
      await createField(
        {
          jwtVerify: async () => ({}),
          user: { id: "org-1" },
          params: { eventId: "evt-1" },
          body: {
            name: "email",
            label: "email",
            fieldType: "email",
            sortOrder: 0,
          },
        } as unknown as FastifyRequest<{
          Params: { eventId: string };
          Body: {
            name: string;
            label: string;
            fieldType: "email";
            sortOrder?: number;
          };
        }>,
        dupReply as unknown as FastifyReply,
      );
      expect(dupReply.statusCode).toBe(400);

      // 3. Adding custom field with client sortOrder: 0 and options: [""] on Page 1
      // assigns sortOrder: 3 and options: null
      const customReply = makeReply();
      await createField(
        {
          jwtVerify: async () => ({}),
          user: { id: "org-1" },
          params: { eventId: "evt-1" },
          body: {
            name: "custom_email",
            label: "Secondary Email",
            fieldType: "email",
            options: [""],
            sortOrder: 0,
            page: 1,
          },
        } as unknown as FastifyRequest<{
          Params: { eventId: string };
          Body: {
            name: string;
            label: string;
            fieldType: "email";
            options?: string[] | null;
            sortOrder?: number;
            page?: number;
          };
        }>,
        customReply as unknown as FastifyReply,
      );
      expect(customReply.statusCode).toBe(201);
      const createdCustom = customReply.body as FormFieldDefinition;
      expect(createdCustom.sortOrder).toBe(3);
      expect(createdCustom.options).toBeNull();

      // 4. Enabling standard phone places it at sortOrder: 2
      const phoneReply = makeReply();
      await createField(
        {
          jwtVerify: async () => ({}),
          user: { id: "org-1" },
          params: { eventId: "evt-1" },
          body: {
            name: "phone",
            label: "Phone",
            fieldType: "phone",
            isRequired: false,
            sortOrder: 0,
            page: 1,
          },
        } as unknown as FastifyRequest<{
          Params: { eventId: string };
          Body: {
            name: string;
            label: string;
            fieldType: "phone";
            isRequired?: boolean;
            sortOrder?: number;
            page?: number;
          };
        }>,
        phoneReply as unknown as FastifyReply,
      );
      expect(phoneReply.statusCode).toBe(201);
      expect((phoneReply.body as FormFieldDefinition).sortOrder).toBe(2);

      // 5. getFields returns name -> email -> phone -> custom
      const getReply = makeReply();
      await getFields(
        {
          params: { eventId: "evt-1" },
          log: { error: () => {} },
        } as unknown as FastifyRequest<{ Params: { eventId: string } }>,
        getReply as unknown as FastifyReply,
      );
      expect(getReply.statusCode).toBe(200);
      expect(
        (getReply.body as FormFieldDefinition[]).map((f) => [
          f.name,
          f.sortOrder,
        ]),
      ).toEqual([
        ["name", 0],
        ["email", 1],
        ["phone", 2],
        ["custom_email", 3],
      ]);

      // 6. replaceFormFields keeps standard fields pinned and offsets Page 1 custom fields >= 3
      const replaceReply = makeReply();
      await replaceFormFields(
        {
          jwtVerify: async () => ({}),
          user: { id: "org-1" },
          params: { eventId: "evt-1" },
          body: [
            { ...createdCustom, sortOrder: 0, options: [""] },
            storedFields.find((f) => f.name === "phone")!,
            storedFields.find((f) => f.name === "email")!,
            storedFields.find((f) => f.name === "name")!,
          ],
        } as unknown as FastifyRequest<{
          Params: { eventId: string };
          Body: FormFieldDefinition[];
        }>,
        replaceReply as unknown as FastifyReply,
      );
      expect(replaceReply.statusCode).toBe(200);
      const replaced = replaceReply.body as FormFieldDefinition[];
      expect(replaced.map((f) => [f.name, f.sortOrder])).toEqual([
        ["name", 0],
        ["email", 1],
        ["phone", 2],
        ["custom_email", 3],
      ]);
      expect(replaced[3]!.options).toBeNull();
    } finally {
      db.select = origSelect;
      db.transaction = origTransaction;
      spyVerify.mockRestore();
    }
  });
});

describe("checkbox form fields", () => {
  const checkboxField: FormFieldDefinition = {
    id: "cb-1",
    eventId: "event-1",
    name: "terms",
    label: "I agree to the rules",
    fieldType: "checkbox",
    isRequired: true,
    options: null,
    sortOrder: 0,
    page: 1,
    createdAt: new Date().toISOString(),
  };

  test("accepts a ticked checkbox", () => {
    expect(() =>
      validateFormResponses(
        [checkboxField],
        [{ fieldId: "cb-1", responseValue: "Yes" }],
      ),
    ).not.toThrow();
  });

  test("requires a required checkbox to be ticked", () => {
    expect(() => validateFormResponses([checkboxField], [])).toThrow();
  });

  test("rejects any value other than Yes", () => {
    expect(() =>
      validateFormResponses(
        [checkboxField],
        [{ fieldId: "cb-1", responseValue: "no" }],
      ),
    ).toThrow();
  });

  test("allows an optional checkbox to be left unticked", () => {
    expect(() =>
      validateFormResponses([{ ...checkboxField, isRequired: false }], []),
    ).not.toThrow();
  });
});
describe("numeric visibility rules and date & time modes", () => {
  const base = {
    eventId: "event-1",
    isRequired: false,
    options: null,
    sortOrder: 0,
    page: 1,
    createdAt: new Date().toISOString(),
  };
  const age: FormFieldDefinition = {
    ...base,
    id: "age",
    name: "age",
    label: "Age",
    fieldType: "number",
  };
  const guardian = (operator: "gt" | "gte" | "lt" | "lte", value: string) =>
    ({
      ...base,
      id: "guardian",
      name: "guardian",
      label: "Guardian name",
      fieldType: "text",
      isRequired: true,
      conditions: {
        match: "all",
        rules: [{ fieldId: "age", operator, allowedValues: [value] }],
      },
    }) as FormFieldDefinition;

  test("a lt rule requires the dependent question only when the number is below the threshold", () => {
    const fields = [age, guardian("lt", "18")];
    expect(() =>
      validateFormResponses(fields, [{ fieldId: "age", responseValue: "12" }]),
    ).toThrow();
    expect(() =>
      validateFormResponses(fields, [{ fieldId: "age", responseValue: "30" }]),
    ).not.toThrow();
  });

  test("gte includes the threshold itself and gt does not", () => {
    const answer = [{ fieldId: "age", responseValue: "18" }];
    expect(() =>
      validateFormResponses([age, guardian("gte", "18")], answer),
    ).toThrow();
    expect(() =>
      validateFormResponses([age, guardian("gt", "18")], answer),
    ).not.toThrow();
  });

  test("datetime time-only mode accepts HH:mm and rejects a full date", () => {
    const arrival: FormFieldDefinition = {
      ...base,
      id: "arrival",
      name: "arrival",
      label: "Arrival",
      fieldType: "datetime",
      options: { dateTimeMode: "time" },
    };
    expect(() =>
      validateFormResponses(
        [arrival],
        [{ fieldId: "arrival", responseValue: "09:45" }],
      ),
    ).not.toThrow();
    expect(() =>
      validateFormResponses(
        [arrival],
        [{ fieldId: "arrival", responseValue: "2026-06-01T10:00:00.000Z" }],
      ),
    ).toThrow();
  });

  test("datetime default and date modes need a parseable date", () => {
    const when: FormFieldDefinition = {
      ...base,
      id: "when",
      name: "when",
      label: "When",
      fieldType: "datetime",
    };
    expect(() =>
      validateFormResponses(
        [when],
        [{ fieldId: "when", responseValue: "2026-06-01T10:00:00.000Z" }],
      ),
    ).not.toThrow();
    expect(() =>
      validateFormResponses(
        [when],
        [{ fieldId: "when", responseValue: "09:45" }],
      ),
    ).toThrow();
  });

  test("sanitizeFieldOptions keeps only a non-default date & time mode", () => {
    expect(sanitizeFieldOptions("datetime", { dateTimeMode: "date" })).toEqual({
      dateTimeMode: "date",
    });
    expect(
      sanitizeFieldOptions("datetime", { dateTimeMode: "both" }),
    ).toBeNull();
    expect(sanitizeFieldOptions("datetime", null)).toBeNull();
  });
});
