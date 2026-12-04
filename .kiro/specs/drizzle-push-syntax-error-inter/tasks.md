# Implementation Plan

Runtime rules (AGENTS.md): use only `bun` and `bunx`. No `any` or `as any`. Use `import type` for types. Never edit an applied migration. Never skip or disable tests or lint rules. All DB-free tests live in one file, `tiket-backend/tests/events-theme-default.test.ts`, and use `generateDrizzleJson` and `generateMigration` from `drizzle-kit/api`. `drizzle-kit` is already a backend devDependency, and `fast-check` is not a dependency, so property-style tests loop over fixed case tables.

- [x] 1. Write bug condition exploration test
  - **Property 1: Bug Condition** - events.theme default must be a valid, exact jsonb literal
  - **CRITICAL**: This test MUST FAIL on unfixed code. Failure confirms the bug exists.
  - **DO NOT attempt to fix the test or the code when it fails**
  - **NOTE**: This test encodes the expected behavior. It validates the fix when it passes after implementation.
  - **GOAL**: Surface counterexamples that demonstrate the bug exists
  - **Scoped PBT Approach**: The bug is deterministic, so scope the property to the one failing column, `events.theme` with `DEFAULT_EVENT_THEME` (`fontFamily: "'Inter', sans-serif"`)
  - Create `tiket-backend/tests/events-theme-default.test.ts` with `bun:test`
  - Import the tables from `@db/schema` and build the DDL with `generateDrizzleJson` and `generateMigration` from `drizzle-kit/api` (no database connection). Type the schema argument with real types or an interface, not `any`.
  - Test case 1, events DDL literal: extract the `"theme"` default from the generated `CREATE TABLE "events"` statement. Assert it is a well-formed literal, with the outer `'...'::jsonb` delimiters and every inner `'` doubled.
  - Test case 2, round trip: decode the literal (strip delimiters and `::jsonb`, replace `''` with `'`, `JSON.parse`). Assert it deep-equals `DEFAULT_EVENT_THEME`, including `fontFamily === "'Inter', sans-serif"`.
  - Test case 3, snapshot default: assert `generateDrizzleJson(...)` gives `events.columns.theme.default` with no lone `'` between the delimiters.
  - Test case 4, committed artifacts: read `drizzle/0000_empty_siren.sql` and assert the `"theme"` line has a well-formed literal. This case fails until the in-place patch in task 3.3 (path A) is applied. If path B is taken in task 3.3, update this case to check the new `0001` migration SQL instead, and record that decision in the task notes.
  - Run on UNFIXED code with `bun test tests/events-theme-default.test.ts` from `tiket-backend`
  - **EXPECTED OUTCOME**: Test FAILS (this is correct and proves the bug exists)
  - Document counterexamples (for example, generated default `"fontFamily":"'Inter', sans-serif"` with an odd number of quote characters, or decode throwing a `JSON.parse` error)
  - Mark the task complete when the test is written, run, and the failure is documented
  - _Requirements: 1.1, 1.2, 1.3, 2.1, 2.2, 2.3_

- [x] 2. Write preservation property tests (BEFORE implementing fix)
  - **Property 2: Preservation** - DDL and runtime behavior outside the bug condition are unchanged
  - **IMPORTANT**: Follow observation-first methodology
  - Put these tests in the same file, `tiket-backend/tests/events-theme-default.test.ts`, in a separate `describe` block
  - Observe on UNFIXED code: `generateMigration` output for all `*.schema.ts` tables, with the `events."theme"` line excluded, is line-for-line identical to `drizzle/0000_empty_siren.sql` with its `"theme"` line excluded. Use the committed 0000 SQL as the baseline, so no new fixture file is needed. Its only malformed line is the theme line.
  - Observe: the generated DDL contains `DEFAULT '[]'::jsonb`, `DEFAULT '[]'`, `DEFAULT '{}'`, `DEFAULT 'offline'`, `DEFAULT 'UTC'`, `DEFAULT 0`, `DEFAULT 400` and `DEFAULT 'draft'`
  - Write property-style test, other columns' DDL: for every non-`theme` line of every `CREATE TABLE`, the generated line equals the baseline line
  - Write property-style test, escaping helper: for a fixed table of cases (`""`, `"a"`, `"'"`, `"''"`, `"'Inter', sans-serif"`, `"it's"`, a string with a backslash and a double quote, nested objects, arrays, unicode), build the literal with the same expression as the fix (`'${JSON.stringify(v).replaceAll("'", "''")}'::jsonb`), decode it, and assert the original value returns. This tests the expression, not the schema, so it passes before the fix.
  - Write test, default value: `DEFAULT_EVENT_THEME` deep-equals `{ preset: "minimal", mode: "dark", color: "#52525b", extractedPalette: null, fontFamily: "'Inter', sans-serif" }`
  - Write test, exports: `events.theme.name === "theme"`, and `DEFAULT_EVENT_THEME` and `events` are exported from `@db/schema`
  - Write test, quote balance: no generated `CREATE TABLE` line other than the `"theme"` line has an unbalanced single quote
  - Run tests on UNFIXED code with `bun test tests/events-theme-default.test.ts`
  - **EXPECTED OUTCOME**: Preservation tests PASS (this confirms baseline behavior to preserve). Task 1 tests still fail.
  - Mark the task complete when the tests are written, run, and passing on unfixed code
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_

- [x] 3. Fix for `events.theme` default breaking `bun db:push` with `syntax error at or near "Inter"`
  - [x] 3.1 Implement the fix in `events.schema.ts`
    - File: `tiket-backend/src/db/schema/events.schema.ts`. Read it first and check the existing imports and the real `DEFAULT_EVENT_THEME` and `theme` column code.
    - Add `import { sql } from "drizzle-orm";`
    - Directly after `DEFAULT_EVENT_THEME`, add a non-exported constant:
      ```ts
      const DEFAULT_EVENT_THEME_SQL = sql.raw(
        `'${JSON.stringify(DEFAULT_EVENT_THEME).replaceAll("'", "''")}'::jsonb`,
      );
      ```
    - Change `.default(DEFAULT_EVENT_THEME)` on `events.theme` to `.default(DEFAULT_EVENT_THEME_SQL)`. Keep `.$type<EventTheme>()` and `.notNull()`. No cast and no `any`.
    - Do not change the `DEFAULT_EVENT_THEME` value, `EventTheme`, `event.controller.ts`, `drizzle.config.ts`, JSON schemas or the frontend
    - Run `bun test tests/events-theme-default.test.ts` from `tiket-backend`. Tasks 1 test cases 1 to 3 should now pass. Test case 4 stays red until task 3.3.
    - _Bug_Condition: isBugCondition(X) where X.sqlType IN {"jsonb","json"} AND X.default is an object or array AND "'" IN JSON.stringify(X.default). In this repo only `events.theme` meets it._
    - _Expected_Behavior: generated default is a valid jsonb literal with every `'` doubled, and decoding it gives a value deep-equal to `DEFAULT_EVENT_THEME` (design Property 1)_
    - _Preservation: DDL for all other columns, `DEFAULT_EVENT_THEME` value and use in the controller, and `@db/schema` exports are unchanged (design Property 2)_
    - _Requirements: 2.1, 2.2, 2.3, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_

  - [x] 3.2 USER-CONFIRMED STEP: check whether migration 0000 was ever applied
    - **Needs the user's `DATABASE_URL`. Do not guess, read `.env*` files, or run this against any database without the user giving the connection and confirming the target.** Ask the user (`user_input`, reason `general-question`) which environment databases have ever been used with this repo (local, staging, production), and ask them to run the check or to explicitly authorise running it.
    - Run only this read-only query on each database. Do not run `db:push`, `db:migrate` or any write:
      ```sql
      SELECT * FROM drizzle."__drizzle_migrations";
      ```
    - Expected result: the `drizzle` schema or table is absent, or the table has no row for `0000_empty_siren`. This is the "never applied" path (A).
    - If any database has a row for `0000_empty_siren`, take path B in task 3.3.
    - Record the answer per environment in the task notes before continuing. If the user cannot confirm, stop and ask. Do not default to editing 0000.
    - **Task notes (user answer: "Never applied anywhere")**:
      - local: never applied (per user confirmation)
      - staging: never applied (per user confirmation)
      - production: never applied (per user confirmation)
      - No database was queried and no `.env*` file was read. The answer comes from the user's confirmation only.
      - Decision: path A (patch `0000_empty_siren.sql` and `0000_snapshot.json` in place) applies in task 3.3.
    - _Requirements: 2.3_

  - [x] 3.3 Fix the committed migration artifacts, choosing the path from task 3.2
    - **Path A, 0000 never applied on any database (expected).** Patch in place with the same one-line change in each file:
      - `tiket-backend/drizzle/0000_empty_siren.sql` line 261: replace `"fontFamily":"'Inter', sans-serif"` with `"fontFamily":"''Inter'', sans-serif"`
      - `tiket-backend/drizzle/meta/0000_snapshot.json` line 2011: make the same replacement inside the escaped JSON string
      - Do not change the journal, the migration tag, the snapshot `id` and `prevId`, or any other line
      - Check the patch. Run `bunx --bun drizzle-kit generate --config ./drizzle.config.ts --out <temp dir>` from `tiket-backend` against the fixed schema (no database needed). Diff the temp output against the patched files. The only differences allowed are the snapshot `id` and a journal timestamp. If anything else differs, regenerate instead of hand-patching. Delete the temp dir afterwards and leave no stray files in the repo.
    - **Path B, 0000 was applied on at least one database.** Leave `0000_empty_siren.sql` and `0000_snapshot.json` untouched. Run `bun db:generate` from `tiket-backend` to create `0001_*.sql`, its snapshot and the journal entry. Check that the new SQL contains an `ALTER TABLE "events" ALTER COLUMN "theme" SET DEFAULT ...` with the escaped literal and nothing unrelated. Update task 1 test case 4 to assert on the `0001` SQL.
    - Run `bun test tests/events-theme-default.test.ts` from `tiket-backend`
    - _Bug_Condition: isBugCondition(input) holds for the `events.theme` default recorded in the committed SQL and snapshot_
    - _Expected_Behavior: committed migration SQL and snapshot contain no unescaped single quote in the `events.theme` default (requirement 2.3)_
    - _Preservation: no other line of the migration, snapshot or journal changes; applied migrations are never edited_
    - _Requirements: 1.3, 2.3, 3.3, 3.4_

  - [x] 3.4 Verify bug condition exploration test now passes
    - **Property 1: Expected Behavior** - events.theme default is a valid, exact jsonb literal
    - **IMPORTANT**: Re-run the SAME test from task 1. Do NOT write a new test. The only allowed edit is the path B change to test case 4 described in task 3.3.
    - Run `bun test tests/events-theme-default.test.ts` from `tiket-backend`
    - **EXPECTED OUTCOME**: Test PASSES (confirms the bug is fixed)
    - _Requirements: 2.1, 2.2, 2.3_

  - [x] 3.5 Verify preservation tests still pass
    - **Property 2: Preservation** - DDL and runtime behavior outside the bug condition are unchanged
    - **IMPORTANT**: Re-run the SAME tests from task 2. Do NOT write new tests.
    - Run `bun test tests/events-theme-default.test.ts` from `tiket-backend`
    - **EXPECTED OUTCOME**: Tests PASS (confirms no regressions)
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_

- [x] 4. Checkpoint - Run the quality gate and ensure all tests pass
  - From the repo root, run each command and confirm it exits 0: `bun run typecheck`, `bun run lint`, `bun run test`
  - Fix failures in the code. Never disable or skip tests or lint rules to pass. Do not "fix" `react-hooks/exhaustive-deps`.
  - Optional, only if the user has a local PostgreSQL and confirms the target: run `bun db:push` against an empty database, then insert an `events` row without `theme` and confirm `theme` equals `DEFAULT_EVENT_THEME`. A second push may print a harmless `SET DEFAULT`.
  - Final report per AGENTS.md: files changed, what changed (1 to 3 lines), gate result for all three commands, and anything unsure (including the task 3.2 answers and which path was taken).
  - Ask the user if questions arise.
