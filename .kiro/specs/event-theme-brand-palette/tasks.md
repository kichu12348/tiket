# Implementation Plan: Event Theme Brand Palette

## Overview

Replace `events.color` and `events.font_family` with one `events.theme` JSONB column, then switch the frontend to `extractImagePalette` and `generateBrandTheme`. The language is TypeScript. Commands use only `bun` and `bunx`. Order: backend schema and migration, backend API, frontend types, `lib/color.ts`, `ColorPicker`, create and details pages, public event page and other consumers, then the quality gate. The frontend does not typecheck cleanly until task 7 is done, so the gate runs only in task 8.

## Tasks

- [x] 1. Backend schema and migration with backfill
  - [x] 1.1 Update `tiket-backend/src/db/schema/events.schema.ts`
    - Export `EventThemeSwatch`, `EventThemePalette`, `EventTheme` and `DEFAULT_EVENT_THEME`
    - Add `theme: jsonb("theme").$type<EventTheme>().notNull().default(DEFAULT_EVENT_THEME)`
    - Remove the `color` and `fontFamily` columns, and add no alias or getter for them
    - Confirm `DEFAULT_EVENT_THEME` is reachable through `db/schema/index.ts` and `db/schema.ts`
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 13.1_

  - [x] 1.2 Generate the migration and add the backfill
    - Run `bunx drizzle-kit generate` in `tiket-backend/`
    - Hand-edit only the new file: order must be `ADD COLUMN theme`, one backfill `UPDATE`, `DROP COLUMN color`, `DROP COLUMN font_family`
    - Backfill `color` with a `CASE` on `^#[0-9a-fA-F]{6}$` (excluding `trnsp`, null) falling back to `#52525b`
    - Backfill `fontFamily` with `COALESCE("font_family", '''Inter'', sans-serif')`
    - Set `preset` to `minimal`, `mode` to `dark`, `extractedPalette` to `NULL`
    - Leave every earlier migration file unmodified
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 13.1_

  - [ ]\* 1.3 Write property test for migration `theme.color` backfill
    - New file `tiket-backend/tests/event-theme-migration.test.ts`
    - Run the migration's backfill SQL against a scratch table of generated legacy rows (valid hex, null, `trnsp`, malformed)
    - **Property 3: Migration backfills `theme.color` by hex validity**
    - **Validates: Requirements 3.4, 3.5**

  - [ ]\* 1.4 Write property test for migration `theme.fontFamily` backfill
    - **Property 4: Migration backfills `theme.fontFamily` by nullness**
    - **Validates: Requirements 3.6, 3.7**

  - [ ]\* 1.5 Write property test for migration constant fields
    - **Property 5: Migration sets constant theme fields uniformly**
    - **Validates: Requirements 3.8**

- [x] 2. Backend API schema and controller
  - [x] 2.1 Update `tiket-backend/src/_schemas/event.schema.ts`
    - Add `eventThemeSwatchSchema`, `eventThemePaletteSchema` and `eventThemeSchema` as plain JSON Schema objects
    - Use `eventThemeSchema` as `theme` in `eventResponseObj`, `createEventSchema.body` and `updateEventSchema.body` (optional in both bodies)
    - Remove `color` and `fontFamily` from every request and response schema
    - _Requirements: 2.1, 2.2, 2.3, 2.8, 13.1_

  - [x] 2.2 Update `tiket-backend/src/controllers/event.controller.ts`
    - Replace `color` and `fontFamily` with `theme?: EventTheme` in `CreateEventBody`, keeping `UpdateEventBody` derived from it
    - In `createEvent`, insert `theme: body.theme ?? DEFAULT_EVENT_THEME`
    - Check that `updateEvent` passes `theme` through and omits it when absent, with no extra code unless needed
    - Fix any other backend typecheck errors caused by the removed columns
    - _Requirements: 2.2, 2.4, 2.5, 2.6, 2.7, 2.9, 13.1_

  - [ ]\* 2.3 Write property test for theme stored on create
    - New file `tiket-backend/tests/event-theme-api.test.ts`, following the setup in `commerce.integration.test.ts`
    - **Property 1: Theme is stored verbatim on create**
    - **Validates: Requirements 2.5**

  - [ ]\* 2.4 Write property test for update replace or preserve
    - **Property 2: Update fully replaces or fully preserves theme**
    - **Validates: Requirements 2.6, 2.7**

  - [ ]\* 2.5 Write unit tests for default theme and invalid theme
    - Create without `theme` stores `DEFAULT_EVENT_THEME`
    - Create and update with a malformed `theme` return 400 with `{ "error": string }`
    - _Requirements: 2.4, 2.8_

- [x] 3. Update frontend event types in `tiket-frontend/types/event.ts`
  - Export `EventThemeSwatch`, `EventThemePalette` and `EventTheme` with the same fields as the backend
  - Replace `color` and `fontFamily` with `theme: EventTheme` in `Event` and `CreateEventPayload`
  - Keep `UpdateEventPayload` derived from `CreateEventPayload`
  - _Requirements: 6.1, 6.2, 6.3, 13.2_

- [x] 4. Frontend `lib/color.ts`, fallback tokens and tests
  - [x] 4.1 Implement `generateBrandTheme` in `tiket-frontend/lib/color.ts`
    - Add the `STOPS`, `LIGHTNESS` and `CHROMA_MULTIPLIER` tables, a gamut-clipping chroma helper and the semantic variables per the design
    - Use `import type` for `EventThemePalette` and `EventThemeSwatch` from `@/types/event`
    - Keep the function pure, and fall back to `#52525b` for null, undefined or invalid input
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, 5.11_

  - [x] 4.2 Implement `extractImagePalette` and remove `getBackgroundColor`
    - Load the image with `crossOrigin = "anonymous"`, and reject on load error or no color
    - Call `getPalette(image, { colorCount: 8 })`, and fall back to `getColor(image)` when it returns nothing
    - Classify vibrant and neutral swatches, de-duplicate vibrant hues, and derive `seedColor` at the `--brand-50` lightness
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10_

  - [x] 4.3 Add default `--brand-*` fallback tokens to `tiket-frontend/app/globals.css`
    - Generate the values from `generateBrandTheme(undefined)` with `bun -e`, and paste them into `:root`
    - Change nothing else in the file
    - _Requirements: 11.1, 11.2, 13.2_

  - [x] 4.4 Write unit tests in `tiket-frontend/lib/__tests__/color.test.ts`
    - For the fallback color, several hues and a monochrome seed, assert the 44 stop variables and 11 semantic variables, each a valid 6-digit or 8-digit hex
    - Assert lightness decreases strictly from `--brand-5` to `--brand-100` for several hues and for a monochrome seed
    - Assert null, undefined and invalid input return the `#52525b` ramp
    - _Requirements: 12.1, 12.2, 12.3, 12.4_

  - [ ]\* 4.5 Write property test for vibrant and neutral classification
    - New file `tiket-frontend/lib/__tests__/color.extract.properties.test.ts`, mocking `colorthief`, using 100 or more generated inputs per property
    - **Property 6: Vibrant/neutral classification follows chroma and lightness**
    - **Validates: Requirements 4.5**

  - [ ]\* 4.6 Write property test for hue deduplication
    - **Property 7: Hue deduplication leaves no close hues in the retained vibrant list**
    - **Validates: Requirements 4.6**

  - [ ]\* 4.7 Write property test for palette output shape
    - **Property 8: Palette extraction output shape is self-consistent**
    - **Validates: Requirements 4.7**

  - [ ]\* 4.8 Write property test for seed color derivation
    - **Property 9: Seed color derivation follows the vibrant/neutral branch rule**
    - **Validates: Requirements 4.8, 4.9**

  - [ ]\* 4.9 Write property test for determinism and purity
    - New file `tiket-frontend/lib/__tests__/color.brand.properties.test.ts`, using 100 or more generated seeds per property
    - **Property 10: `generateBrandTheme` is deterministic and pure**
    - **Validates: Requirements 5.1**

  - [ ]\* 4.10 Write property test for invalid seed fallback
    - **Property 11: Invalid seed falls back to the Fallback_Color ramp**
    - **Validates: Requirements 5.2**

  - [ ]\* 4.11 Write property test for uniform hue
    - **Property 12: Stop hue is uniform across the ramp**
    - **Validates: Requirements 5.3**

  - [ ]\* 4.12 Write property test for strict lightness decrease
    - **Property 13: Lightness decreases strictly from stop 5 to stop 100**
    - **Validates: Requirements 5.4, 5.11**

  - [ ]\* 4.13 Write property test for lightness anchors
    - **Property 14: Lightness anchors hold within tolerance**
    - **Validates: Requirements 5.5, 5.11**

  - [ ]\* 4.14 Write property test for chroma taper
    - **Property 15: Chroma tapers at the outer stops**
    - **Validates: Requirements 5.6**

  - [ ]\* 4.15 Write property test for output shape
    - **Property 16: Output shape is exactly 55 well-formed keys**
    - **Validates: Requirements 5.7, 5.10**

  - [ ]\* 4.16 Write property test for suffixed stop variables
    - **Property 17: Suffixed stop variables are derived by fixed string suffix**
    - **Validates: Requirements 5.8**

  - [ ]\* 4.17 Write property test for semantic variables
    - **Property 18: Semantic variables are derived by fixed formula**
    - **Validates: Requirements 5.9**

- [x] 5. `ColorPicker` swatches and live brand preview
  - [x] 5.1 Update `tiket-frontend/components/ColorPicker/index.tsx`
    - Add optional `swatches?: string[]`, rendered as one clickable circle each that calls the existing color-change path
    - Make `bgRef` apply every key from `generateBrandTheme(newColor)` to `bgRef.current.style`
    - Remove `styleVar`, `TRANSPARENT_BG` and the Transparent Background action
    - Keep the `reset` prop, and label its button "Reset to Image Color"
    - Keep the component free of `store/` and `api/` imports, and take colors from CSS variables in the CSS module
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5_

  - [x] 5.2 Write unit tests for `ColorPicker`
    - New file `tiket-frontend/components/ColorPicker/__tests__/ColorPicker.test.tsx` using React Testing Library and Happy DOM
    - Cover swatch render and click, `bgRef` variables, no Transparent Background action, and the reset label and callback
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5_

  - [ ]\* 5.3 Write property test for swatch render and select
    - **Property 19: ColorPicker renders and selects from `swatches`**
    - **Validates: Requirements 7.1, 7.2**

  - [ ]\* 5.4 Write property test for `bgRef` brand variables
    - **Property 20: `bgRef` always receives the full brand variable set**
    - **Validates: Requirements 7.3**

- [x] 6. Create and edit details pages
  - [x] 6.1 Update `tiket-frontend/app/create/page.tsx` and its CSS module
    - Replace `bgColor` with `theme: EventTheme` state initialized to the default theme
    - On cover upload, call `extractImagePalette` and set `color` and `extractedPalette`; on rejection set `extractedPalette` to null and keep `color`
    - On cover removal, set `extractedPalette` to null and keep `color`
    - Pass `swatches={theme.extractedPalette?.colors}` and a reset handler to `ColorPicker`: the cover's `seedColor` if a cover is set, otherwise `#52525b`
    - Font picker sets `theme.fontFamily`
    - Apply `generateBrandTheme(theme.color)` and `fontFamily` on the page wrapper, and change `.page` to `var(--brand-100)`
    - Send `theme` in the payload with no top-level `color` or `fontFamily`
    - _Requirements: 8.1, 8.2, 8.4, 8.5, 8.6, 8.7, 8.8, 8.9, 8.10, 8.11, 8.12, 13.2_

  - [x] 6.2 Update `tiket-frontend/app/edit/details/page.tsx` and its CSS module
    - Same behavior as 6.1, initializing `theme` from `event.theme`
    - Remove `TRANSPARENT_BG`, `handleResetBgColor` and every `trnsp` branch
    - _Requirements: 8.1, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.9, 8.10, 8.11, 8.12, 8.13, 13.2_

  - [x] 6.3 Update `edit/details/__tests__/DetailsPage.test.tsx`
    - Switch the fixture to `theme`, and assert the save payload carries `theme` with no top-level `color` or `fontFamily`
    - _Requirements: 8.12, 12.5_

  - [ ]\* 6.4 Write property test for cover-image lifecycle
    - Cover `Create_Page` (new `app/create/__tests__/CreatePage.test.tsx`) and `Details_Page`, mocking `extractImagePalette`
    - **Property 21: Cover-image lifecycle drives `extractedPalette`/`color` consistently**
    - **Validates: Requirements 8.4, 8.5, 8.6**

  - [ ]\* 6.5 Write property test for swatches mirroring the palette
    - **Property 22: ColorPicker swatches mirror the extracted palette**
    - **Validates: Requirements 8.7**

  - [ ]\* 6.6 Write property test for reset behavior
    - **Property 23: Reset chooses the color source by cover-image presence**
    - **Validates: Requirements 8.8, 8.9**

  - [ ]\* 6.7 Write property test for wrapper styling
    - **Property 24: Page wrapper styling mirrors theme state**
    - **Validates: Requirements 8.11**

  - [ ]\* 6.8 Write property test for submitted payload
    - **Property 25: Submitted payload carries theme and nothing else color-related**
    - **Validates: Requirements 8.12**

- [x] 7. Public event page, `RegistrationCard`, other consumers and fixtures
  - [x] 7.1 Update `tiket-frontend/app/[eventSlug]/page.tsx` and `EventPage.module.css`
    - Apply `generateBrandTheme(event.theme?.color)` and `event.theme?.fontFamily` on the root wrapper
    - Remove `customBg`, `--event-bg` and `TRANSPARENT_BG`
    - Use `var(--brand-100)` and `var(--brand-90)` for the backdrop, `var(--brand-80-translucent)` for cards, and no hex or `rgb` values
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.7, 9.8, 9.9, 13.2_

  - [x] 7.2 Update `RegistrationCard/index.tsx` and `RegistrationCard.module.css`
    - Apply the brand variables and `fontFamily` on the root wrapper from `event.theme`
    - Card background `var(--brand-80-translucent)`; `.joinBtn` uses `var(--brand-bg-color)` and `var(--brand-color-high-contrast)`, with hover `var(--brand-active-bg-color)`
    - Keep the inline `<section>`, with no portal or modal, no light-mode styles and no hex or `rgb` values
    - _Requirements: 9.1, 9.4, 9.5, 9.6, 9.8, 9.9, 9.10, 13.2_

  - [x] 7.3 Update `app/[eventSlug]/form/page.tsx` and `app/home/Components/EventCard/index.tsx`
    - Use `event.theme.fontFamily` and `event.theme.color` instead of the top-level fields, with minimal diffs
    - _Requirements: 10.1, 10.2, 10.3, 13.3_

  - [x] 7.4 Update fixtures to use `theme`
    - `edit/tickets/__tests__/TicketsPage.test.tsx`, `edit/tickets/__tests__/CouponsPanel.test.tsx`, `edit/emails/__tests__/EmailsPage.test.tsx`, `[eventSlug]/__tests__/SocialLinks.test.tsx`, `[eventSlug]/form/components/RegistrationForm/__tests__/RegistrationForm.test.tsx`
    - Replace `color` and `fontFamily` with `theme: { preset: "minimal", mode: "dark", color, extractedPalette: null, fontFamily }`
    - _Requirements: 12.5_

  - [x] 7.5 Update `HomeDashboard.test.tsx` and `RegistrationCard.test.tsx` fixtures
    - Locate both files with `file_search`, then apply the same `theme` fixture change as 7.4
    - In `RegistrationCard.test.tsx`, assert the brand variables on the root wrapper
    - _Requirements: 9.1, 12.5_

  - [ ]\* 7.6 Write property test for public page brand variables
    - **Property 26: Public page brand variables mirror the effective theme color**
    - **Validates: Requirements 9.1, 9.2**

- [x] 8. Final checkpoint: quality gate
  - From the repo root run `bun run typecheck`, `bun run lint` and `bun run test`, and fix every failure
  - Fix any remaining typecheck errors from `color` or `fontFamily` references that were not listed above
  - Do not skip tests or disable lint rules, and confirm there is no `any` or `as any`
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 12.6, 12.7, 12.8, 13.4_

## Notes

- Tasks marked with `*` are optional property tests and can be skipped for a faster MVP. The unit tests in 4.4, 5.2, 6.3, 7.4 and 7.5 are required by Requirement 12 and `AGENTS.md`.
- The repo has no property-testing library and Requirement 13.4 forbids new dependencies. Property tests are `for` loops over 100 or more generated inputs.
- Each task references the requirements it satisfies.
- Run commands with `bun` and `bunx` only.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1", "3"] },
    { "id": 1, "tasks": ["1.2", "2.2", "4.1"] },
    { "id": 2, "tasks": ["1.3", "2.3", "4.2", "4.3", "4.4", "5.1"] },
    {
      "id": 3,
      "tasks": [
        "1.4",
        "2.4",
        "4.5",
        "4.9",
        "5.2",
        "6.1",
        "6.2",
        "7.1",
        "7.2",
        "7.3"
      ]
    },
    {
      "id": 4,
      "tasks": ["1.5", "2.5", "4.6", "4.10", "5.3", "6.3", "7.4", "7.5"]
    },
    { "id": 5, "tasks": ["4.7", "4.11", "5.4", "6.4", "7.6"] },
    { "id": 6, "tasks": ["4.8", "4.12", "6.5"] },
    { "id": 7, "tasks": ["4.13", "6.6"] },
    { "id": 8, "tasks": ["4.14", "6.7"] },
    { "id": 9, "tasks": ["4.15", "6.8"] },
    { "id": 10, "tasks": ["4.16"] },
    { "id": 11, "tasks": ["4.17"] },
    { "id": 12, "tasks": ["8"] }
  ]
}
```
