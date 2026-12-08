import { describe, expect, test } from "bun:test";
import type { FormField } from "@/types/form";
import {
  buildFormResponses,
  buildZodSchema,
  getFieldAction,
  groupFieldsByPage,
  normalizeAndSortFormFields,
} from "../formUtils";
import { getQuoteBreakdown } from "../quoteBreakdown";
import { buildQuote, formField, workshopTier } from "../../__tests__/fixtures";

describe("normalizeAndSortFormFields", () => {
  test("orders name, locked email and phone before custom or duplicate unlocked fields", () => {
    const unsorted: FormField[] = [
      formField({ id: "f-name", name: "name", isLocked: true, sortOrder: 0 }),
      formField({
        id: "f-dup-email",
        name: "email",
        fieldType: "email",
        isLocked: false,
        sortOrder: 0,
        createdAt: "2026-11-28T20:05:22.051Z",
      }),
      formField({
        id: "f-locked-email",
        name: "email",
        fieldType: "email",
        isLocked: true,
        sortOrder: 1,
      }),
      formField({
        id: "f-phone",
        name: "phone",
        fieldType: "phone",
        isLocked: false,
        sortOrder: 2,
      }),
    ];
    expect(normalizeAndSortFormFields(unsorted).map((f) => f.id)).toEqual([
      "f-name",
      "f-locked-email",
      "f-phone",
      "f-dup-email",
    ]);
  });

  test("shifts 0-indexed pages to start at 1", () => {
    const { pages, maxPage } = groupFieldsByPage([
      formField({ id: "a", page: 0 }),
      formField({ id: "b", page: 1 }),
    ]);
    expect(maxPage).toBe(2);
    expect(pages[1]?.map((f) => f.id)).toEqual(["a"]);
    expect(pages[2]?.map((f) => f.id)).toEqual(["b"]);
  });
});

describe("conditional visibility", () => {
  const conditional = formField({
    id: "q",
    conditions: {
      match: "all",
      thenAction: "require",
      elseAction: "hide",
      rules: [
        {
          sourceType: "ticketType",
          sourceId: "ticketTypeId",
          operator: "equals",
          value: workshopTier.id,
        },
      ],
    },
  });

  test("requires the field for the matching ticket and hides it otherwise", () => {
    expect(getFieldAction(conditional, new Map(), workshopTier.id)).toBe(
      "require",
    );
    expect(getFieldAction(conditional, new Map(), "other-ticket")).toBe("hide");
  });

  test("hides an answer-conditioned field until its source is answered", () => {
    const dependent = formField({
      id: "dep",
      conditions: [{ fieldId: "src", allowedValues: ["Yes"] }],
    });
    expect(getFieldAction(dependent, new Map(), undefined)).toBe("hide");
    expect(
      getFieldAction(dependent, new Map([["src", "yes"]]), undefined),
    ).toBe("show");
  });

  test("buildFormResponses drops hidden and empty answers", () => {
    const responses = buildFormResponses(
      [formField({ id: "plain" }), conditional],
      { plain: " hello ", q: "ignored" },
      "other-ticket",
    );
    expect(responses).toEqual([{ fieldId: "plain", responseValue: "hello" }]);
  });
});

describe("getQuoteBreakdown", () => {
  test("reads every amount from the server quote line", () => {
    const quote = buildQuote(workshopTier, {
      code: "SAVE",
      discountPaise: 5000,
      platformFeePaise: 850,
    });
    expect(getQuoteBreakdown(quote)).toEqual({
      currency: "INR",
      subtotalPaise: 20000,
      discountPaise: 5000,
      taxPaise: 0,
      platformFeePaise: 850,
      feeTaxPaise: 0,
      gatewayFeePaise: 0,
      totalPaise: 15850,
    });
  });

  test("carries the gateway fee when the buyer pays it and hides it when the host absorbs it", () => {
    const quote = buildQuote(workshopTier, { platformFeePaise: 850 });
    quote.lines[0]!.gatewayFeePaise = 289;
    expect(getQuoteBreakdown(quote).gatewayFeePaise).toBe(289);
    quote.lines[0]!.passFeeToCustomer = false;
    expect(getQuoteBreakdown(quote).gatewayFeePaise).toBe(0);
  });
  test("hides platform fee amounts the organizer absorbs", () => {
    const quote = buildQuote(workshopTier, { platformFeePaise: 850 });
    quote.lines[0]!.passFeeToCustomer = false;
    expect(getQuoteBreakdown(quote).platformFeePaise).toBe(0);
  });
});

describe("checkbox questions", () => {
  const terms = formField({
    id: "terms",
    label: "I agree",
    fieldType: "checkbox",
    isRequired: true,
  });

  test("a required checkbox must be ticked", () => {
    const schema = buildZodSchema([terms]);
    expect(schema.safeParse({ terms: "" }).success).toBe(false);
    expect(schema.safeParse({ terms: "Yes" }).success).toBe(true);
  });

  test("an optional checkbox may stay unticked but rejects other values", () => {
    const optional = { ...terms, isRequired: false };
    const schema = buildZodSchema([optional]);
    expect(schema.safeParse({ terms: "" }).success).toBe(true);
    expect(schema.safeParse({ terms: "maybe" }).success).toBe(false);
  });

  test("only a ticked checkbox is sent with the registration", () => {
    expect(buildFormResponses([terms], { terms: "Yes" })).toEqual([
      { fieldId: "terms", responseValue: "Yes" },
    ]);
    expect(buildFormResponses([terms], { terms: "" })).toEqual([]);
  });
});
describe("date & time questions", () => {
  const when = formField({ id: "when", fieldType: "datetime", isRequired: true });
  const timeOnly = { ...when, options: { dateTimeMode: "time" as const } };

  test("date and date-and-time modes accept a date value and reject junk", () => {
    const schema = buildZodSchema([when]);
    expect(schema.safeParse({ when: "2026-06-01T10:30:00.000Z" }).success).toBe(true);
    expect(schema.safeParse({ when: "not a date" }).success).toBe(false);
  });

  test("time-only mode accepts HH:mm and rejects a full date", () => {
    const schema = buildZodSchema([timeOnly]);
    expect(schema.safeParse({ when: "09:45" }).success).toBe(true);
    expect(schema.safeParse({ when: "2026-06-01T10:30:00.000Z" }).success).toBe(false);
  });
});

describe("select answers in buildZodSchema", () => {
  const pick = (options: FormField["options"], fieldType: FormField["fieldType"]) =>
    formField({ id: "pick", name: "pick", fieldType, options });

  test("a Select takes one value from the choices", () => {
    const schema = buildZodSchema([pick({ choices: ["A", "B"] }, "single_select")]);
    expect(schema.safeParse({ pick: "A" }).success).toBe(true);
    expect(schema.safeParse({ pick: "C" }).success).toBe(false);
  });

  test("a Multi Select takes an array and rejects unlisted values unless custom answers are on", () => {
    const strict = buildZodSchema([pick({ choices: ["A", "B"] }, "multi_select")]);
    expect(strict.safeParse({ pick: ["A", "B"] }).success).toBe(true);
    expect(strict.safeParse({ pick: ["A", "Z"] }).success).toBe(false);
    const open = buildZodSchema([
      pick({ choices: ["A", "B"], allowCustom: true }, "multi_select"),
    ]);
    expect(open.safeParse({ pick: ["A", "Z"] }).success).toBe(true);
    expect(open.safeParse({ pick: ["A", " "] }).success).toBe(false);
  });

  test("custom answers also work on a Select", () => {
    const open = buildZodSchema([
      pick({ choices: ["A"], allowCustom: true }, "single_select"),
    ]);
    expect(open.safeParse({ pick: "Something else" }).success).toBe(true);
  });

  test("a legacy multi_select saved with isMulti: false validates a single string", () => {
    const legacy = buildZodSchema([
      pick({ choices: ["Gold", "Silver"], isMulti: false }, "multi_select"),
    ]);
    expect(legacy.safeParse({ pick: "Gold" }).success).toBe(true);
    expect(legacy.safeParse({ pick: "Bronze" }).success).toBe(false);
  });

  test("nothing is preselected: an empty optional select is valid and not sent, a required one is rejected", () => {
    const optional = pick({ choices: ["A", "B"] }, "single_select");
    const required = formField({
      id: "pick",
      name: "pick",
      fieldType: "single_select",
      options: { choices: ["A", "B"] },
      isRequired: true,
    });
    expect(buildZodSchema([optional]).safeParse({ pick: "" }).success).toBe(true);
    expect(buildFormResponses([optional], { pick: "" })).toEqual([]);
    expect(buildZodSchema([required]).safeParse({ pick: "" }).success).toBe(false);
    const multi = pick({ choices: ["A", "B"] }, "multi_select");
    expect(buildZodSchema([multi]).safeParse({ pick: [] }).success).toBe(true);
    expect(buildFormResponses([multi], { pick: [] })).toEqual([]);
  });});
