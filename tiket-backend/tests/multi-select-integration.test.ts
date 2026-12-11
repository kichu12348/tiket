import { describe, expect, spyOn, test } from "bun:test";
import Fastify from "fastify";
import type { FastifyReply, FastifyRequest } from "fastify";
import db from "../src/db";
import {
  formResponses,
  tickets,
  type FormFieldDefinition,
} from "../src/db/schema";
import { getAttendeeFormResponses } from "../src/controllers/attendee.controller";
import { createCheckout } from "../src/services/checkout.service";
import { getAttendeeFormResponsesSchema } from "../src/_schemas/attendee.schema";
import type { FormResponse } from "../src/utils/registration-validation";
import * as permissions from "../src/utils/permissions";
import * as inventoryService from "../src/services/inventory.service";
import * as notificationsService from "../src/services/notifications.service";
import * as redisLockService from "../src/services/redis-lock.service";
import * as realtimeService from "../src/services/realtime.service";

const skillsField: FormFieldDefinition = {
  id: "field-skills",
  eventId: "evt-1",
  name: "skills",
  label: "Skills",
  fieldType: "multi_select",
  isRequired: true,
  options: { choices: ["React", "Bun", "Node"], min: 1 },
  sortOrder: 0,
  page: 1,
  createdAt: new Date().toISOString(),
};

const companyField: FormFieldDefinition = {
  id: "field-company",
  eventId: "evt-1",
  name: "company",
  label: "Company",
  fieldType: "text",
  isRequired: false,
  options: null,
  sortOrder: 1,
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

/** Runs createCheckout against a mocked transaction and returns the stored responses. */
async function checkoutWith(
  responses: FormResponse[],
  fields: FormFieldDefinition[] = [skillsField, companyField],
) {
  const inserted: Array<{ table: unknown; values: unknown }> = [];
  const spies = [
    spyOn(redisLockService, "withRedisLock").mockImplementation(
      async (_key, _ttl, fn) => fn(),
    ),
    spyOn(inventoryService, "lockEvent").mockResolvedValue({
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
    } as unknown as Awaited<ReturnType<typeof inventoryService.lockEvent>>),
    spyOn(inventoryService, "assertNotBlacklisted").mockResolvedValue(),
    spyOn(inventoryService, "expireHolds").mockResolvedValue(),
    spyOn(inventoryService, "validateCoupon").mockResolvedValue(undefined),
    spyOn(inventoryService, "allocatedByTier").mockResolvedValue(new Map()),
    spyOn(inventoryService, "assertCapacity").mockImplementation(() => {}),
    spyOn(inventoryService, "emitEvent").mockResolvedValue(undefined),
    spyOn(notificationsService, "enqueueOrderEmail").mockResolvedValue(),
    spyOn(realtimeService, "publishEventChange").mockResolvedValue(),
  ];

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
            if (current === 1) return Promise.resolve([]);
            if (current === 2) return { limit: () => Promise.resolve([]) };
            if (current === 3) {
              return {
                limit: () =>
                  Promise.resolve([{ id: "buyer-1", email: "b@test.com" }]),
              };
            }
            if (current === 4) return { limit: () => Promise.resolve([]) };
            if (current === 5) return Promise.resolve([tierRow]);
            if (current === 6) return Promise.resolve([tierRow]);
            if (current === 7) {
              return Promise.resolve([{ id: "form-reg-1", fields }]);
            }
            return { limit: () => Promise.resolve([]) };
          },
        };
        return builder;
      },
    }),
    insert: (table: unknown) => ({
      values: (values: unknown) => {
        inserted.push({ table, values });
        return {
          returning: () =>
            Promise.resolve([
              table === tickets
                ? { id: "ticket-created-1" }
                : {
                    id: "order-created-1",
                    eventId: "evt-1",
                    userId: "buyer-1",
                    totalPaise: 0,
                  },
            ]),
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
      { eventId: "evt-1", ticketTypeId: "tier-1", formResponses: responses },
      "buyer-1",
      "idem-key-12345678",
    );
    const row = inserted.find((entry) => entry.table === formResponses);
    return (row?.values as { responses: unknown } | undefined)?.responses;
  } finally {
    db.transaction = origTransaction;
    for (const spy of spies) spy.mockRestore();
  }
}

describe("registration stores Multi Select answers as arrays", () => {
  test("an array answer is stored as an array", async () => {
    expect(
      await checkoutWith([
        { fieldId: "field-skills", responseValue: ["React", "Bun"] },
        { fieldId: "field-company", responseValue: " Acme " },
      ]),
    ).toEqual([
      { fieldId: "field-skills", responseValue: ["React", "Bun"] },
      { fieldId: "field-company", responseValue: "Acme" },
    ]);
  });

  test("a legacy JSON-string answer is stored as an array", async () => {
    expect(
      await checkoutWith([
        { fieldId: "field-skills", responseValue: '["React","Node"]' },
      ]),
    ).toEqual([{ fieldId: "field-skills", responseValue: ["React", "Node"] }]);
  });

  test("a legacy comma-separated answer is stored as an array", async () => {
    expect(
      await checkoutWith([
        { fieldId: "field-skills", responseValue: "React, Bun" },
      ]),
    ).toEqual([{ fieldId: "field-skills", responseValue: ["React", "Bun"] }]);
  });

  test("an array for a text question is rejected with a 400", async () => {
    await expect(
      checkoutWith([
        { fieldId: "field-skills", responseValue: ["React"] },
        { fieldId: "field-company", responseValue: ["Acme"] },
      ]),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: "Invalid answer for Company.",
    });
  });

  test("a Multi Select answer that breaks the min rule is still rejected", async () => {
    await expect(
      checkoutWith([{ fieldId: "field-skills", responseValue: [] }]),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: "Skills is required.",
    });
  });
});

describe("the attendee answers endpoint returns arrays for Multi Select", () => {
  async function fetchAnswers(stored: unknown) {
    const spyVerify = spyOn(
      permissions,
      "verifyEventPermission",
    ).mockResolvedValue(true);
    let call = 0;
    const origSelect = db.select;
    (db as unknown as { select: typeof db.select }).select = (() => ({
      from: () => {
        call += 1;
        const current = call;
        const builder = {
          innerJoin: () => builder,
          where: () => {
            if (current === 1) return Promise.resolve([{ id: "ticket-1" }]);
            if (current === 2) {
              return Promise.resolve([{ fields: [skillsField, companyField] }]);
            }
            return Promise.resolve([{ responses: stored }]);
          },
        };
        return builder;
      },
    })) as unknown as typeof db.select;

    const reply = {
      statusCode: 200,
      body: null as unknown,
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      send(payload: unknown) {
        this.body = payload;
        return this;
      },
    };
    try {
      await getAttendeeFormResponses(
        {
          jwtVerify: async () => ({}),
          user: { id: "org-1" },
          params: { eventId: "evt-1", ticketId: "ticket-1" },
        } as unknown as FastifyRequest<{
          Params: { eventId: string; ticketId: string };
        }>,
        reply as unknown as FastifyReply,
      );
      return reply.body as {
        responses: { fieldId: string; value: string | string[] }[];
      };
    } finally {
      db.select = origSelect;
      spyVerify.mockRestore();
    }
  }

  test("stored arrays and legacy strings both come back as arrays", async () => {
    for (const stored of [["React", "Bun"], '["React","Bun"]', "React, Bun"]) {
      const body = await fetchAnswers([
        { fieldId: "field-skills", responseValue: stored },
        { fieldId: "field-company", responseValue: "Acme" },
      ]);
      expect(body.responses.map((r) => r.value)).toEqual([
        ["React", "Bun"],
        "Acme",
      ]);
    }
  });

  test("an unanswered Multi Select question comes back as an empty array", async () => {
    const body = await fetchAnswers([]);
    expect(body.responses.map((r) => r.value)).toEqual([[], ""]);
  });
});

describe("the answers response schema serializes both shapes", () => {
  test("arrays stay arrays and strings stay strings", async () => {
    const app = Fastify({
      ajv: { customOptions: { allowUnionTypes: true } },
    });
    app.get(
      "/",
      {
        schema: {
          response: {
            200: getAttendeeFormResponsesSchema.schema.response[200],
          },
        },
      },
      async () => ({
        responses: [
          { fieldId: "a", label: "A", fieldType: "multi_select", value: ["x"] },
          { fieldId: "b", label: "B", fieldType: "text", value: "y" },
          { fieldId: "c", label: "C", fieldType: "multi_select", value: [] },
        ],
      }),
    );
    const res = await app.inject({ method: "GET", url: "/" });
    expect(res.statusCode).toBe(200);
    expect(
      res.json().responses.map((r: { value: unknown }) => r.value),
    ).toEqual([["x"], "y", []]);
    await app.close();
  });
});
