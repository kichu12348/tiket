import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import Fastify from "fastify";
import type { FormFieldDefinition } from "../src/db/schema";
import {
  evaluateVisibilityConditions,
  validateFormResponses,
  type FormResponse,
  type VisibilityConditionOperator,
} from "../src/utils/registration-validation";
import { checkoutBody } from "../src/_schemas/order.schema";

const NUM_RUNS = 150;
const UUID = "0190a0a0-0000-7000-8000-000000000001";

function makeField(
  overrides: Partial<FormFieldDefinition> &
    Pick<FormFieldDefinition, "fieldType">,
): FormFieldDefinition {
  return {
    id: "f-1",
    eventId: "evt-1",
    name: "skills",
    label: "Skills",
    isRequired: false,
    options: null,
    sortOrder: 0,
    page: 1,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function outcome(
  fields: FormFieldDefinition[],
  responses: FormResponse[],
): string {
  try {
    validateFormResponses(fields, responses);
    return "ok";
  } catch (error) {
    return error instanceof Error ? error.message : "unknown";
  }
}

const word = fc
  .stringMatching(/^[A-Za-z0-9]{1,12}$/)
  .filter((s) => s.length > 0);

interface MultiConfig {
  choices: string[];
  allowCustom: boolean;
  min: number | null;
  max: number | null;
  isRequired: boolean;
}

const multiConfig: fc.Arbitrary<MultiConfig> = fc.record({
  choices: fc.uniqueArray(word, { minLength: 1, maxLength: 6 }),
  allowCustom: fc.boolean(),
  min: fc.option(fc.integer({ min: 1, max: 3 }), { nil: null }),
  max: fc.option(fc.integer({ min: 1, max: 4 }), { nil: null }),
  isRequired: fc.boolean(),
});

function multiField(config: MultiConfig): FormFieldDefinition {
  return makeField({
    fieldType: "multi_select",
    isRequired: config.isRequired,
    options: {
      choices: config.choices,
      allowCustom: config.allowCustom,
      min: config.min,
      max: config.max,
    },
  });
}

/** Independent oracle for the documented Multi Select rules. */
function expectedMulti(config: MultiConfig, answer: string[]): string {
  if (answer.length === 0)
    return config.isRequired ? "Skills is required." : "ok";
  const invalid = "Invalid answer for Skills.";
  if (new Set(answer).size !== answer.length) return invalid;
  const allowed = (item: string) =>
    config.choices.includes(item) ||
    (config.allowCustom && item.trim().length > 0 && item.length <= 255);
  if (answer.some((item) => !allowed(item))) return invalid;
  if (config.min !== null && answer.length < config.min) return invalid;
  if (config.max !== null && answer.length > config.max) return invalid;
  return "ok";
}

const answerFor = (config: MultiConfig): fc.Arbitrary<string[]> =>
  fc.array(fc.oneof(fc.constantFrom(...config.choices), word), {
    maxLength: 6,
  });

describe("exploration: array answers for a Multi Select question", () => {
  const field = makeField({
    fieldType: "multi_select",
    options: { choices: ["React", "Bun", "Node"] },
  });

  test("validateFormResponses accepts and returns an array answer", () => {
    const result = validateFormResponses(
      [field],
      [{ fieldId: "f-1", responseValue: ["React", "Bun"] }],
    );
    expect(result).toEqual([
      { fieldId: "f-1", responseValue: ["React", "Bun"] },
    ]);
  });

  test("the checkout body accepts an array and leaves a string untouched", async () => {
    const app = Fastify({
      ajv: { customOptions: { allowUnionTypes: true } },
    });
    app.post(
      "/",
      { schema: { body: checkoutBody } },
      async (request) => request.body,
    );
    const body = (responseValue: unknown) => ({
      eventId: UUID,
      ticketTypeId: UUID,
      formResponses: [{ fieldId: UUID, responseValue }],
    });
    const asArray = await app.inject({
      method: "POST",
      url: "/",
      payload: body(["React", "Bun"]),
    });
    expect(asArray.statusCode).toBe(200);
    expect(asArray.json().formResponses[0].responseValue).toEqual([
      "React",
      "Bun",
    ]);
    const asOne = await app.inject({
      method: "POST",
      url: "/",
      payload: body(["React"]),
    });
    expect(asOne.json().formResponses[0].responseValue).toEqual(["React"]);
    const asString = await app.inject({
      method: "POST",
      url: "/",
      payload: body("Yes"),
    });
    expect(asString.statusCode).toBe(200);
    expect(asString.json().formResponses[0].responseValue).toBe("Yes");
    const badItem = await app.inject({
      method: "POST",
      url: "/",
      payload: body([{ name: "React" }]),
    });
    expect(badItem.statusCode).toBe(400);
    await app.close();
  });
});

describe("Property 2: validation does not depend on the input encoding", () => {
  // Feature: multi-select-array-responses, Property 2
  test("the legacy JSON-string form matches the documented rules", () => {
    fc.assert(
      fc.property(
        multiConfig.chain((config) =>
          answerFor(config).map((answer) => ({ config, answer })),
        ),
        ({ config, answer }) => {
          const responses: FormResponse[] =
            answer.length === 0
              ? []
              : [{ fieldId: "f-1", responseValue: JSON.stringify(answer) }];
          expect(outcome([multiField(config)], responses)).toBe(
            expectedMulti(config, answer),
          );
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  test("the array form gives the same result as the JSON-string form", () => {
    fc.assert(
      fc.property(
        multiConfig.chain((config) =>
          answerFor(config).map((answer) => ({ config, answer })),
        ),
        ({ config, answer }) => {
          const field = multiField(config);
          const asString: FormResponse[] =
            answer.length === 0
              ? []
              : [{ fieldId: "f-1", responseValue: JSON.stringify(answer) }];
          const asArray: FormResponse[] =
            answer.length === 0
              ? []
              : [{ fieldId: "f-1", responseValue: answer }];
          expect(outcome([field], asArray)).toBe(outcome([field], asString));
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});

describe("Property 3: non-Multi Select answers stay strings", () => {
  // Feature: multi-select-array-responses, Property 3
  test("text and single-answer questions validate string answers as before", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(word, { minLength: 1, maxLength: 5 }),
        fc.boolean(),
        word,
        fc.constantFrom("text", "long_text", "single_select", "multi_select"),
        (choices, allowCustom, answer, kind) => {
          const field =
            kind === "single_select"
              ? makeField({
                  fieldType: "single_select",
                  options: { choices, allowCustom },
                })
              : kind === "multi_select"
                ? makeField({
                    fieldType: "multi_select",
                    options: { choices, allowCustom, isMulti: false },
                  })
                : makeField({ fieldType: kind });
          const isChoice = kind === "single_select" || kind === "multi_select";
          const expected =
            isChoice && !choices.includes(answer) && !allowCustom
              ? "Invalid answer for Skills."
              : "ok";
          expect(
            outcome(
              [field],
              [{ fieldId: "f-1", responseValue: ` ${answer} ` }],
            ),
          ).toBe(expected);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  test("an array answer for a non-Multi Select question is rejected", () => {
    fc.assert(
      fc.property(
        fc.array(word, { minLength: 1, maxLength: 3 }),
        fc.constantFrom("text", "single_select", "multi_off"),
        (answer, kind) => {
          const field =
            kind === "multi_off"
              ? makeField({
                  fieldType: "multi_select",
                  options: { choices: answer, isMulti: false },
                })
              : makeField({
                  fieldType: kind as "text" | "single_select",
                  options: kind === "single_select" ? answer : null,
                });
          expect(
            outcome([field], [{ fieldId: "f-1", responseValue: answer }]),
          ).toBe("Invalid answer for Skills.");
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});

describe("Property 5: visibility rules evaluate the same for arrays", () => {
  // Feature: multi-select-array-responses, Property 5
  test("rules over a JSON-encoded answer match the documented semantics", () => {
    const ops: VisibilityConditionOperator[] = ["equals", "in", "not_equals"];
    fc.assert(
      fc.property(
        fc.array(word, { minLength: 1, maxLength: 4 }),
        fc.array(word, { minLength: 1, maxLength: 4 }),
        fc.constantFrom(...ops),
        (answer, allowedValues, operator) => {
          const hit = answer.some((a) =>
            allowedValues.some((v) => v.toLowerCase() === a.toLowerCase()),
          );
          const expected = operator === "not_equals" ? !hit : hit;
          const result = evaluateVisibilityConditions(
            [{ fieldId: "src", operator, allowedValues }],
            new Map([["src", JSON.stringify(answer)]]),
          );
          expect(result).toBe(expected);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
