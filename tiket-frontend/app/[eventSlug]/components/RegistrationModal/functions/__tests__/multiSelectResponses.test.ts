import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { buildFormResponses } from "../formUtils";
import { formField } from "../../__tests__/fixtures";

const NUM_RUNS = 150;

const skills = formField({
  id: "skills",
  label: "Skills",
  fieldType: "multi_select",
  options: { choices: ["React", "Bun", "Node"] },
});

const option = fc.stringMatching(/^[A-Za-z0-9]{1,10}$/);

describe("buildFormResponses with a Multi Select answer", () => {
  test("sends the selected options as an array", () => {
    expect(buildFormResponses([skills], { skills: ["React", "Bun"] })).toEqual([
      { fieldId: "skills", responseValue: ["React", "Bun"] },
    ]);
  });

  test("sends a single selected option as a one-item array", () => {
    expect(buildFormResponses([skills], { skills: ["React"] })).toEqual([
      { fieldId: "skills", responseValue: ["React"] },
    ]);
  });

  test("keeps other answers as plain strings", () => {
    const name = formField({ id: "name", label: "Name" });
    expect(
      buildFormResponses([name, skills], { name: " Priya ", skills: ["Bun"] }),
    ).toEqual([
      { fieldId: "name", responseValue: "Priya" },
      { fieldId: "skills", responseValue: ["Bun"] },
    ]);
  });
});

describe("Property 1: Multi Select answers are emitted as arrays", () => {
  // Feature: multi-select-array-responses, Property 1
  test("the emitted array holds the trimmed, non-blank options in order", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.tuple(
            fc.constantFrom("", " ", "  "),
            option,
            fc.constantFrom("", " ", "  "),
          ),
          { minLength: 1, maxLength: 6 },
        ),
        (parts) => {
          const padded = parts.map(([a, b, c]) => `${a}${b}${c}`);
          const responses = buildFormResponses([skills], { skills: padded });
          expect(responses).toEqual([
            { fieldId: "skills", responseValue: parts.map(([, b]) => b) },
          ]);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  test("an array of only blank options sends no answer", () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom("", " ", "   "), { maxLength: 4 }),
        (blanks) => {
          expect(buildFormResponses([skills], { skills: blanks })).toEqual([]);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});

describe("Property 7: empty and hidden answers are omitted", () => {
  // Feature: multi-select-array-responses, Property 7
  const text = formField({ id: "t", label: "Text" });
  const dependent = formField({
    id: "d",
    label: "Dependent",
    conditions: [{ fieldId: "t", allowedValues: ["show"] }],
  });

  test("only visible, non-empty answers remain, as strings or string arrays", () => {
    fc.assert(
      fc.property(
        fc.constantFrom("show", "hide", ""),
        fc.constantFrom("", "   ", "x", " y "),
        fc.array(option, { maxLength: 4 }),
        fc.boolean(),
        (t, d, items, asArray) => {
          const data: Record<string, unknown> = {
            t,
            d,
            skills: asArray ? items : "",
          };
          const responses = buildFormResponses(
            [text, dependent, skills],
            data,
          );
          const byId = new Map(responses.map((r) => [r.fieldId, r.responseValue]));

          expect(byId.has("t")).toBe(t.trim() !== "");
          expect(byId.has("d")).toBe(t === "show" && d.trim() !== "");
          expect(byId.has("skills")).toBe(asArray && items.length > 0);
          for (const value of byId.values()) {
            if (Array.isArray(value)) {
              expect(value.length).toBeGreaterThan(0);
              expect(value.every((v) => typeof v === "string")).toBe(true);
            } else {
              expect(typeof value).toBe("string");
              expect(value.length).toBeGreaterThan(0);
            }
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
