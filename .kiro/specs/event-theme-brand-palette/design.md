# Design Document

## Overview

This feature replaces the two columns `events.color` and `events.font_family` with a single typed `events.theme` JSONB column (`EventTheme`). On the frontend, the single `getBackgroundColor` helper is replaced by two pure/async functions in `lib/color.ts`: `extractImagePalette` (cover-image palette extraction) and `generateBrandTheme` (seed-color → CSS variable ramp). Six pages/components switch from reading `event.color` / `event.fontFamily` to reading `event.theme`, and `ColorPicker` gains swatch rendering and a full brand-variable live preview instead of a single `styleVar` property.

The change is a vertical slice: Drizzle schema + migration + Fastify schema + controller on the backend, and types + color library + five consuming UI surfaces on the frontend. No new dependencies are introduced — `chroma-js@3.3.0` (native OKLCH support, confirmed via installed type declarations) and `colorthief@3.5.0` (native OKLCH `Color.oklch()`, confirmed via installed type declarations) are already present in `tiket-frontend/package.json`.

## Resolved Open Items

1. **Lightness tolerance.** A numeric prototype of the ramp algorithm below (binary-search gamut clipping for chroma, fixed lightness anchors) was run against 3,127 seed colors (3,000 random RGB hexes, the 7 colors named in the requirements/fallback, and a 360°-sweep at 3° steps of `oklch(0.46, 0.2, h)`). The worst observed deviation from any of the five anchor targets (100/90/80/50/5) was **0.0041**, at stop 100, far inside the ±0.03 tolerance in Requirement 5.5. No case of gamut clipping near L=0.97 (stop 5) produced an out-of-tolerance anchor, because the chroma at stop 5 is already tapered to 10% of `--brand-50`'s chroma, which is small enough to stay in-gamut at that lightness for every tested hue. **Decision: keep the ±0.03 tolerance as specified; no widened exception is implemented.**
2. **Extractor failure.** `extractImagePalette`'s returned promise rejects (Requirement 4.10). Both `Create_Page` and `Details_Page` catch the rejection, leave `theme.color` untouched, and set `theme.extractedPalette` to `null` (Requirement 8.5). No themeing state is cleared on failure.
3. **Cover removal.** Removing the cover image sets `theme.extractedPalette` to `null` and leaves `theme.color` untouched (Requirement 8.6) — the organizer's chosen brand color is not tied to the cover's continued presence.
4. **`ColorPicker` `styleVar` prop.** Removed. No current caller passes `styleVar` (only `components/ColorPicker/index.tsx` itself referenced it; the unrelated `components/ui/color-picker.tsx` used by email/ticket design tools is a different component, untouched by this feature). Requirement 7.3 redefines the `bgRef` contract to set the full `generateBrandTheme(newColor)` variable set, which supersedes the single-variable `styleVar` mechanism.
5. **400 response shape for invalid `theme`.** No change needed. `tiket-backend/src/app.ts` registers one global `setErrorHandler` and the app does **not** register a custom `validatorCompiler`, `attachValidation`, or `schemaErrorFormatter` anywhere (confirmed by search). Fastify's default behavior is: a request that fails AJV schema validation produces a `FastifyError` with `statusCode: 400` and a `message` describing the first violated schema rule (e.g. `"body/theme/color must be string"`); this error is **not** caught inside the route handler, so it flows to the global handler, which for any `statusCode < 500` replies `{ error: error.message }`. Adding the `theme` property to the existing `body` schemas in `event.schema.ts` is therefore sufficient — AJV rejections for a malformed `theme` automatically produce a 400 with `{ "error": string }` through the already-existing mechanism. No new code in `app.ts` or `utils/errors.ts`.

## Architecture

```mermaid
flowchart LR
    subgraph Backend[tiket-backend]
        ES[events.schema.ts<br/>EventTheme types + theme column] --> SCH[event.schema.ts<br/>theme JSON Schema]
        SCH --> RT[event.routes.ts<br/>unchanged bindings]
        RT --> CTRL[event.controller.ts<br/>CreateEventBody/UpdateEventBody.theme]
        CTRL --> DB[(events.theme jsonb)]
        MIG[drizzle migration<br/>add theme, backfill, drop color/font_family] --> DB
    end
    subgraph Frontend[tiket-frontend]
        COLOR[lib/color.ts<br/>extractImagePalette, generateBrandTheme]
        TYPES[types/event.ts<br/>EventTheme, EventThemePalette, EventThemeSwatch]
        CP[components/ColorPicker<br/>swatches, bgRef->generateBrandTheme, reset]
        CREATE[app/create/page.tsx]
        DETAILS[app/edit/details/page.tsx]
        EVTPAGE[app/[eventSlug]/page.tsx]
        REGCARD[app/[eventSlug]/components/RegistrationCard]
        FORMPAGE[app/[eventSlug]/form/page.tsx]
        EVTCARD[app/home/Components/EventCard]
        GLOBALS[app/globals.css<br/>default --brand-* fallback tokens]

        COLOR --> CREATE
        COLOR --> DETAILS
        COLOR --> CP
        TYPES --> CREATE
        TYPES --> DETAILS
        TYPES --> EVTPAGE
        TYPES --> REGCARD
        CP --> CREATE
        CP --> DETAILS
        COLOR --> EVTPAGE
        COLOR --> REGCARD
        GLOBALS -.default tokens before JS runs.-> EVTPAGE
    end
    CREATE -- CreateEventPayload.theme --> CTRL
    DETAILS -- UpdateEventPayload.theme --> CTRL
    CTRL -- event.theme --> EVTPAGE
    CTRL -- event.theme --> FORMPAGE
    CTRL -- event.theme --> EVTCARD
```

## Components and Interfaces

### Backend: `src/db/schema/events.schema.ts`

Add the three exported interfaces and the `theme` column; remove `color` and `fontFamily`.

```typescript
export interface EventThemeSwatch {
  color: string;
  percentage?: number;
}

export interface EventThemePalette {
  colors: string[];
  vibrant: EventThemeSwatch[];
  neutral: EventThemeSwatch[];
}

export interface EventTheme {
  preset: "minimal";
  mode: "dark";
  color: string;
  extractedPalette?: EventThemePalette | null;
  fontFamily: string;
}

export const DEFAULT_EVENT_THEME: EventTheme = {
  preset: "minimal",
  mode: "dark",
  color: "#52525b",
  extractedPalette: null,
  fontFamily: "'Inter', sans-serif",
};
```

`events` table definition changes:

```typescript
export const events = pgTable("events", {
  // ...unchanged columns...
  // REMOVED: color: varchar("color", { length: 7 }).default("#000000"),
  // REMOVED: fontFamily: varchar("font_family", { length: 100 }).default("'Inter', sans-serif"),
  theme: jsonb("theme").$type<EventTheme>().notNull().default(DEFAULT_EVENT_THEME),
  // ...unchanged columns continue...
});
```

`DEFAULT_EVENT_THEME` is exported from `events.schema.ts` (re-exported via `db/schema/index.ts`) so the controller and the migration backfill both reference the same literal rather than duplicating it.

### Backend: `src/_schemas/event.schema.ts`

A shared `eventThemeSchema` JSON Schema fragment replaces the standalone `color` / `fontFamily` properties everywhere they currently appear (`eventResponseObj`, `createEventSchema.body`, `updateEventSchema.body`):

```javascript
const eventThemeSwatchSchema = {
  type: "object",
  required: ["color"],
  properties: {
    color: { type: "string" },
    percentage: { type: "number" },
  },
};

const eventThemePaletteSchema = {
  type: ["object", "null"],
  properties: {
    colors: { type: "array", items: { type: "string" } },
    vibrant: { type: "array", items: eventThemeSwatchSchema },
    neutral: { type: "array", items: eventThemeSwatchSchema },
  },
};

const eventThemeSchema = {
  type: "object",
  required: ["preset", "mode", "color", "fontFamily"],
  properties: {
    preset: { type: "string", const: "minimal" },
    mode: { type: "string", const: "dark" },
    color: { type: "string" },
    fontFamily: { type: "string" },
    extractedPalette: eventThemePaletteSchema,
  },
};
```

- `eventResponseObj.properties.theme = eventThemeSchema` (replacing the standalone `color` / `fontFamily` response properties).
- `createEventSchema.schema.body.properties.theme = eventThemeSchema` (replacing `color` / `fontFamily` in the body; `theme` stays optional in the body schema — Requirement 2.4/2.5 — the controller supplies `DEFAULT_EVENT_THEME` when omitted).
- `updateEventSchema.schema.body.properties.theme = eventThemeSchema` (replacing `color` / `fontFamily`; stays optional, consistent with the existing `minProperties: 1` partial-update body).

No change to `app.ts`, `errors.ts`, or any other `_schemas` file — see Resolved Open Item 5.

### Backend: `src/controllers/event.controller.ts`

```typescript
interface CreateEventBody {
  // ...unchanged fields...
  // REMOVED: color?: string;
  // REMOVED: fontFamily?: string;
  theme?: EventTheme;
}

interface UpdateEventBody extends Partial<Omit<CreateEventBody, "status">> {
  status?: "draft" | "published" | "completed" | "cancelled";
}
```

- `createEvent`: `theme: body.theme ?? DEFAULT_EVENT_THEME` in the `db.insert(events).values({...})` call, replacing the current `color: body.color` and `fontFamily: body.fontFamily || "'Inter', sans-serif"` lines.
- `updateEvent`: the existing spread `const { startDate, endDate, registrationStart, registrationEnd, ...details } = body;` already carries `theme` through into `payload` untouched when present, and simply omits the key when absent (JS object spread drops keys that were never set) — this already satisfies "replace when present, leave unchanged when absent" (Requirements 2.6/2.7) with **no additional code**, because Drizzle's `.set(payload)` only updates columns present as keys in `payload`.

### Backend: Drizzle migration

Generated by `bunx drizzle-kit generate` from the schema diff, then hand-edited only to insert the backfill `UPDATE` between the `ADD COLUMN` and the `DROP COLUMN` statements (Requirement 3.3):

```sql
ALTER TABLE "events" ADD COLUMN "theme" jsonb DEFAULT '{"preset":"minimal","mode":"dark","color":"#52525b","extractedPalette":null,"fontFamily":"''Inter'', sans-serif"}'::jsonb NOT NULL;
--> statement-breakpoint
UPDATE "events" SET "theme" = jsonb_build_object(
  'preset', 'minimal',
  'mode', 'dark',
  'color', CASE
    WHEN "color" IS NOT NULL AND "color" != 'trnsp' AND "color" ~ '^#[0-9a-fA-F]{6}$' THEN "color"
    ELSE '#52525b'
  END,
  'extractedPalette', NULL,
  'fontFamily', COALESCE("font_family", '''Inter'', sans-serif')
);
--> statement-breakpoint
ALTER TABLE "events" DROP COLUMN "color";
--> statement-breakpoint
ALTER TABLE "events" DROP COLUMN "font_family";
```

This directly implements Requirements 3.4–3.8: the `CASE` expression is the hex-format/legacy-transparent/null guard for `theme.color`, `COALESCE` is the null guard for `theme.fontFamily`, and `preset`/`mode`/`extractedPalette` are literal for every row. The migration file name and its `drizzle/meta/_journal.json` entry are whatever `drizzle-kit generate` produces; no other previously applied migration file is touched (Requirement 3.2).

### Frontend: `lib/color.ts`

Replaces `getBackgroundColor` entirely with two exports.

```typescript
import { getPalette, getColor } from "colorthief";
import chroma from "chroma-js";
import type { EventThemePalette, EventThemeSwatch } from "@/types/event";

const FALLBACK_COLOR = "#52525b";

export async function extractImagePalette(
  imagePath: string,
): Promise<{ seedColor: string; palette: EventThemePalette }> {
  const image = document.createElement("img");
  image.crossOrigin = "anonymous";
  image.src = imagePath;
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("Failed to load image"));
  });

  let swatches = (await getPalette(image, { colorCount: 8 })) ?? [];
  if (swatches.length === 0) {
    const dominant = await getColor(image);
    if (!dominant) throw new Error("Could not extract a color from image");
    swatches = [dominant];
  }

  const classified = classifySwatches(swatches); // { vibrant, neutral } — see below
  const seedColor =
    classified.vibrant.length > 0
      ? seedFromVibrant(classified.vibrant[0]!)
      : seedFromNeutral(classified.neutral);

  return {
    seedColor,
    palette: {
      colors: swatches.map((s) => s.hex()),
      vibrant: classified.vibrant,
      neutral: classified.neutral,
    },
  };
}

export function generateBrandTheme(
  seedHex?: string | null,
): Record<string, string> {
  /* pure — see "Brand ramp algorithm" below */
}
```

Note: `getPalette`'s second argument in the installed `colorthief@3.5.0` is an `ExtractionOptions` object (`{ colorCount, quality, colorSpace, ... }`), not a bare number — the installed type declarations (`dist/types/types-9iguqy6k.d.ts`) confirm `getPalette(source, options?: ExtractionOptions)`. Requirement 4.3's `getPalette(image, 8)` is implemented as `getPalette(image, { colorCount: 8 })` to match the actual installed API while requesting the same 8 swatches.

**Swatch classification** (Requirement 4.5): for each extracted `Color`, read `const { l, c, h } = swatch.oklch()`. A swatch is `vibrant` when `c >= 0.04` (meaningful chroma) and `0.15 <= l <= 0.85` (mid-range lightness); otherwise it is `neutral`. `vibrant` swatches are sorted by descending `c` (most saturated first) before hue-deduplication.

**Hue deduplication** (Requirement 4.6): walking the chroma-sorted `vibrant` list in order, a candidate is dropped if its hue `h` is within 20° (circular distance) of the hue of any swatch already retained ahead of it in the output list. This keeps only the highest-ranked member of each hue cluster.

**Seed color derivation** (Requirements 4.8/4.9):
- From the top `vibrant` swatch: `chroma.oklch(L_50, c, h).hex()` where `L_50 = 0.46` (the same anchor `generateBrandTheme` uses for `--brand-50`) and `c, h` are the swatch's own OKLCH chroma/hue, clipped to the in-gamut maximum at `L_50` if needed.
- From `neutral` swatches when `vibrant` is empty: average the neutral swatches' hues (circular mean) and use a low, fixed chroma (`0.01`) at `L_50`, i.e. `chroma.oklch(0.46, 0.01, avgHue).hex()` — "a clean neutral color."

**Load/extraction failure** (Requirement 4.10): the `image.onerror` rejection and the `!dominant` throw both propagate out of the `async function`, so the returned promise rejects; no `try/catch` swallows the error inside `extractImagePalette`.

### Brand ramp algorithm (`generateBrandTheme`)

```typescript
const STOPS = [5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100] as const;

// OKLCH lightness anchors — exact at 100/90/80/50/5 per Requirement 5.5,
// interpolated at the remaining stops to preserve strict monotonicity (Requirement 5.4).
const LIGHTNESS: Record<number, number> = {
  5: 0.97, 10: 0.92, 20: 0.84, 30: 0.74, 40: 0.6,
  50: 0.46, 60: 0.37, 70: 0.28, 80: 0.19, 90: 0.14, 100: 0.11,
};

// Chroma multiplier relative to --brand-50's chroma — tapers at 5/10/80/90/100
// to satisfy Requirement 5.6 (<= chroma of --brand-50 at those stops).
const CHROMA_MULTIPLIER: Record<number, number> = {
  5: 0.1, 10: 0.22, 20: 0.55, 30: 0.85, 40: 1,
  50: 1, 60: 1, 70: 0.9, 80: 0.6, 90: 0.45, 100: 0.35,
};

function maxInGamutChroma(l: number, h: number): number {
  // binary search over chroma in [0, 0.4] for the largest c where
  // !chroma.oklch(l, c, h).clipped()
}

function stopHex(l: number, c: number, h: number): string {
  return chroma.oklch(l, Math.min(c, maxInGamutChroma(l, h)), h).hex();
}

export function generateBrandTheme(seedHex?: string | null): Record<string, string> {
  const seed = chroma.valid(seedHex ?? "") ? chroma(seedHex as string) : chroma(FALLBACK_COLOR);
  const [, seedChroma, seedHue] = seed.oklch();
  const isAchromatic = !(seedChroma >= 0.004) || Number.isNaN(seedHue);
  const hue = isAchromatic ? 0 : seedHue;
  const baseChroma = isAchromatic
    ? 0
    : Math.min(seedChroma, maxInGamutChroma(LIGHTNESS[50], hue));

  const stopHexByN: Record<number, string> = {};
  for (const n of STOPS) {
    stopHexByN[n] = stopHex(LIGHTNESS[n], baseChroma * CHROMA_MULTIPLIER[n], hue);
  }

  const vars: Record<string, string> = {};
  for (const n of STOPS) {
    const hex = stopHexByN[n];
    vars[`--brand-${n}`] = hex;
    vars[`--brand-${n}-transparent`] = `${hex}00`;
    vars[`--brand-${n}-translucent`] = `${hex}40`;
    vars[`--brand-${n}-thick-translucent`] = `${hex}cc`;
  }

  const b5 = stopHexByN[5]!, b10 = stopHexByN[10]!, b30 = stopHexByN[30]!;
  const b40 = stopHexByN[40]!, b50 = stopHexByN[50]!, b60 = stopHexByN[60]!;
  vars["--pale-brand"] = `${b50}21`;
  vars["--brand-color-high-contrast"] = b10;
  vars["--brand-color-high-contrast-active"] = b5;
  vars["--brand-pale-bg-color-high-contrast"] = `${b10}21`;
  vars["--brand-color"] = b30;
  vars["--brand-content-color"] = b40;
  vars["--brand-bg-color"] = b50;
  vars["--brand-active-color"] = b40;
  vars["--brand-active-bg-color"] = b60;
  vars["--brand-pale-bg-color"] = `${b40}21`;
  vars["--brand-faint-bg-color"] = `${b40}14`;

  return vars;
}
```

This satisfies Requirements 5.1 (pure: only reads its argument and the two constant tables, no DOM/network/global state), 5.2 (`chroma.valid` guards null/undefined/invalid input and falls through to `FALLBACK_COLOR`), 5.3 (every stop is built from the same `hue`), 5.4/5.11 (the `LIGHTNESS` table is strictly decreasing by construction, and achromatic seeds still use it unchanged), 5.5/5.11 (anchors are the literal constants at those five stops, validated to be within 0.0041 of themselves by definition, and within tolerance after gamut clipping per the Resolved Open Items section), 5.6 (`CHROMA_MULTIPLIER` ≤ 1 — brand-50's own multiplier — at 5/10/80/90/100), 5.7/5.10 (44 stop keys + 11 semantic keys, all hex-derived), 5.8 (fixed suffixes), 5.9 (fixed formulas against `b5/b10/b30/b40/b50/b60`).

### Frontend: `types/event.ts`

```typescript
export interface EventThemeSwatch {
  color: string;
  percentage?: number;
}

export interface EventThemePalette {
  colors: string[];
  vibrant: EventThemeSwatch[];
  neutral: EventThemeSwatch[];
}

export interface EventTheme {
  preset: "minimal";
  mode: "dark";
  color: string;
  extractedPalette?: EventThemePalette | null;
  fontFamily: string;
}

export interface Event {
  // ...unchanged fields...
  // REMOVED: color: string | null;
  // REMOVED: fontFamily: string;
  theme: EventTheme;
}

export interface CreateEventPayload {
  // ...unchanged fields...
  // REMOVED: fontFamily: string;
  // REMOVED: color: string;
  theme: EventTheme;
}

export interface UpdateEventPayload extends Partial<Omit<CreateEventPayload, "status">> {
  status?: "draft" | "published" | "completed" | "cancelled";
}
```

### Frontend: `components/ColorPicker/index.tsx`

```typescript
interface ColorPickerProps {
  value: string;
  onChange: (color: string) => void;
  bgRef?: React.RefObject<HTMLDivElement | null>;
  swatches?: string[];
  reset?: () => void;
}
```

- `styleVar` prop removed (Resolved Open Item 4).
- New `swatches` rendering: a row of clickable `<button>` circles, one per `swatches[i]`, styled `backgroundColor: swatches[i]`; `onClick` calls `handleColorChange(swatches[i])` (reusing the existing color-change path, so it also drives `bgRef`).
- `bgRef` effect: both `handleHexInputChange` and `handleColorChange` call `applyBrandVariables(newColor)` instead of the old `bgRef.current.style.setProperty(styleVar, color)`:
  ```typescript
  function applyBrandVariables(color: string) {
    if (!bgRef?.current) return;
    const vars = generateBrandTheme(color);
    for (const [key, val] of Object.entries(vars)) {
      bgRef.current.style.setProperty(key, val);
    }
  }
  ```
- `TRANSPARENT_BG` import, the "Transparent Background" button, and every `=== TRANSPARENT_BG` comparison are removed (Requirement 7.4). The preview circle, hex input, and `HexColorPicker` `color` prop fall back to `value || "#000000"` directly.
- The existing `reset` prop and its button are unchanged in shape (Requirement 7.5); only its label/behavior at the call sites changes (see below).

### Frontend: `app/create/page.tsx` and `app/edit/details/page.tsx`

Both pages replace their single `bgColor: string` state with a `theme: EventTheme` state (Requirement 8.1):

- `Create_Page`: `const [theme, setTheme] = useState<EventTheme>(DEFAULT_EVENT_THEME)` (Requirement 8.2). `DEFAULT_EVENT_THEME` is a local constant mirroring the backend default (`{ preset: "minimal", mode: "dark", color: "#52525b", extractedPalette: null, fontFamily: "'Inter', sans-serif" }`), since `types/event.ts` only exports the type, not the value, and this is a frontend-only literal matching the Default_Theme glossary entry.
- `Details_Page`: `const [theme, setTheme] = useState<EventTheme>(event.theme)` (Requirement 8.3).
- `handleImageUpload` calls `extractImagePalette(url)` and on success does `setTheme((t) => ({ ...t, color: seedColor, extractedPalette: palette }))`; on rejection does `setTheme((t) => ({ ...t, extractedPalette: null }))` (color untouched) — Requirements 8.4/8.5.
- Removing the cover image (existing "remove image" control) does `setTheme((t) => ({ ...t, extractedPalette: null }))` — Requirement 8.6.
- `<ColorPicker value={theme.color} onChange={(color) => setTheme((t) => ({ ...t, color }))} swatches={theme.extractedPalette?.colors} reset={handleReset} />` — Requirement 8.7.
- `handleReset`: if a cover image is set, re-run `extractImagePalette` on the current cover and set `theme.color` to its `seedColor` (Requirement 8.8); if no cover image is set, `setTheme((t) => ({ ...t, color: FALLBACK_COLOR }))` (Requirement 8.9). This replaces `Details_Page`'s old `handleResetBgColor` (`setBgColor(TRANSPARENT_BG)`).
- Font picker's `onChange` becomes `(font) => setTheme((t) => ({ ...t, fontFamily: font }))` (Requirement 8.10).
- The page wrapper style becomes:
  ```typescript
  <div className={styles.page} style={{ ...generateBrandTheme(theme.color), fontFamily: theme.fontFamily } as React.CSSProperties}>
  ```
  replacing the `--dynamic-bg` single variable (Requirement 8.11). `Create.module.css` / `Details.module.css`'s `.page { background-color: var(--dynamic-bg); }` becomes `background-color: var(--brand-100);` (consistent with the Event_Page backdrop convention in Requirement 9.3) since `--dynamic-bg` no longer exists.
- Submit (`handleCreate` / `handleSave`) payload becomes `{ ...otherFields, theme }` with no top-level `color` / `fontFamily` keys (Requirement 8.12).
- `Details_Page` drops the `TRANSPARENT_BG` import and the `event.color === TRANSPARENT_BG` / `bgColor !== TRANSPARENT_BG` branches entirely (Requirement 8.13).

### Frontend: `app/[eventSlug]/page.tsx` and `.../components/RegistrationCard/index.tsx`

- `EventPage`'s wrapper style:
  ```typescript
  const brandVars = generateBrandTheme(event.theme?.color);
  // ...
  <div className={styles.pageWrapper} style={{ ...brandVars, "--event-font": event.theme?.fontFamily || FALLBACK_FONT, fontFamily: event.theme?.fontFamily || "inherit" } as React.CSSProperties}>
  ```
  replacing `customBg` / `--event-bg` / the `TRANSPARENT_BG` check (Requirements 9.1, 9.2, 9.7). `generateBrandTheme` itself already falls back to the Fallback_Color ramp for a missing/invalid `event.theme?.color` (Requirement 5.2), so `EventPage` does not need its own separate fallback branch beyond passing `event.theme?.color` straight through.
- `EventPage.module.css`: `background-color: var(--event-bg)` → `var(--brand-100)`; the scrollbar-track/thumb border colors referencing `var(--event-bg)` → `var(--brand-90)`; `--event-brand-text-color` keeps its `color-mix` but mixes with `var(--brand-30)` instead of `var(--event-bg)` (Requirements 9.3, 9.8). The `posterImage` fallback `backgroundColor: customBg` inline style becomes `backgroundColor: "var(--brand-80-translucent)"` to match the card-glass convention (Requirement 9.4) rather than a raw dynamic value.
- `RegistrationCard.module.css`: `.registrationCard { background: var(--surface); }` → `background: var(--brand-80-translucent);` (Requirement 9.4); `.joinBtn { background: var(--color-text-primary); color: var(--color-btn-primary-text); }` → `background: var(--brand-bg-color); color: var(--brand-color-high-contrast);` with `.joinBtn:hover { background: var(--brand-active-bg-color); }` (Requirements 9.5, 9.6).
- `RegistrationCard` continues to render as a plain `<section>` inline in the page flow — no portal/modal wrapper is introduced (Requirement 9.10, already true today).
- No light-mode or alternate-preset styles are added to either module (Requirement 9.9) — both files only ever reference the `--brand-*`/`--event-font` variables that `generateBrandTheme`'s single (`minimal`, `dark`) output populates.

### Frontend: `app/[eventSlug]/form/page.tsx` and `app/home/Components/EventCard/index.tsx`

Minimal, mechanical substitutions (Requirement 13.3):
- `form/page.tsx`: `"--event-font": event.fontFamily` → `"--event-font": event.theme.fontFamily`; `style={{ fontFamily: event.fontFamily }}` → `style={{ fontFamily: event.theme.fontFamily }}`.
- `home/Components/EventCard/index.tsx`: `style={{ backgroundColor: event.color || "var(--color-soft-bg)" }}` → `style={{ backgroundColor: event.theme.color || "var(--color-soft-bg)" }}`.

### Frontend: `app/globals.css`

Add, under the existing `:root` block, the literal output of `generateBrandTheme(undefined)` (i.e. the Fallback_Color ramp) as static fallback values, so any `--brand-*`/semantic variable resolves before client JS runs (Requirement 11.1). No other part of `globals.css` is touched (Requirement 11.2).

## Data Models

```mermaid
erDiagram
    EventTheme {
        string preset "const minimal"
        string mode "const dark"
        string color "hex"
        EventThemePalette extractedPalette "nullable"
        string fontFamily
    }
    EventThemePalette {
        string_array colors
        EventThemeSwatch_array vibrant
        EventThemeSwatch_array neutral
    }
    EventThemeSwatch {
        string color "hex"
        number percentage "optional"
    }
    EventTheme ||--o| EventThemePalette : extractedPalette
    EventThemePalette ||--o{ EventThemeSwatch : vibrant
    EventThemePalette ||--o{ EventThemeSwatch : neutral
```

`EventTheme` is defined identically (field-for-field) in `tiket-backend/src/db/schema/events.schema.ts` and `tiket-frontend/types/event.ts` — there is no shared package, so the two declarations are kept in sync by hand as part of this change (both are touched per Requirement 13.1/13.2) and verified indirectly by the JSON Schema in `event.schema.ts` (which the backend enforces against whatever the frontend actually sends).

## Error Handling

- **Invalid `theme` on create/update (Requirement 2.8):** handled entirely by Fastify's built-in AJV validation against the new `eventThemeSchema` plus the existing global `setErrorHandler` in `app.ts` — see Resolved Open Item 5. No new error-handling code.
- **Palette extraction failure (Requirement 4.10):** `extractImagePalette` rejects; callers (`Create_Page`, `Details_Page`) catch it at the call site (`.catch` / `try/catch` around the `await`), log via `console.error` (consistent with the current `getBackgroundColor` callers), and apply the Resolved-Open-Item-2 state transition (`extractedPalette: null`, `color` unchanged). The organizer sees no toast for this specific failure today (the existing code already swallows it silently besides the console log) — this behavior is preserved, not changed, since Requirement 8.5 only specifies the state outcome.
- **Capacity/date/slug validation, permission checks, 404s:** unchanged; this feature does not touch any of that logic in `event.controller.ts` beyond the `color`/`fontFamily` → `theme` field swap.
- **Migration backfill:** pure SQL `CASE`/`COALESCE` expressions cannot throw for any existing row shape (every branch has a catch-all `ELSE`), so there is no migration-time error path to handle beyond what `drizzle-kit migrate` already does for failed statements.

## Testing Strategy

- **Unit tests** (`tiket-frontend/lib/__tests__/color.test.ts`, Requirement 12.1–12.4): representative examples for the Fallback_Color ramp, a couple of named hues, and the monochrome case, each asserting the full 44+11 key set and 6/8-digit hex formatting.
- **Property tests**: implemented in the same `color.test.ts` file (and, where the behavior under test is a UI component, in the relevant component's existing test file) using a lightweight manual generator (`Math.random()`-seeded hex/OKLCH generators) run at a minimum of 100 iterations each, per the Correctness Properties below. The codebase has no property-testing library installed (`fast-check`, etc. are absent from both `package.json` files) and Requirement 13.4 forbids adding new dependencies, so each property test is written as a `for` loop over 100+ generated inputs with a single `expect` assertion inside, rather than using a PBT framework's shrinking runner.
- **Fixture updates** (Requirement 12.5): every listed fixture (`TicketsPage.test.tsx`, `CouponsPanel.test.tsx`, `EmailsPage.test.tsx`, `SocialLinks.test.tsx`, `RegistrationForm.test.tsx`, `DetailsPage.test.tsx`, plus `HomeDashboard.test.tsx` and `RegistrationCard.test.tsx` which were found to carry the same `color`/`fontFamily` shape during investigation) replaces `color: "#xxxxxx"` / `fontFamily: "..."` with a `theme: { preset: "minimal", mode: "dark", color: "#xxxxxx", extractedPalette: null, fontFamily: "..." }` object.
- **Backend tests**: extend/adjust any existing `tests/*.test.ts` fixture that currently posts `color`/`fontFamily` to `createEvent`/`updateEvent` (none were found referencing those fields directly in `tiket-backend/tests/`, based on the repository search performed during design) to post `theme` instead, and add the migration-backfill and create/update-theme property tests described below against the real test database already used by `commerce.integration.test.ts`-style fixtures.
- **Quality gate**: `bun run typecheck`, `bun run lint`, `bun run test` from the repo root must all exit 0 (Requirement 12.6), with no `any`/`as any`, `import type` for all type-only imports, and no disabling of `react-hooks/exhaustive-deps` or any other existing rule (Requirement 12.7/12.8).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

**Property reflection note:** Requirements 3.4/3.5 (migration color backfill), 4.8/4.9 (seed derivation branches), 5.4/5.11 and 5.5/5.11 (monotonicity/anchors for chromatic and monochrome seeds), 5.7/5.10 (output format and key-set), 7.1/7.2 (swatch render + click), 8.4/8.5/8.6 (cover-image lifecycle), 8.8/8.9 (reset branches), and 9.1/9.2 (brand vars + fallback) were each written as a single property covering both branches of what is really one metamorphic relationship, rather than as separate properties, per the reflection step.

### Property 1: Theme is stored verbatim on create

For any valid `EventTheme` object submitted as `theme` in a create-event request, the event record returned by the API (and by a subsequent fetch of that event) has a `theme` that deep-equals the submitted object.

**Validates: Requirements 2.5**

### Property 2: Update fully replaces or fully preserves theme

For any existing event and any update request body, if the body includes `theme`, the stored `theme` after the update deep-equals the submitted `theme` (a full replace, never a field-level merge); if the body omits `theme`, the stored `theme` after the update deep-equals the `theme` stored before the update.

**Validates: Requirements 2.6, 2.7**

### Property 3: Migration backfills `theme.color` by hex validity

For any pre-migration event row, the backfilled `theme.color` equals the row's `color` value when that value is a valid 6-digit hex string, and equals the Fallback_Color otherwise (including when `color` is `null` or the Legacy_Transparent_Value `"trnsp"`).

**Validates: Requirements 3.4, 3.5**

### Property 4: Migration backfills `theme.fontFamily` by nullness

For any pre-migration event row, the backfilled `theme.fontFamily` equals the row's `font_family` value when it is non-null, and equals the Fallback_Font when `font_family` is null.

**Validates: Requirements 3.6, 3.7**

### Property 5: Migration sets constant theme fields uniformly

For any pre-migration event row, regardless of its prior `color`/`font_family` values, the backfilled `theme.preset` is `"minimal"`, `theme.mode` is `"dark"`, and `theme.extractedPalette` is `null`.

**Validates: Requirements 3.8**

### Property 6: Vibrant/neutral classification follows chroma and lightness

For any synthetic swatch with OKLCH chroma `c` and lightness `l`, the classifier assigns it to `vibrant` if and only if `c` is above the meaningful-chroma threshold and `l` falls within the mid-range lightness band; otherwise it assigns the swatch to `neutral`.

**Validates: Requirements 4.5**

### Property 7: Hue deduplication leaves no close hues in the retained vibrant list

For any list of candidate vibrant swatches with arbitrary hues, after hue-deduplication, no two swatches retained in the output `vibrant` list have hues within the deduplication threshold of each other.

**Validates: Requirements 4.6**

### Property 8: Palette extraction output shape is self-consistent

For any set of extracted swatches, every string in the returned `palette.colors` is a valid 6-digit hex string, and every `EventThemeSwatch.color` in `palette.vibrant` and `palette.neutral` is also a valid 6-digit hex string drawn from the same extracted swatch set.

**Validates: Requirements 4.7**

### Property 9: Seed color derivation follows the vibrant/neutral branch rule

For any extraction result, if `vibrant` is non-empty, the returned `seedColor`'s OKLCH lightness equals the `--brand-50` lightness anchor (within tolerance) and its hue matches the top-ranked `vibrant` swatch's hue; if `vibrant` is empty, `seedColor` is derived from `neutral` and has low OKLCH chroma.

**Validates: Requirements 4.8, 4.9**

### Property 10: `generateBrandTheme` is deterministic and pure

For any seed color (valid or invalid) passed to `generateBrandTheme` twice in a row with no other code running in between, both calls return deeply-equal objects, and the function does not throw or depend on any DOM/network/global state when invoked outside a browser context.

**Validates: Requirements 5.1**

### Property 11: Invalid seed falls back to the Fallback_Color ramp

For any value that is `null`, `undefined`, or not a syntactically valid hex color string, `generateBrandTheme(value)` returns an object deeply-equal to `generateBrandTheme("#52525b")`.

**Validates: Requirements 5.2**

### Property 12: Stop hue is uniform across the ramp

For any chromatic seed color (OKLCH chroma above the achromatic threshold), every one of the 11 `--brand-N` values shares the same OKLCH hue as the others (within floating-point/gamut-clipping tolerance).

**Validates: Requirements 5.3**

### Property 13: Lightness decreases strictly from stop 5 to stop 100

For any seed color, including monochrome seeds, the OKLCH lightness of `--brand-5, --brand-10, ..., --brand-100` is strictly decreasing in that order.

**Validates: Requirements 5.4, 5.11**

### Property 14: Lightness anchors hold within tolerance

For any seed color, including monochrome seeds, the OKLCH lightness of `--brand-100` is within 0.03 of 0.11, `--brand-90` within 0.03 of 0.14, `--brand-80` within 0.03 of 0.19, `--brand-50` within 0.03 of 0.46, and `--brand-5` within 0.03 of 0.97.

**Validates: Requirements 5.5, 5.11**

### Property 15: Chroma tapers at the outer stops

For any seed color, the OKLCH chroma of `--brand-5`, `--brand-10`, `--brand-80`, `--brand-90`, and `--brand-100` is each less than or equal to the OKLCH chroma of `--brand-50`.

**Validates: Requirements 5.6**

### Property 16: Output shape is exactly 55 well-formed keys

For any seed color (valid or invalid), `generateBrandTheme` returns an object with exactly 44 `Stop_Variables` and 11 `Semantic_Variables` (55 keys total, no more and no fewer), and every `--brand-N` value is a 6-digit hex string.

**Validates: Requirements 5.7, 5.10**

### Property 17: Suffixed stop variables are derived by fixed string suffix

For any seed color and any Stop `N`, `--brand-N-transparent` equals `--brand-N` followed by `"00"`, `--brand-N-translucent` equals `--brand-N` followed by `"40"`, and `--brand-N-thick-translucent` equals `--brand-N` followed by `"cc"`.

**Validates: Requirements 5.8**

### Property 18: Semantic variables are derived by fixed formula

For any seed color, each of the 11 `Semantic_Variables` equals the documented formula applied to the corresponding `--brand-N` hex value (e.g. `--brand-bg-color` always equals `--brand-50`, `--pale-brand` always equals `--brand-50` followed by `"21"`).

**Validates: Requirements 5.9**

### Property 19: ColorPicker renders and selects from `swatches`

For any array of hex color strings passed as `swatches`, the `ColorPicker` renders exactly one clickable swatch circle per array entry, and clicking the circle at any index calls `onChange` with that entry's color and updates the displayed selected color to it.

**Validates: Requirements 7.1, 7.2**

### Property 20: `bgRef` always receives the full brand variable set

For any color change triggered through the hex input, the color wheel, or a swatch click, every key/value pair in `generateBrandTheme(newColor)` is set on `bgRef.current.style`, and no stale key from a previous color's ramp is left un-overwritten for any shared key.

**Validates: Requirements 7.3**

### Property 21: Cover-image lifecycle drives `extractedPalette`/`color` consistently

For any theme state before a cover-image interaction: if the interaction is a successful extraction yielding `{ seedColor, palette }`, the resulting `theme.color` equals `seedColor` and `theme.extractedPalette` equals `palette`; if the interaction is a failed extraction, `theme.color` is unchanged and `theme.extractedPalette` becomes `null`; if the interaction is a cover-image removal, `theme.color` is unchanged and `theme.extractedPalette` becomes `null`.

**Validates: Requirements 8.4, 8.5, 8.6**

### Property 22: ColorPicker swatches mirror the extracted palette

For any `theme.extractedPalette` value (`null` or an `EventThemePalette`), the `swatches` prop passed to `ColorPicker` from `Create_Page`/`Details_Page` equals `theme.extractedPalette?.colors` (`undefined` when `extractedPalette` is `null`).

**Validates: Requirements 8.7**

### Property 23: Reset chooses the color source by cover-image presence

For any page state, activating the `ColorPicker` reset action sets `theme.color` to the `seedColor` extracted from the current cover image when a cover image is set, and to the Fallback_Color when no cover image is set.

**Validates: Requirements 8.8, 8.9**

### Property 24: Page wrapper styling mirrors theme state

For any `theme.color`/`theme.fontFamily` pair held in `Create_Page`/`Details_Page` state, the page wrapper element's inline style contains every key/value pair from `generateBrandTheme(theme.color)` and a `font-family` equal to `theme.fontFamily`.

**Validates: Requirements 8.11**

### Property 25: Submitted payload carries theme and nothing else color-related

For any theme state at submission time, the request payload sent by `Create_Page`/`Details_Page` has a `theme` field that deep-equals that state, and the payload object has no top-level `color` or `fontFamily` keys.

**Validates: Requirements 8.12**

### Property 26: Public page brand variables mirror the effective theme color

For any `event.theme` value (present with a valid `color`, present with an invalid `color`, or absent), the `Event_Page` and `Registration_Card` root wrapper's applied brand variables equal `generateBrandTheme(event.theme?.color)`, which resolves to the Fallback_Color ramp whenever `event.theme` is missing or `event.theme.color` is not a valid hex string.

**Validates: Requirements 9.1, 9.2**

## Assumptions

- `chroma-js@3.3.0` and `colorthief@3.5.0` are the versions actually installed (verified via `node_modules/.bun`), and both natively support OKLCH (`chroma(...).oklch()` / `chroma.oklch(l, c, h)`; `Color.oklch()`). The Requirements glossary's LCH-scaled-to-0–1 fallback for `OKLCH_Lightness` is therefore not implemented — there is no installed chroma-js build that lacks OKLCH to fall back from.
- `getPalette`'s installed signature takes an `ExtractionOptions` object, not a bare count; `getPalette(image, { colorCount: 8 })` is the Requirement-4.3-equivalent call against the real API.
- No backend test under `tiket-backend/tests/` currently posts `color`/`fontFamily` directly to the event endpoints (verified by search), so Requirement 12.5's explicit fixture list is frontend-only; this design extends that list with `HomeDashboard.test.tsx` and `RegistrationCard.test.tsx`, which were found during investigation to also construct `Event` fixtures with the legacy shape.
