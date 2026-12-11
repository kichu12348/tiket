import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import type { FormFieldDefinition } from "../src/db/schema";
import { HttpError } from "../src/utils/errors";
import {
  evaluateVisibilityConditions,
  normalizeFormResponses,
} from "../src/utils/registration-validation";
import {
  coerceStoredValue,
  encodeForConditions,
  formatResponseValue,
  isMultiSelectField,
  normalizeResponseValue,
  parseLegacyList,
  unpackValues,
} from "../src/utils/response-values";

const NUM_RUNS = 150;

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

const multi = makeField({
  fieldType: "multi_select",
  options: { choices: ["React", "Bun"] },
});
const multiOff = makeField({
  fieldType: "multi_select",
  options: { choices: ["React", "Bun"], isMulti: false },
});

const word = fc.stringMatching(/^[A-Za-z0-9]{1,12}$/);
const words = fc.array(word, { minLength: 1, maxLength: 6 });

describe("Property 1: Multi Select answers are stored as arrays", () => {
  // Feature: multi-select-array-responses, Property 1
  test("every encoding of the same options normalizes to the same array", () => {
    fc.assert(
      fc.property(words, (items) => {
        const expected = items;
        expect(normalizeResponseValue(multi, items)).toEqual(expected);
        expect(normalizeResponseValue(multi, JSON.stringify(items))).toEqual(
          expected,
        );
        expect(normalizeResponseValue(multi, items.join(","))).toEqual(
          expected,
        );
        expect(normalizeResponseValue(multi, items.join(" , "))).toEqual(
          expected,
        );
      }),
      { numRuns: NUM_RUNS },
    );
  });

  test("normalizing twice changes nothing", () => {
    fc.assert(
      fc.property(words, (items) => {
        const once = normalizeResponseValue(multi, items);
        expect(normalizeResponseValue(multi, once)).toEqual(once);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  test("normalizeFormResponses stores an array for a Multi Select answer", () => {
    expect(
      normalizeFormResponses(
        [multi],
        [{ fieldId: "f-1", responseValue: '["React","Bun"]' }],
      ),
    ).toEqual([{ fieldId: "f-1", responseValue: ["React", "Bun"] }]);
  });
});

describe("Property 4: read path returns arrays exactly for Multi Select", () => {
  // Feature: multi-select-array-responses, Property 4
  const storedValue = fc.oneof(
    words,
    words.map((items) => JSON.stringify(items)),
    words.map((items) => items.join(", ")),
    fc.string(),
    fc.constantFrom("[", "[1,2]", '["a",', "[]", "", "null"),
  );
  const field = fc.constantFrom(
    multi,
    multiOff,
    makeField({ fieldType: "text" }),
    makeField({ fieldType: "single_select", options: ["a"] }),
    makeField({ fieldType: "checkbox" }),
    undefined,
  );

  test("returns string[] if and only if the field is an active Multi Select", () => {
    fc.assert(
      fc.property(field, storedValue, (f, raw) => {
        const result = coerceStoredValue(f, raw);
        const active = f !== undefined && isMultiSelectField(f);
        expect(Array.isArray(result)).toBe(active);
        if (!active) expect(typeof result).toBe("string");
      }),
      { numRuns: NUM_RUNS },
    );
  });

  test("never throws and is idempotent", () => {
    fc.assert(
      fc.property(field, storedValue, (f, raw) => {
        const once = coerceStoredValue(f, raw);
        expect(coerceStoredValue(f, once)).toEqual(once);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  test("a missing answer is [] for Multi Select and an empty string otherwise", () => {
    expect(coerceStoredValue(multi, undefined)).toEqual([]);
    expect(coerceStoredValue(makeField({ fieldType: "text" }), null)).toBe("");
  });
});

describe("Property 5: conditions and insights are unchanged for arrays", () => {
  // Feature: multi-select-array-responses, Property 5
  test("rules give the same result for the array and its legacy string", () => {
    fc.assert(
      fc.property(
        words,
        words,
        fc.constantFrom("equals", "in", "not_equals" as const),
        (answer, allowedValues, operator) => {
          const rule = [{ fieldId: "src", operator, allowedValues }];
          expect(
            evaluateVisibilityConditions(
              rule,
              new Map([["src", encodeForConditions(answer)]]),
            ),
          ).toBe(
            evaluateVisibilityConditions(
              rule,
              new Map([["src", JSON.stringify(answer)]]),
            ),
          );
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  test("unpackValues gives the same options for an array and its legacy string", () => {
    fc.assert(
      fc.property(words, (items) => {
        expect(unpackValues(items, "multi_select")).toEqual(items);
        expect(unpackValues(JSON.stringify(items), "multi_select")).toEqual(
          unpackValues(items, "multi_select"),
        );
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

describe("Property 6: text formatting joins options without brackets", () => {
  // Feature: multi-select-array-responses, Property 6
  test("an array joins with a comma and a space", () => {
    fc.assert(
      fc.property(fc.array(fc.string(), { maxLength: 6 }), (items) => {
        expect(formatResponseValue(items)).toBe(items.join(", "));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  test("a string is returned unchanged", () => {
    fc.assert(
      fc.property(fc.string(), (value) => {
        expect(formatResponseValue(value)).toBe(value);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  test("a missing answer is an empty string", () => {
    expect(formatResponseValue(null)).toBe("");
    expect(formatResponseValue(undefined)).toBe("");
    expect(formatResponseValue([])).toBe("");
  });
});

describe("response value helpers", () => {
  test("parseLegacyList handles JSON, commas and malformed input", () => {
    expect(parseLegacyList('["A","B"]')).toEqual(["A", "B"]);
    expect(parseLegacyList("A, B , ,C")).toEqual(["A", "B", "C"]);
    expect(parseLegacyList('["A",')).toEqual(['["A"']);
    expect(parseLegacyList("[]")).toEqual([]);
    expect(parseLegacyList("   ")).toEqual([]);
  });

  test("a Multi Select answer saved with isMulti: false stays a string", () => {
    expect(isMultiSelectField(multiOff)).toBe(false);
    expect(normalizeResponseValue(multiOff, " React ")).toBe("React");
    expect(() => normalizeResponseValue(multiOff, ["React"])).toThrow(
      HttpError,
    );
  });

  test("blank items are kept so validation can reject them", () => {
    expect(normalizeResponseValue(multi, ["React", " "])).toEqual([
      "React",
      "",
    ]);
  });

  test("a custom answer containing a comma survives as an array item", () => {
    expect(normalizeResponseValue(multi, ["Rust, the language"])).toEqual([
      "Rust, the language",
    ]);
  });

  test("an empty list answer is dropped by normalizeFormResponses", () => {
    expect(
      normalizeFormResponses([multi], [{ fieldId: "f-1", responseValue: [] }]),
    ).toEqual([]);
  });

  test("unknown and duplicate fields are rejected", () => {
    expect(() =>
      normalizeFormResponses([multi], [{ fieldId: "x", responseValue: "a" }]),
    ).toThrow("A form field does not belong to this event.");
    expect(() =>
      normalizeFormResponses(
        [multi],
        [
          { fieldId: "f-1", responseValue: ["React"] },
          { fieldId: "f-1", responseValue: ["Bun"] },
        ],
      ),
    ).toThrow("Duplicate form answers are not allowed.");
  });
});
