# Requirements Document

## Introduction

Events currently store their look in two columns on `events`: `color` and `font_family`. This feature replaces both columns with one `events.theme` JSONB column typed as `EventTheme`. The theme holds the brand color, the font family, and a palette extracted from the cover image.

On the frontend, `getBackgroundColor` is replaced by two functions in `tiket-frontend/lib/color.ts`. `extractImagePalette` extracts a Lu.ma-style palette from an image. `generateBrandTheme` turns a seed hex color into a deterministic set of perceptual `--brand-*` CSS variables. The create page, the edit details page, `ColorPicker`, the public event page, and `RegistrationCard` use these functions and `event.theme`.

This phase supports only the `minimal` preset in `dark` mode. No backwards-compatibility shims are kept for `color` and `fontFamily`. The legacy transparent-background option (`TRANSPARENT_BG`, stored as `"trnsp"`) is no longer used for events.

The feature spans `tiket-backend` (Drizzle schema, migration, Fastify JSON schemas, controller) and `tiket-frontend` (types, color library, `ColorPicker`, pages, tests).

## Glossary

- **Event_Theme**: The JSON object stored in `events.theme`, typed `EventTheme`, with the fields `preset`, `mode`, `color`, `extractedPalette`, and `fontFamily`.
- **Theme_Color**: The `color` field of the Event_Theme, a hex color string.
- **Theme_Font**: The `fontFamily` field of the Event_Theme, a CSS font-family string.
- **Extracted_Palette**: The `extractedPalette` field of the Event_Theme. Either `null` or an `EventThemePalette` object with the arrays `colors`, `vibrant`, and `neutral`.
- **Swatch**: An `EventThemeSwatch` object with a `color` hex string and an optional numeric `percentage`.
- **Seed_Color**: The hex color returned by Palette_Extractor as `seedColor`, used as the anchor for the brand ramp.
- **Fallback_Color**: The hex value `#52525b`.
- **Fallback_Font**: The string `'Inter', sans-serif`.
- **Default_Theme**: The Event_Theme `{ preset: "minimal", mode: "dark", color: "#52525b", extractedPalette: null, fontFamily: "'Inter', sans-serif" }`.
- **Palette_Extractor**: The exported function `extractImagePalette(imagePath: string): Promise<{ seedColor: string; palette: EventThemePalette }>` in `tiket-frontend/lib/color.ts`.
- **Brand_Generator**: The exported pure function `generateBrandTheme(seedHex?: string | null): Record<string, string>` in `tiket-frontend/lib/color.ts`.
- **Brand_Variables**: The CSS custom properties returned by Brand_Generator, made of Stop_Variables and Semantic_Variables.
- **Stop**: One of the eleven ramp positions 5, 10, 20, 30, 40, 50, 60, 70, 80, 90, and 100.
- **Stop_Variables**: For each Stop `N`, the four variables `--brand-N`, `--brand-N-transparent`, `--brand-N-translucent`, and `--brand-N-thick-translucent`.
- **Semantic_Variables**: The eleven variables `--pale-brand`, `--brand-color-high-contrast`, `--brand-color-high-contrast-active`, `--brand-pale-bg-color-high-contrast`, `--brand-color`, `--brand-content-color`, `--brand-bg-color`, `--brand-active-color`, `--brand-active-bg-color`, `--brand-pale-bg-color`, and `--brand-faint-bg-color`.
- **Event_API**: The Fastify event routes, the JSON schemas in `tiket-backend/src/_schemas/event.schema.ts`, and `tiket-backend/src/controllers/event.controller.ts`.
- **Events_Schema**: The Drizzle table definition in `tiket-backend/src/db/schema/events.schema.ts`.
- **Migration**: The new Drizzle SQL migration in `tiket-backend/drizzle/`, generated with `bunx drizzle-kit generate` and hand-edited only to add a backfill UPDATE.
- **Event_Types**: The `Event`, `CreateEventPayload`, and `UpdateEventPayload` types in `tiket-frontend/types/event.ts`.
- **ColorPicker**: The component at `tiket-frontend/components/ColorPicker/index.tsx`.
- **Create_Page**: The page at `tiket-frontend/app/create/page.tsx`.
- **Details_Page**: The page at `tiket-frontend/app/edit/details/page.tsx`.
- **Event_Page**: The public page at `tiket-frontend/app/[eventSlug]/page.tsx`.
- **Registration_Card**: The component at `tiket-frontend/app/[eventSlug]/components/RegistrationCard/index.tsx`.
- **Form_Page**: The page at `tiket-frontend/app/[eventSlug]/form/page.tsx`.
- **Event_Card**: The component at `tiket-frontend/app/home/Components/EventCard/index.tsx`.
- **Cover_Image**: The image set as the event cover on the Create_Page or the Details_Page.
- **Legacy_Transparent_Value**: The string `trnsp`, which the previous `events.color` column could hold.
- **OKLCH_Lightness**: The L channel of the OKLCH color space, from 0 to 1. Where the runtime `chroma-js` build lacks OKLCH, the LCH L channel scaled to the range 0 to 1 is used.

## Requirements

### Requirement 1: Theme storage in the database schema

**User Story:** As a developer, I want the event look stored in one typed `theme` column, so that color, font, and palette stay together.

#### Acceptance Criteria

1. THE Events_Schema SHALL export the interfaces `EventThemeSwatch`, `EventThemePalette`, and `EventTheme` with the fields `EventThemeSwatch { color: string; percentage?: number }`, `EventThemePalette { colors: string[]; vibrant: EventThemeSwatch[]; neutral: EventThemeSwatch[] }`, and `EventTheme { preset: "minimal"; mode: "dark"; color: string; extractedPalette?: EventThemePalette | null; fontFamily: string }`.
2. THE Events_Schema SHALL define on the `events` table a `theme` column of type `jsonb`, typed as `EventTheme`, that is not null and has the Default_Theme as its default.
3. THE Events_Schema SHALL remove the `color` column and the `fontFamily` column from the `events` table.
4. THE Events_Schema SHALL contain no alias, getter, or compatibility field that exposes `color` or `fontFamily` at the top level of an event.

### Requirement 2: Event API accepts and returns theme

**User Story:** As an event organizer, I want the API to read and write my event theme, so that my brand look persists.

#### Acceptance Criteria

1. THE Event_API SHALL define `theme` in its request and response JSON schemas as an object with the properties `preset` (string constant `"minimal"`), `mode` (string constant `"dark"`), `color` (string), `fontFamily` (string), and `extractedPalette` (object or null).
2. THE Event_API SHALL remove `color` and `fontFamily` from every request and response JSON schema in `event.schema.ts` and from `event.controller.ts`.
3. WHEN the Event_API returns an event, THE Event_API SHALL include the stored `theme` object in the response.
4. WHEN a create-event request omits `theme`, THE Event_API SHALL store the Default_Theme for the new event.
5. WHEN a create-event request includes `theme`, THE Event_API SHALL store the submitted `theme` for the new event.
6. WHEN an update-event request includes `theme`, THE Event_API SHALL replace the stored `theme` with the submitted `theme`.
7. WHEN an update-event request omits `theme`, THE Event_API SHALL leave the stored `theme` unchanged.
8. IF a create-event or update-event request includes a `theme` that does not match the JSON schema in acceptance criterion 1, THEN THE Event_API SHALL reject the request with a 400 status code.
9. THE Event_API SHALL keep the request-type definitions in `event.controller.ts` consistent with the JSON schemas in `event.schema.ts`.

### Requirement 3: Drizzle migration with backfill

**User Story:** As a platform operator, I want existing events migrated to the new column without losing their appearance, so that deployed events look the same after the upgrade.

#### Acceptance Criteria

1. THE Migration SHALL be a new file generated by running `bunx drizzle-kit generate` inside `tiket-backend/`.
2. THE Migration SHALL leave every previously applied migration file unmodified.
3. THE Migration SHALL contain, in this order, the statement that adds the `theme` column, one SQL UPDATE statement that backfills `theme` for every existing event, and the statements that drop the `color` and `font_family` columns.
4. WHEN the Migration backfills an event whose `color` is a valid 6-digit hex string, THE Migration SHALL set the Theme_Color of that event to the `color` value.
5. IF the `color` of an event is null, is the Legacy_Transparent_Value, or is not a valid 6-digit hex string, THEN THE Migration SHALL set the Theme_Color of that event to the Fallback_Color.
6. WHEN the Migration backfills an event whose `font_family` is not null, THE Migration SHALL set the Theme_Font of that event to the `font_family` value.
7. IF the `font_family` of an event is null, THEN THE Migration SHALL set the Theme_Font of that event to the Fallback_Font.
8. THE Migration SHALL set `preset` to `"minimal"`, `mode` to `"dark"`, and `extractedPalette` to `null` in the Event_Theme of every backfilled event.

### Requirement 4: Palette extraction

**User Story:** As an event organizer, I want a palette extracted from my cover image, so that my event theme matches my artwork.

#### Acceptance Criteria

1. THE Palette_Extractor SHALL replace `getBackgroundColor`, and `getBackgroundColor` SHALL no longer exist in `tiket-frontend/lib/color.ts`.
2. WHEN Palette_Extractor is called with an image path, THE Palette_Extractor SHALL load the image with `crossOrigin` set to `"anonymous"`.
3. WHEN the image has loaded, THE Palette_Extractor SHALL request up to 8 swatches by calling `getPalette(image, 8)` from `colorthief`.
4. IF `getPalette` returns no swatches, THEN THE Palette_Extractor SHALL use the single color returned by `getColor(image)` as the swatch list.
5. THE Palette_Extractor SHALL classify each swatch as `vibrant` or `neutral` using its OKLCH chroma and OKLCH_Lightness, where a `vibrant` swatch has meaningful chroma and mid-range lightness.
6. THE Palette_Extractor SHALL exclude from `vibrant` any swatch whose hue is close to the hue of a higher-ranked `vibrant` swatch.
7. THE Palette_Extractor SHALL return a `palette` whose `colors` array lists the extracted swatches as hex strings, and whose `vibrant` and `neutral` arrays hold the classified Swatch objects.
8. WHEN the `vibrant` array is not empty, THE Palette_Extractor SHALL return as `seedColor` the top `vibrant` swatch with its OKLCH_Lightness normalized to the lightness of `--brand-50`.
9. WHEN the `vibrant` array is empty, THE Palette_Extractor SHALL return as `seedColor` a clean neutral color derived from the `neutral` swatches.
10. IF the image fails to load or yields no color, THEN THE Palette_Extractor SHALL reject the returned promise.

### Requirement 5: Brand variable generator

**User Story:** As a frontend developer, I want a deterministic brand variable set derived from one seed color, so that every themed surface uses consistent, tasteful colors.

#### Acceptance Criteria

1. THE Brand_Generator SHALL be a pure function that returns identical output for identical input and reads no DOM, network, or global state.
2. IF `seedHex` is null, undefined, or not a valid hex color, THEN THE Brand_Generator SHALL generate the Brand_Variables from the Fallback_Color.
3. THE Brand_Generator SHALL generate an 11-Stop ramp at the Stops 5, 10, 20, 30, 40, 50, 60, 70, 80, 90, and 100, anchored to the hue and chroma of the seed color.
4. THE Brand_Generator SHALL produce a `--brand-N` value for each Stop that has an OKLCH_Lightness strictly lower than the value of the preceding Stop, so lightness decreases monotonically from `--brand-5` to `--brand-100`.
5. THE Brand_Generator SHALL set the OKLCH_Lightness of `--brand-100` to 0.11, `--brand-90` to 0.14, `--brand-80` to 0.19, `--brand-50` to 0.46, and `--brand-5` to 0.97, each within a tolerance of 0.03.
6. THE Brand_Generator SHALL taper chroma at the Stops 5, 10, 80, 90, and 100 so that the chroma of each of those Stops is less than or equal to the chroma of `--brand-50`.
7. THE Brand_Generator SHALL output each `--brand-N` value as a 6-digit hex string.
8. THE Brand_Generator SHALL output for each Stop `N` the variable `--brand-N-transparent` as the `--brand-N` hex followed by the suffix `00`, `--brand-N-translucent` as the `--brand-N` hex followed by `40`, and `--brand-N-thick-translucent` as the `--brand-N` hex followed by `cc`.
9. THE Brand_Generator SHALL output the Semantic_Variables with these values, where `brandN` denotes the `--brand-N` hex: `--pale-brand` as `${brand50}21`, `--brand-color-high-contrast` as `${brand10}`, `--brand-color-high-contrast-active` as `${brand5}`, `--brand-pale-bg-color-high-contrast` as `${brand10}21`, `--brand-color` as `${brand30}`, `--brand-content-color` as `${brand40}`, `--brand-bg-color` as `${brand50}`, `--brand-active-color` as `${brand40}`, `--brand-active-bg-color` as `${brand60}`, `--brand-pale-bg-color` as `${brand40}21`, and `--brand-faint-bg-color` as `${brand40}14`.
10. THE Brand_Generator SHALL return exactly 44 Stop_Variables and 11 Semantic_Variables.
11. WHEN the seed color is monochrome, THE Brand_Generator SHALL produce a ramp that satisfies acceptance criteria 4 and 5.

### Requirement 6: Frontend event types

**User Story:** As a frontend developer, I want the event types to carry `theme`, so that type checking enforces the new shape.

#### Acceptance Criteria

1. THE Event_Types file SHALL export `EventThemeSwatch`, `EventThemePalette`, and `EventTheme` types with the same fields as the interfaces in Requirement 1.
2. THE Event_Types SHALL replace the `color` and `fontFamily` properties of `Event`, `CreateEventPayload`, and `UpdateEventPayload` with a `theme` property of type `EventTheme`.
3. THE Event_Types SHALL contain no `color` or `fontFamily` property at the top level of `Event`, `CreateEventPayload`, or `UpdateEventPayload`.

### Requirement 7: ColorPicker swatches and live preview

**User Story:** As an event organizer, I want to click colors extracted from my cover image and see the page update immediately, so that I can choose a brand color quickly.

#### Acceptance Criteria

1. WHERE the `swatches` prop (an optional `string[]`) is supplied, THE ColorPicker SHALL render one clickable circle for each color in `swatches`.
2. WHEN the organizer clicks a swatch circle, THE ColorPicker SHALL set the selected color to the swatch color and call `onChange` with that color.
3. WHERE the `bgRef` prop is supplied, WHEN the selected color changes, THE ColorPicker SHALL set every Brand_Variable returned by `generateBrandTheme(newColor)` on `bgRef.current.style`.
4. THE ColorPicker SHALL remove the Transparent Background action and every use of `TRANSPARENT_BG`.
5. WHERE the `reset` prop is supplied, THE ColorPicker SHALL render a reset action labeled "Reset to Image Color" that calls `reset`.

### Requirement 8: Theme management on create and edit pages

**User Story:** As an event organizer, I want my cover image to set the theme color automatically and my theme choices saved with the event, so that I do not configure the look by hand.

#### Acceptance Criteria

1. THE Create_Page and THE Details_Page SHALL manage a theme state of the type `EventTheme` with `preset` `"minimal"` and `mode` `"dark"`.
2. THE Create_Page SHALL initialize the theme state to the Default_Theme.
3. WHEN the Details_Page loads an event, THE Details_Page SHALL initialize the theme state from `event.theme`.
4. WHEN the organizer uploads a Cover_Image, THE Create_Page or THE Details_Page SHALL call `extractImagePalette` with the image, set `theme.color` to the returned `seedColor`, and set `theme.extractedPalette` to the returned `palette`.
5. IF `extractImagePalette` rejects, THEN THE Create_Page or THE Details_Page SHALL keep the current `theme.color` and set `theme.extractedPalette` to `null`.
6. WHEN the organizer removes the Cover_Image, THE Create_Page or THE Details_Page SHALL set `theme.extractedPalette` to `null` and keep the current `theme.color`.
7. THE Create_Page and THE Details_Page SHALL pass `theme.extractedPalette?.colors` to the ColorPicker as `swatches`.
8. WHEN the organizer activates the ColorPicker reset action and a Cover_Image is set, THE Create_Page or THE Details_Page SHALL set `theme.color` to the `seedColor` extracted from the Cover_Image.
9. WHEN the organizer activates the ColorPicker reset action and no Cover_Image is set, THE Create_Page or THE Details_Page SHALL set `theme.color` to the Fallback_Color.
10. WHEN the organizer selects a font in the font picker, THE Create_Page or THE Details_Page SHALL set `theme.fontFamily` to the selected font family string.
11. THE Create_Page and THE Details_Page SHALL apply the Brand_Variables from `generateBrandTheme(theme.color)` and the `font-family` from `theme.fontFamily` on the page wrapper element.
12. WHEN the organizer submits the Create_Page or saves the Details_Page, THE Create_Page or THE Details_Page SHALL send the theme state in the `theme` property of the request payload and SHALL omit top-level `color` and `fontFamily` properties.
13. THE Details_Page SHALL remove every use of `TRANSPARENT_BG` and the Legacy_Transparent_Value.

### Requirement 9: Public event page theming (Minimal, Dark)

**User Story:** As an attendee, I want the event page to render in the organizer's brand colors on a deep dark surface, so that the page reflects the event's identity.

#### Acceptance Criteria

1. THE Event_Page and THE Registration_Card SHALL apply the Brand_Variables from `generateBrandTheme(event.theme?.color)` and the `font-family` from `event.theme?.fontFamily` on the root wrapper element.
2. IF `event.theme` is missing or `event.theme.color` is invalid, THEN THE Event_Page SHALL render using the Brand_Variables generated from the Fallback_Color.
3. THE Event_Page SHALL style the page backdrop using `var(--brand-100)` and `var(--brand-90)`.
4. THE Event_Page and THE Registration_Card SHALL style card surfaces as subtle glass using `var(--brand-80-translucent)`.
5. THE Registration_Card SHALL style the primary Register button with `background: var(--brand-bg-color)` and `color: var(--brand-color-high-contrast)`.
6. WHEN the pointer hovers over the Register button, THE Registration_Card SHALL transition the button background to `var(--brand-active-bg-color)`.
7. THE Event_Page SHALL remove every use of `TRANSPARENT_BG` and the Legacy_Transparent_Value.
8. THE `EventPage.module.css` file and THE `RegistrationCard.module.css` file SHALL contain no hardcoded hex or `rgb` color values.
9. THE Event_Page and THE Registration_Card SHALL render the `minimal` preset in `dark` mode and SHALL provide no light-mode styles and no additional presets.
10. THE Registration_Card SHALL keep its existing inline form of presentation and SHALL not render as a Portal modal.

### Requirement 10: Other event consumers

**User Story:** As an event organizer, I want the registration form page and home event cards to keep my event's look, so that the brand is consistent after the column change.

#### Acceptance Criteria

1. THE Form_Page SHALL read the font from `event.theme.fontFamily` in place of `event.fontFamily`.
2. THE Event_Card SHALL read the color from `event.theme.color` in place of `event.color`.
3. THE Form_Page and THE Event_Card SHALL contain no reference to the top-level `event.color` or `event.fontFamily` properties.

### Requirement 11: Default brand fallback tokens

**User Story:** As a frontend developer, I want default `--brand-*` tokens in global CSS, so that themed styles resolve before JavaScript applies a theme.

#### Acceptance Criteria

1. WHERE default `--brand-*` fallback tokens are required by styles in the feature files, THE `tiket-frontend/app/globals.css` file SHALL declare those tokens in `:root` using values derived from the Fallback_Color.
2. THE feature SHALL leave `tiket-frontend/app/globals.css` unmodified WHERE no default fallback tokens are required.

### Requirement 12: Tests and quality gate

**User Story:** As a developer, I want the change covered by tests and the quality gate, so that the migration to `theme` does not cause regressions.

#### Acceptance Criteria

1. THE feature SHALL add the test file `tiket-frontend/lib/__tests__/color.test.ts`.
2. THE `color.test.ts` file SHALL verify that, for each tested seed color, `generateBrandTheme` returns all 44 Stop_Variables and all 11 Semantic_Variables, and that each value is a valid 6-digit or 8-digit hex string.
3. THE `color.test.ts` file SHALL verify that OKLCH_Lightness decreases monotonically from `--brand-5` to `--brand-100` for multiple hues and for a monochrome seed.
4. THE `color.test.ts` file SHALL verify that `generateBrandTheme` returns the Fallback_Color ramp for null, undefined, and invalid input.
5. THE feature SHALL update every existing event test and fixture affected by the `theme` change, including the fixtures in `edit/tickets/__tests__/TicketsPage.test.tsx`, `edit/tickets/__tests__/CouponsPanel.test.tsx`, `edit/emails/__tests__/EmailsPage.test.tsx`, `[eventSlug]/__tests__/SocialLinks.test.tsx`, `[eventSlug]/form/components/RegistrationForm/__tests__/RegistrationForm.test.tsx`, and `edit/details/__tests__/DetailsPage.test.tsx`, so that each fixture uses `theme` in place of `color` and `fontFamily`.
6. WHEN `bun run typecheck`, `bun run lint`, and `bun run test` run from the repository root, THE repository SHALL complete each command with exit code 0.
7. THE feature SHALL contain no `any` or `as any`, SHALL use `import type` for type-only imports, and SHALL use only `bun` and `bunx` for commands.
8. THE feature SHALL leave every existing test and lint rule enabled.

### Requirement 13: Change scope

**User Story:** As a maintainer, I want the change limited to the agreed files, so that the diff stays small and reviewable.

#### Acceptance Criteria

1. THE feature SHALL limit source edits to these backend files: `tiket-backend/src/db/schema/events.schema.ts`, `tiket-backend/src/_schemas/event.schema.ts`, `tiket-backend/src/controllers/event.controller.ts`, and the generated Migration with its Drizzle metadata in `tiket-backend/drizzle/`.
2. THE feature SHALL limit source edits to these frontend files and their CSS modules: `types/event.ts`, `lib/color.ts`, `app/globals.css`, `components/ColorPicker/index.tsx`, `app/create/page.tsx`, `app/edit/details/page.tsx`, `app/[eventSlug]/page.tsx`, and `app/[eventSlug]/components/RegistrationCard/index.tsx`.
3. THE feature SHALL additionally edit `tiket-frontend/app/[eventSlug]/form/page.tsx` and `tiket-frontend/app/home/Components/EventCard/index.tsx` with minimal diffs that swap to `event.theme.color` and `event.theme.fontFamily`.
4. THE feature SHALL add no new package dependencies.
