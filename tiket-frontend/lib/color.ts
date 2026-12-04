import { getColor, getPalette } from "colorthief";
import chroma from "chroma-js";
import type { EventThemePalette, EventThemeSwatch } from "@/types/event";

const FALLBACK_COLOR = "#52525b";

const STOPS = [5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100] as const;
type Stop = (typeof STOPS)[number];

// OKLCH lightness per stop. Strictly decreasing; anchors at 100/90/80/50/5.
const LIGHTNESS: Record<Stop, number> = {
  5: 0.97,
  10: 0.92,
  20: 0.84,
  30: 0.74,
  40: 0.6,
  50: 0.46,
  60: 0.37,
  70: 0.28,
  80: 0.19,
  90: 0.14,
  100: 0.11,
};

// Chroma multiplier relative to the --brand-50 chroma. Tapers at 5/10/80/90/100.
const CHROMA_MULTIPLIER: Record<Stop, number> = {
  5: 0.1,
  10: 0.22,
  20: 0.55,
  30: 0.85,
  40: 1,
  50: 1,
  60: 1,
  70: 0.9,
  80: 0.6,
  90: 0.45,
  100: 0.35,
};

const ACHROMATIC_CHROMA = 0.004;
const MAX_CHROMA = 0.4;

/** Largest chroma at lightness `l` and hue `h` that stays inside the sRGB gamut. */
function maxInGamutChroma(l: number, h: number): number {
  let low = 0;
  let high = MAX_CHROMA;
  for (let i = 0; i < 20; i++) {
    const mid = (low + high) / 2;
    if (chroma.oklch(l, mid, h).clipped()) {
      high = mid;
    } else {
      low = mid;
    }
  }
  return low;
}

function stopHex(l: number, c: number, h: number): string {
  return chroma.oklch(l, Math.min(c, maxInGamutChroma(l, h)), h).hex();
}

function parseSeed(seedHex?: string | null): chroma.Color {
  if (typeof seedHex === "string" && chroma.valid(seedHex)) {
    return chroma(seedHex);
  }
  return chroma(FALLBACK_COLOR);
}

/**
 * Pure: derives the --brand-* CSS variable ramp (dark, minimal preset) from a seed hex.
 * Null, undefined or invalid input falls back to #52525b.
 */
export function generateBrandTheme(
  seedHex?: string | null,
): Record<string, string> {
  const [, seedChroma, seedHue] = parseSeed(seedHex).oklch();
  const isAchromatic =
    !(seedChroma >= ACHROMATIC_CHROMA) || Number.isNaN(seedHue);
  const hue = isAchromatic ? 0 : seedHue;
  const baseChroma = isAchromatic
    ? 0
    : Math.min(seedChroma, maxInGamutChroma(LIGHTNESS[50], hue));

  const hexByStop = {} as Record<Stop, string>;
  for (const n of STOPS) {
    hexByStop[n] = stopHex(
      LIGHTNESS[n],
      baseChroma * CHROMA_MULTIPLIER[n],
      hue,
    );
  }

  const vars: Record<string, string> = {};
  for (const n of STOPS) {
    const hex = hexByStop[n];
    vars[`--brand-${n}`] = hex;
    vars[`--brand-${n}-transparent`] = `${hex}00`;
    vars[`--brand-${n}-translucent`] = `${hex}40`;
    vars[`--brand-${n}-thick-translucent`] = `${hex}cc`;
  }

  vars["--pale-brand"] = `${hexByStop[50]}21`;
  vars["--brand-color-high-contrast"] = hexByStop[10];
  vars["--brand-color-high-contrast-active"] = hexByStop[5];
  vars["--brand-pale-bg-color-high-contrast"] = `${hexByStop[10]}21`;
  vars["--brand-color"] = hexByStop[30];
  vars["--brand-content-color"] = hexByStop[40];
  vars["--brand-bg-color"] = hexByStop[50];
  vars["--brand-active-color"] = hexByStop[40];
  vars["--brand-active-bg-color"] = hexByStop[60];
  vars["--brand-pale-bg-color"] = `${hexByStop[40]}21`;
  vars["--brand-faint-bg-color"] = `${hexByStop[40]}14`;

  return vars;
}

// Palette extraction thresholds (OKLCH).
const VIBRANT_MIN_CHROMA = 0.04;
const VIBRANT_MIN_LIGHTNESS = 0.15;
const VIBRANT_MAX_LIGHTNESS = 0.85;
const HUE_DEDUPE_WINDOW = 20;
const NEUTRAL_SEED_CHROMA = 0.01;
const PALETTE_COLOR_COUNT = 8;

interface ClassifiedSwatch {
  swatch: EventThemeSwatch;
  chroma: number;
  hue: number;
}

function hueDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

function loadImage(imagePath: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = document.createElement("img");
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Failed to load image"));
    image.src = imagePath;
  });
}

function circularMeanHue(hues: number[]): number {
  if (hues.length === 0) return 0;
  const sin = hues.reduce((sum, h) => sum + Math.sin((h * Math.PI) / 180), 0);
  const cos = hues.reduce((sum, h) => sum + Math.cos((h * Math.PI) / 180), 0);
  if (Math.abs(sin) < 1e-9 && Math.abs(cos) < 1e-9) return hues[0] ?? 0;
  return ((((Math.atan2(sin, cos) * 180) / Math.PI) % 360) + 360) % 360;
}

function seedFromVibrant(top: ClassifiedSwatch): string {
  const l = LIGHTNESS[50];
  return chroma
    .oklch(l, Math.min(top.chroma, maxInGamutChroma(l, top.hue)), top.hue)
    .hex();
}

function seedFromNeutral(neutral: ClassifiedSwatch[]): string {
  const hues = neutral.map((n) => n.hue).filter((h) => !Number.isNaN(h));
  return chroma
    .oklch(LIGHTNESS[50], NEUTRAL_SEED_CHROMA, circularMeanHue(hues))
    .hex();
}

/**
 * Extracts up to 8 swatches from an image, classifies them into vibrant and
 * neutral groups (OKLCH), and derives a seed color for `generateBrandTheme`.
 * Rejects when the image fails to load or yields no color.
 */
export async function extractImagePalette(
  imagePath: string,
): Promise<{ seedColor: string; palette: EventThemePalette }> {
  const image = await loadImage(imagePath);

  let swatches =
    (await getPalette(image, { colorCount: PALETTE_COLOR_COUNT })) ?? [];
  if (swatches.length === 0) {
    const dominant = await getColor(image);
    if (!dominant) {
      throw new Error("Could not extract a color from image");
    }
    swatches = [dominant];
  }

  const vibrantCandidates: ClassifiedSwatch[] = [];
  const neutral: ClassifiedSwatch[] = [];
  for (const swatch of swatches) {
    const hex = swatch.hex();
    const [l, c, h] = chroma(hex).oklch();
    const entry: ClassifiedSwatch = {
      swatch: {
        color: hex,
        ...(typeof swatch.proportion === "number"
          ? { percentage: Math.round(swatch.proportion * 1000) / 10 }
          : {}),
      },
      chroma: c,
      hue: h,
    };
    const isVibrant =
      c >= VIBRANT_MIN_CHROMA &&
      !Number.isNaN(h) &&
      l >= VIBRANT_MIN_LIGHTNESS &&
      l <= VIBRANT_MAX_LIGHTNESS;
    (isVibrant ? vibrantCandidates : neutral).push(entry);
  }

  const vibrant: ClassifiedSwatch[] = [];
  for (const candidate of [...vibrantCandidates].sort(
    (a, b) => b.chroma - a.chroma,
  )) {
    if (
      vibrant.every(
        (v) => hueDistance(v.hue, candidate.hue) > HUE_DEDUPE_WINDOW,
      )
    ) {
      vibrant.push(candidate);
    }
  }

  const top = vibrant[0];
  const seedColor = top ? seedFromVibrant(top) : seedFromNeutral(neutral);

  return {
    seedColor,
    palette: {
      colors: [...new Set(swatches.map((s) => s.hex()))],
      vibrant: vibrant.map((v) => v.swatch),
      neutral: neutral.map((n) => n.swatch),
    },
  };
}
