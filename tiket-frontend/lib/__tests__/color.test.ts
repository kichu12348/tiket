import { describe, expect, test } from "bun:test";
import chroma from "chroma-js";
import { generateBrandTheme } from "@/lib/color";

const STOPS = [5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100] as const;
const VARIANTS: ReadonlyArray<readonly [string, string]> = [
  ["", ""],
  ["-transparent", "00"],
  ["-translucent", "40"],
  ["-thick-translucent", "cc"],
];
const HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;
const FALLBACK = "#52525b";

const SEEDS: ReadonlyArray<readonly [string, string]> = [
  ["fallback", FALLBACK],
  ["red", "#ef4444"],
  ["orange", "#f59e0b"],
  ["green", "#22c55e"],
  ["blue", "#3b82f6"],
  ["purple", "#8b5cf6"],
  ["pink", "#ec4899"],
  ["white", "#ffffff"],
  ["black", "#000000"],
  ["gray", "#808080"],
];

const lightness = (hex: string): number => chroma(hex).oklch()[0];

describe("generateBrandTheme", () => {
  describe.each(SEEDS)("seed %s", (_name, seed) => {
    const vars = generateBrandTheme(seed);

    test("emits 44 stop variables plus 11 semantic variables, all valid hex", () => {
      expect(Object.keys(vars)).toHaveLength(55);
      for (const n of STOPS) {
        for (const [variant, suffix] of VARIANTS) {
          const value = vars[`--brand-${n}${variant}`];
          expect(value).toMatch(HEX);
          expect(value).toBe(`${vars[`--brand-${n}`]}${suffix}`);
        }
      }
      for (const value of Object.values(vars)) {
        expect(value).toMatch(HEX);
      }
    });

    test("semantic variables map to the required stops", () => {
      expect(vars["--pale-brand"]).toBe(`${vars["--brand-50"]}21`);
      expect(vars["--brand-color-high-contrast"]).toBe(vars["--brand-10"]);
      expect(vars["--brand-color-high-contrast-active"]).toBe(
        vars["--brand-5"],
      );
      expect(vars["--brand-pale-bg-color-high-contrast"]).toBe(
        `${vars["--brand-10"]}21`,
      );
      expect(vars["--brand-color"]).toBe(vars["--brand-30"]);
      expect(vars["--brand-content-color"]).toBe(vars["--brand-40"]);
      expect(vars["--brand-bg-color"]).toBe(vars["--brand-50"]);
      expect(vars["--brand-active-color"]).toBe(vars["--brand-40"]);
      expect(vars["--brand-active-bg-color"]).toBe(vars["--brand-60"]);
      expect(vars["--brand-pale-bg-color"]).toBe(`${vars["--brand-40"]}21`);
      expect(vars["--brand-faint-bg-color"]).toBe(`${vars["--brand-40"]}14`);
    });

    test("OKLCH lightness strictly decreases from --brand-5 to --brand-100", () => {
      const values = STOPS.map((n) => lightness(vars[`--brand-${n}`]));
      for (let i = 1; i < values.length; i++) {
        expect(values[i]).toBeLessThan(values[i - 1]);
      }
    });

    test("lightness anchors are within tolerance", () => {
      const anchors: ReadonlyArray<readonly [number, number]> = [
        [100, 0.11],
        [90, 0.14],
        [80, 0.19],
        [50, 0.46],
        [5, 0.97],
      ];
      for (const [stop, expected] of anchors) {
        expect(
          Math.abs(lightness(vars[`--brand-${stop}`]) - expected),
        ).toBeLessThanOrEqual(0.03);
      }
    });
  });

  test("achromatic seeds produce a near-neutral ramp", () => {
    for (const seed of ["#ffffff", "#000000", "#808080"]) {
      const vars = generateBrandTheme(seed);
      for (const n of STOPS) {
        expect(chroma(vars[`--brand-${n}`]).oklch()[1]).toBeLessThan(0.02);
      }
    }
  });

  test("null, undefined and invalid input return exactly the fallback ramp", () => {
    const expected = generateBrandTheme(FALLBACK);
    const invalid: ReadonlyArray<string | null | undefined> = [
      null,
      undefined,
      "zzz",
      "",
      "trnsp",
    ];
    for (const input of invalid) {
      expect(generateBrandTheme(input)).toEqual(expected);
    }
    expect(generateBrandTheme()).toEqual(expected);
  });
});
