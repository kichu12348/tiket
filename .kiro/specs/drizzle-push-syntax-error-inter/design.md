# drizzle-push-syntax-error-inter Bugfix Design

## Overview

`bun db:push` in `tiket-backend` fails with `PostgresError: syntax error at or near "Inter"` because the `events.theme` column default is rendered as invalid SQL. The default is the object `DEFAULT_EVENT_THEME` (`src/db/schema/events.schema.ts`), whose `fontFamily` is `"'Inter', sans-serif"`. For object defaults on `jsonb` columns, drizzle-kit 0.31.11 emits `'${JSON.stringify(default)}'::jsonb` (`node_modules/drizzle-kit/bin.cjs`, around line 17029) and does not escape `'`. The first `'` in `'Inter'` ends the SQL string literal early.

Fix approach: keep `DEFAULT_EVENT_THEME` unchanged and give the `theme` column a `sql.raw` default built from it, with single quotes doubled (`'` becomes `''`). drizzle-kit passes `SQL` defaults through verbatim (`sqlToStr`, same file, line 17022), so the generated DDL becomes a valid literal that decodes to the exact same object.

The two committed artifacts that contain the malformed literal (`drizzle/0000_empty_siren.sql` line 261 and `drizzle/meta/0000_snapshot.json` line 2011) were never applied and are patched in place. See "Handling the existing 0000 migration".

### Options considered

| Option | Diff size | Keeps value `'Inter', sans-serif` | Keeps DB-level default | Verdict |
|---|---|---|---|---|
| A. Change `fontFamily` to `Inter, sans-serif` (no quotes) | 1 line | No | Yes | Rejected |
| B. `sql.raw` default with escaped quotes, derived from `DEFAULT_EVENT_THEME` | ~3 lines | Yes | Yes | **Chosen** |
| C. Drop DB default, use `.$defaultFn(() => DEFAULT_EVENT_THEME)` | 1 line | Yes | No | Rejected |

- **A** is the smallest edit, but it changes the stored value. The frontend `FontPicker` (`tiket-frontend/components/FontPicker/index.tsx`) and the `app/create/page.tsx` fallback match fonts by the exact string `'Inter', sans-serif`. The default theme would stop matching the "Inter" option in the picker. It also contradicts requirement 2.2 (value must round-trip exactly) and 3.1. It would also be a workaround that reintroduces the bug for any future default containing a quote.
- **C** removes the drizzle-kit problem entirely, but only inserts made through drizzle-orm get the default. Raw SQL inserts, seeds and manual inserts would hit a `NOT NULL` violation. It also changes the DDL for `events.theme`, which requirement 2.2 and 2.3 expect to remain a valid `jsonb` default. Option C is the fallback if `sql.raw` is ever found to misbehave with drizzle-kit.
- **B** keeps the DB default, keeps the value, and keeps one source of truth (`DEFAULT_EVENT_THEME`). It was prototyped against the real schema in a temporary directory with `drizzle-kit generate` (drizzle-kit 0.31.11, no database needed). The generated line was:

  ```sql
  "theme" jsonb DEFAULT '{"preset":"minimal","mode":"dark","color":"#52525b","extractedPalette":null,"fontFamily":"''Inter'', sans-serif"}'::jsonb NOT NULL,
  ```

  The temporary directory was removed and no repository files were changed by the prototype.

## Glossary

- **Bug_Condition (C)**: A `json` or `jsonb` column whose object or array default serialises (via `JSON.stringify`) to text containing a single quote. In this repo only `events.theme` meets it.
- **Property (P)**: The generated DDL default is a valid PostgreSQL `jsonb` literal and `JSON.parse` of its decoded text equals the original default object.
- **Preservation**: Behavior for every column and input outside C: generated DDL for other columns, `DEFAULT_EVENT_THEME` usage in the controller, request validation, and exports from `@db/schema`.
- **`DEFAULT_EVENT_THEME`**: Exported constant in `src/db/schema/events.schema.ts`. Used as the column default and in `event.controller.ts` (`theme: body.theme ?? DEFAULT_EVENT_THEME`, line 127).
- **`events.theme`**: The `jsonb("theme")` column, typed `EventTheme`, `notNull`.
- **`sql.raw`**: drizzle-orm helper that emits a string as raw SQL. drizzle-kit prints `SQL` defaults as-is.
- **`DEFAULT_EVENT_THEME_SQL`**: New module-level constant (not exported) holding the escaped `jsonb` literal as a `sql.raw` value.

## Bug Details

### Bug Condition

The bug manifests whenever drizzle-kit generates DDL for a `json` or `jsonb` column with an object or array default whose JSON text contains `'`. drizzle-kit wraps the text in single quotes without escaping, so the literal terminates at the first inner quote. PostgreSQL then reads the following token (`Inter`) as SQL and fails at that position.

**Formal Specification:**
```
FUNCTION isBugCondition(X)
  INPUT: X of type ColumnDefinition (drizzle pg-core column)
  OUTPUT: boolean

  RETURN X.sqlType IN {"jsonb", "json"}
         AND (typeof X.default IS object OR Array.isArray(X.default))
         AND "'" IN JSON.stringify(X.default)
END FUNCTION
```

### Examples

- `events.theme` with `DEFAULT_EVENT_THEME`: expected `DEFAULT '{"...","fontFamily":"''Inter'', sans-serif"}'::jsonb`; actual `DEFAULT '{"...","fontFamily":"'Inter', sans-serif"}'::jsonb`, which fails with `syntax error at or near "Inter"` (42601, position 278 of `CREATE TABLE "events"`).
- `bun db:generate` writes the same invalid text into `drizzle/0000_empty_siren.sql` (line 261) and `drizzle/meta/0000_snapshot.json` (line 2011), so `bun db:migrate` fails identically.
- `customInsightsConfig` (`.default([])`): JSON text `[]` has no quote, so C is false. DDL stays `DEFAULT '[]'::jsonb`.
- Edge case: a theme with a value containing a backslash or `"`. `JSON.stringify` escapes these as JSON escapes, and PostgreSQL treats backslash as a normal character in standard strings (`standard_conforming_strings = on`, the default), so only `'` needs escaping.

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- Events created without a `theme` still get `DEFAULT_EVENT_THEME` in `event.controller.ts` (requirement 3.1).
- Events created with a `theme` are validated by `eventThemeSchema` and stored as provided (3.2).
- Other `jsonb` defaults (`[]`, `{}`, `"[]"`, `"{}"`) generate the same DDL (3.3).
- String, numeric, boolean, enum and `now()` defaults generate the same DDL (3.4).
- `drizzle.config.ts` is not touched, and `bun db:push` still works for schemas with no quoted object default (3.5).
- `@db/schema` still exports `DEFAULT_EVENT_THEME`, `EventTheme` and the same column names (3.6). The `theme` column keeps its select/insert types: `EventTheme`, optional on insert.

**Scope:**
All columns for which `isBugCondition` is false are unaffected. This includes:
- Every column in the other schema files under `src/db/schema/`.
- Every other column in `events.schema.ts`.
- Runtime reads and writes through drizzle-orm. The DB default only applies when an insert omits `theme`, and it now decodes to the same object as before.

## Hypothesized Root Cause

The root cause is confirmed by reading drizzle-kit source and by the prototype above. The candidates considered:

1. **Unescaped object default in drizzle-kit (confirmed)**: `bin.cjs` ~17029 builds ``'${JSON.stringify(column.default)}'::jsonb`` while string defaults go through `escapeSingleQuotes` (~17026). The object branch has no equivalent.
   - Position 278 of the `CREATE TABLE "events"` statement is the `I` of `Inter`.
   - The `SQL` branch (~17022) is not escaped by drizzle-kit either, so it is the caller's responsibility to supply a valid literal.

2. **Schema value contains quotes (contributing)**: `DEFAULT_EVENT_THEME.fontFamily` is `"'Inter', sans-serif"`. This is valid CSS and is what the frontend expects, so it should not change.

3. **Driver or config problem (ruled out)**: the pull step of `db:push` succeeded, and `drizzle.config.ts` is correct.

4. **Other quoted object defaults (ruled out)**: no other column default in `src/db/schema/*.schema.ts` is an object or array containing `'`.

## Correctness Properties

Property 1: Bug Condition - theme default is a valid, exact jsonb literal

_For any_ column definition where the bug condition holds (isBugCondition returns true), the fixed schema SHALL generate a DDL default that is a valid PostgreSQL `jsonb` literal, where every `'` in the JSON text is doubled, and decoding it (strip the outer quotes and `::jsonb`, replace `''` with `'`, then `JSON.parse`) SHALL equal the original default value exactly, including `fontFamily` equal to `'Inter', sans-serif`. As a result `bun db:push`, `bun db:generate` and `bun db:migrate` complete without a syntax error.

**Validates: Requirements 2.1, 2.2, 2.3**

Property 2: Preservation - everything outside the bug condition is unchanged

_For any_ column definition where the bug condition does NOT hold (isBugCondition returns false), the fixed schema SHALL generate the same DDL as the original schema. Runtime behavior is also unchanged: `DEFAULT_EVENT_THEME` has the same value, is still exported, and is still applied by `event.controller.ts` when no `theme` is supplied; client-supplied themes are still validated and stored as provided.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6**

## Fix Implementation

### Changes Required

**File**: `tiket-backend/src/db/schema/events.schema.ts`

**Specific Changes**:
1. **Import `sql`**: add `import { sql } from "drizzle-orm";`. `drizzle-orm` is already a dependency and `pg-core` is imported from the same package.

2. **Add the escaped literal**: directly after `DEFAULT_EVENT_THEME`, add a non-exported constant:
   ```ts
   const DEFAULT_EVENT_THEME_SQL = sql.raw(
     `'${JSON.stringify(DEFAULT_EVENT_THEME).replaceAll("'", "''")}'::jsonb`,
   );
   ```
   This derives from `DEFAULT_EVENT_THEME`, so there is no second copy of the value to keep in sync.

3. **Use it as the column default**: change `.default(DEFAULT_EVENT_THEME)` to `.default(DEFAULT_EVENT_THEME_SQL)`. `.default()` accepts `T | SQL`, so no cast and no `any` are needed. The `.$type<EventTheme>()` typing and `.notNull()` stay.

No other source file changes. `DEFAULT_EVENT_THEME` value, `EventTheme`, the controller, JSON schemas and the frontend are untouched. `jsonb` key order in the generated literal follows `JSON.stringify` order, the same as today.

### Handling the existing 0000 migration

`AGENTS.md` says never to edit applied migrations, so first establish whether `0000_empty_siren` was applied.

Evidence that it was not applied:
- The only statement that creates `events` is the invalid one on line 261. `drizzle-kit migrate` runs the migration in a transaction, so a failure leaves no tables and no row in `drizzle.__drizzle_migrations`.
- `db:push` does not use the migrations table, and it failed on this same statement, so it created nothing.
- Nothing in `.github/workflows/deploy-backend.yml` or `tiket-backend/Dockerfile` runs `migrate` or `push`.
- `drizzle/` contains only `0000_empty_siren.sql`, one journal entry and one snapshot.

Because the SQL cannot have succeeded as written, it cannot have been applied anywhere unless someone hand-edited it elsewhere. Still, the implementer must confirm this with a read-only check before editing: `SELECT * FROM drizzle."__drizzle_migrations"` on each environment database that has been used with this repo. The expected result is that the table is absent or empty. The check was not run during design because it needs the user's `DATABASE_URL`.

**If not applied (expected)**: patch the two artifacts in place, with the exact same one-line change.
- `drizzle/0000_empty_siren.sql` line 261: replace `"fontFamily":"'Inter', sans-serif"` with `"fontFamily":"''Inter'', sans-serif"`.
- `drizzle/meta/0000_snapshot.json` line 2011: make the same replacement inside the escaped JSON string.
- Do not change the journal, migration tag, snapshot `id`/`prevId`, or any other line. This avoids renaming `0000_empty_siren` and keeps the diff to two lines.
- Check the patch by running `bun db:generate` against the fixed schema with a temporary `out` directory and diffing. The only differences from the patched files must be the snapshot `id`, and (if present) the journal timestamp. If anything else differs, regenerate instead.

**If it turns out to be applied** (some environment has a row for `0000_empty_siren`): leave `0000` and its snapshot untouched, and run `bun db:generate` to produce `0001`. Drizzle-kit would diff the recorded default against the new schema and emit an `ALTER COLUMN "theme" SET DEFAULT ...` with the escaped literal. This is not expected to be needed.

## Testing Strategy

### Validation Approach

First surface the failure on the unfixed code, then confirm the fix and preservation. Tests use `bun test` in `tiket-backend/tests/`, following the existing files there (for example `forms-jsonb.test.ts`). They need no database. `fast-check` is not a dependency, so the property-style tests loop over a fixed table of generated cases instead of adding a library.

### Exploratory Bug Condition Checking

**Goal**: Show the bug on the unfixed code and confirm the root cause (unescaped object default) before changing the schema.

**Test Plan**: Build the DDL from the schema with `generateDrizzleJson` and `generateMigration` from `drizzle-kit/api` (both are exported, no DB connection), and render the `events.theme` default. Run on the unfixed schema first.

**Test Cases**:
1. **Events DDL literal**: generate the migration SQL from the `@db/schema` exports, extract the `"theme"` default, and assert the default literal is well formed (its quote count outside `''` pairs is exactly the two delimiters). Will fail on unfixed code.
2. **Round trip**: decode the extracted literal and assert it deep-equals `DEFAULT_EVENT_THEME`. Will fail on unfixed code (decoding throws or yields a different value).
3. **Snapshot default**: assert `generateDrizzleJson(...)` gives `events.columns.theme.default` containing no lone `'` between the delimiters. Will fail on unfixed code.
4. **Committed artifacts**: read `drizzle/0000_empty_siren.sql` and assert the `"theme"` line has a well-formed literal. Will fail until the in-place patch is applied.

**Expected Counterexamples**:
- Generated default contains `"'Inter', sans-serif"` with an odd number of quote characters.
- Possible causes: unescaped quotes in the drizzle-kit object-default branch (confirmed); a different drizzle-kit version changing behavior.

### Fix Checking

**Goal**: For every input where the bug condition holds, the fixed schema produces a valid literal that round-trips.

**Pseudocode:**
```
FOR ALL X WHERE isBugCondition(X) DO
  sql <- generateDDL'(X)
  lit <- extractDefault(sql)
  ASSERT isValidJsonbLiteral(lit)            // outer quotes, every inner ' doubled
  ASSERT JSON.parse(decode(lit)) = X.default // decode: strip delimiters and ::jsonb, '' -> '
END FOR
```

### Preservation Checking

**Goal**: For every input outside the bug condition, the fixed schema produces the same output.

**Pseudocode:**
```
FOR ALL X WHERE NOT isBugCondition(X) DO
  ASSERT generateDDL(X) = generateDDL'(X)
END FOR
```

**Testing Approach**: Property-style checks are suited here because the input space (column defaults) is broad and the fix must not leak outside `events.theme`.

**Test Plan**: Before editing the schema, capture the current `generateMigration` output with `events.theme` excluded (or compare all lines except the `"theme"` line) and record it as the baseline. After the fix, assert every other line is identical.

**Test Cases**:
1. **Other columns' DDL**: all lines of the generated `CREATE TABLE` statements except the `events."theme"` line equal the baseline, including `DEFAULT '[]'::jsonb`, `DEFAULT '[]'`, `DEFAULT '{}'`, `DEFAULT 'offline'`, `DEFAULT 'UTC'`, `DEFAULT 0`, `DEFAULT 400`, `DEFAULT 'draft'`.
2. **Default value**: `DEFAULT_EVENT_THEME` deep-equals the literal in the spec (`preset: "minimal"`, `mode: "dark"`, `color: "#52525b"`, `extractedPalette: null`, `fontFamily: "'Inter', sans-serif"`).
3. **Exports and types**: `events.theme.name === "theme"`, `DEFAULT_EVENT_THEME` and `events` are still exported from `@db/schema`, and the file typechecks with `bun run typecheck`.

### Unit Tests

- Escaping helper behavior: for strings such as `""`, `"a"`, `"'"`, `"''"`, `"'Inter', sans-serif"`, `"it's"`, and one with a backslash and a double quote, build the literal with the same expression as the fix, decode it, and assert the original value returns.
- The `events.theme` column default is an `SQL` instance and renders (via `PgDialect.sqlToQuery`) to the escaped literal.
- `DEFAULT_EVENT_THEME` is unchanged and still contains the unescaped `'Inter', sans-serif`.

### Property-Based Tests

- Over a table of JSON-serialisable defaults (with and without `'`, nested objects, arrays, unicode), the escaped literal decodes to the original value.
- Over every `*.schema.ts` table, columns other than `events.theme` produce identical DDL before and after the fix.

### Integration Tests

- Generate the full migration SQL from the fixed schema and check it parses as balanced quotes line by line (no `CREATE TABLE` line has an unbalanced single quote).
- If a local PostgreSQL is available (the existing integration tests such as `commerce.integration.test.ts` already assume one), run `bun db:push` against an empty database, assert it exits 0, then insert an event row without `theme` and assert `theme` equals `DEFAULT_EVENT_THEME`. Run `bun db:push` a second time and confirm it exits 0. PostgreSQL normalises `jsonb` key order and spacing, so a second push may print a harmless `SET DEFAULT` statement.
- Run the quality gate from the repo root: `bun run typecheck`, `bun run lint`, `bun run test`.

## Risks and open items

- The "was 0000 applied" check needs a read-only query against each real database. If any environment shows a row for it, switch to the `0001` path above.
- drizzle-kit compares the introspected default (jsonb output, reordered keys) with the schema's `SQL` text, so repeated `db:push` runs may show a redundant `SET DEFAULT`. This is harmless and idempotent, and the same would apply to any object default. It is verified by the integration test.
- A future drizzle-kit release may add escaping for object defaults. If so, `sql.raw` with manual escaping still works because `SQL` defaults are passed through unchanged. The option can then be reverted to the plain object default.
