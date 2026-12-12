import { beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { generateDrizzleJson, generateMigration } from "drizzle-kit/api";
import * as schema from "../src/db/schema";
import { DEFAULT_EVENT_THEME } from "../src/db/schema";

/**
 * Bug condition exploration for the `events.theme` default.
 *
 * drizzle-kit renders object defaults on jsonb columns as
 * `'${JSON.stringify(default)}'::jsonb` without escaping `'`, so
 * `fontFamily: "'Inter', sans-serif"` closes the SQL literal early.
 * These tests encode the expected (fixed) behavior and fail on unfixed code.
 *
 * No database connection is used.
 *
 * **Validates: Requirements 1.1, 1.2, 1.3, 2.1, 2.2, 2.3**
 */

const JSONB_SUFFIX = "'::jsonb";

/** Matches the `"theme"` column line and captures its DEFAULT literal. */
const THEME_LINE_PATTERN =
  /"theme"\s+jsonb\s+DEFAULT\s+(.*?)(?:\s+NOT NULL)?,?\s*$/;

/** A jsonb literal is well formed when it is `'...'::jsonb` and every inner `'` is doubled. */
function isWellFormedJsonbLiteral(literal: string): boolean {
  if (!literal.startsWith("'") || !literal.endsWith(JSONB_SUFFIX)) return false;
  const inner = literal.slice(1, literal.length - JSONB_SUFFIX.length);
  return !inner.replaceAll("''", "").includes("'");
}

/**
 * Decodes the literal the way PostgreSQL reads it: a lone `'` ends the string,
 * so a malformed literal is rejected. Then strips delimiters and `::jsonb`,
 * un-doubles quotes, and parses the JSON text.
 */
function decodeJsonbLiteral(literal: string): unknown {
  if (!isWellFormedJsonbLiteral(literal)) {
    throw new Error(
      `Malformed jsonb literal (unescaped single quote): ${literal}`,
    );
  }
  const inner = literal.slice(1, literal.length - JSONB_SUFFIX.length);
  return JSON.parse(inner.replaceAll("''", "'"));
}

function extractThemeLiteral(sqlText: string): string {
  const line = sqlText.split("\n").find((l) => /"theme"\s+jsonb/.test(l));
  if (line === undefined) throw new Error('No "theme" jsonb line found in SQL');
  const match = THEME_LINE_PATTERN.exec(line);
  const literal = match?.[1];
  if (literal === undefined) {
    throw new Error(`Could not extract theme DEFAULT from line: ${line}`);
  }
  return literal;
}

function extractEventsCreateTable(statements: string[]): string {
  const statement = statements.find((s) => s.includes('CREATE TABLE "events"'));
  if (statement === undefined)
    throw new Error('No CREATE TABLE "events" statement generated');
  return statement;
}

describe("events.theme default (bug condition exploration)", () => {
  let eventsSql = "";
  let snapshotThemeDefault: unknown;

  beforeAll(async () => {
    const empty = generateDrizzleJson({});
    const current = generateDrizzleJson(schema);
    const statements = await generateMigration(empty, current);
    eventsSql = extractEventsCreateTable(statements);
    snapshotThemeDefault =
      current.tables["public.events"]?.columns["theme"]?.default;
  });

  test("1. generated DDL default literal for events.theme is well formed", () => {
    const literal = extractThemeLiteral(eventsSql);
    expect(isWellFormedJsonbLiteral(literal)).toBe(true);
  });

  test("2. decoded DDL default round-trips to DEFAULT_EVENT_THEME", () => {
    const literal = extractThemeLiteral(eventsSql);
    const decoded = decodeJsonbLiteral(literal);
    expect(decoded).toEqual(DEFAULT_EVENT_THEME);
    expect(DEFAULT_EVENT_THEME.fontFamily).toBe("'Inter', sans-serif");
  });

  test("3. snapshot default for events.theme has no lone single quote", () => {
    expect(typeof snapshotThemeDefault).toBe("string");
    expect(isWellFormedJsonbLiteral(String(snapshotThemeDefault))).toBe(true);
  });

  test("4. committed 0000 migration SQL theme line is well formed", async () => {
    const path = join(import.meta.dir, "..", "drizzle", "0000_empty_siren.sql");
    const sqlText = await Bun.file(path).text();
    const literal = extractThemeLiteral(sqlText);
    expect(isWellFormedJsonbLiteral(literal)).toBe(true);
  });
});

/**
 * Preservation properties: DDL and runtime behavior outside the bug condition
 * must not change. These pass on unfixed code and must keep passing after the fix.
 *
 * The committed 0000 migration is the baseline. Its only malformed line is the
 * `"theme"` line, so every other line must match the generated DDL.
 *
 * **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6**
 */

const STATEMENT_BREAKPOINT = /-->\s*statement-breakpoint/;

const isThemeLine = (line: string): boolean => /"theme"\s+jsonb/.test(line);

/**
 * Columns added or dropped by migrations after 0000 (0001_host_invitations,
 * 0002_round_post, 0005_event_driven_work). The 0000 baseline predates them, so
 * they are excluded from the comparison on both sides.
 */
const isAddedAfterBaselineLine = (line: string): boolean =>
  /"(show_creator_as_host|is_public|display_title|gateway_fee_bps|next_reconcile_at|reconcile_attempts|version|profile|sessions|config|encrypted_config|rendered_body|body_id|vars|provider_id|priority|run_after|attempts)"/.test(
    line,
  );

/**
 * `order_items` is skipped on both sides: 0003 added `gateway_fee_paise` and
 * redefined its `order_item_amounts` CHECK, so it no longer matches 0000.
 * The `field_type` enum is skipped on both sides: 0004 added the `checkbox` value.
 * `domain_events` is skipped on both sides: 0005 dropped it, and the 0005
 * `order_next_reconcile` index has no counterpart in 0000.
 */
const isAddedAfterBaselineStatement = (statement: string): boolean =>
  statement.includes("event_host_invitations") ||
  statement.includes("domain_events") ||
  statement.includes('INDEX "order_next_reconcile"') ||
  statement.includes("email_bodies") ||
  statement.includes('INDEX "delivery_jobs_ready_idx"') ||
  statement.includes('CREATE TABLE "order_items"') ||
  statement.includes('CREATE TYPE "public"."field_type"');

function normalizeStatement(statement: string): string {
  return statement.trim().replace(/;$/, "");
}

function withoutThemeLine(statement: string): string {
  return statement
    .split("\n")
    .filter((line) => !isThemeLine(line) && !isAddedAfterBaselineLine(line))
    .join("\n");
}

/** Same expression the fix uses to build the escaped jsonb literal. */
function buildEscapedJsonbLiteral(value: unknown): string {
  return `'${JSON.stringify(value).replaceAll("'", "''")}'::jsonb`;
}

/** Counts single quotes; a well-balanced line has an even number (`''` counts as two). */
function hasBalancedSingleQuotes(line: string): boolean {
  return (line.match(/'/g)?.length ?? 0) % 2 === 0;
}

describe("events.theme default (preservation)", () => {
  let generated: string[] = [];
  let baseline: string[] = [];

  beforeAll(async () => {
    const empty = generateDrizzleJson({});
    const current = generateDrizzleJson(schema);
    generated = (await generateMigration(empty, current)).map(
      normalizeStatement,
    );

    const path = join(import.meta.dir, "..", "drizzle", "0000_empty_siren.sql");
    const sqlText = await Bun.file(path).text();
    baseline = sqlText
      .split(STATEMENT_BREAKPOINT)
      .map(normalizeStatement)
      .filter((s) => s.length > 0);
  });

  test("1. every non-theme line of the generated DDL equals the committed 0000 baseline", () => {
    // drizzle-kit orders statements differently from the committed file, so match by first line.
    const byKey = (statements: string[]): Map<string, string> =>
      new Map(
        statements.map((s) => {
          const stripped = withoutThemeLine(s);
          return [stripped.split("\n")[0] ?? "", stripped];
        }),
      );
    const comparable = generated.filter(
      (statement) => !isAddedAfterBaselineStatement(statement),
    );
    const generatedByKey = byKey(comparable);
    const baselineComparable = baseline.filter(
      (statement) => !isAddedAfterBaselineStatement(statement),
    );
    const baselineByKey = byKey(baselineComparable);
    expect(generatedByKey.size).toBe(comparable.length);
    expect(baselineByKey.size).toBe(baselineComparable.length);
    expect([...generatedByKey.keys()].sort()).toEqual(
      [...baselineByKey.keys()].sort(),
    );
    for (const [key, statement] of generatedByKey) {
      expect(statement).toBe(baselineByKey.get(key) ?? "");
    }
  });

  test("2. generated DDL keeps the existing non-theme defaults", () => {
    const ddl = generated.join("\n");
    const expectedDefaults = [
      "DEFAULT '[]'::jsonb",
      "DEFAULT '[]'",
      "DEFAULT '{}'",
      "DEFAULT 'offline'",
      "DEFAULT 'UTC'",
      "DEFAULT 0",
      "DEFAULT 400",
      "DEFAULT 'draft'",
    ];
    for (const fragment of expectedDefaults) {
      expect(ddl).toContain(fragment);
    }
  });

  test("3. escaped jsonb literal round-trips over a fixed case table", () => {
    const cases: unknown[] = [
      "",
      "a",
      "'",
      "''",
      "'Inter', sans-serif",
      "it's",
      'back\\slash and "double" quote',
      [],
      {},
      [1, "two", null, true],
      { a: { b: ["x", "'y'"], c: null } },
      { fontFamily: "'Inter', sans-serif", color: "#52525b" },
      { unicode: "héllo ✓ 日本語 😀", quote: "d'artagnan" },
    ];
    for (const value of cases) {
      const literal = buildEscapedJsonbLiteral(value);
      expect(isWellFormedJsonbLiteral(literal)).toBe(true);
      expect(decodeJsonbLiteral(literal)).toEqual(value);
    }
  });

  test("4. DEFAULT_EVENT_THEME keeps its exact value", () => {
    expect(DEFAULT_EVENT_THEME).toEqual({
      preset: "minimal",
      mode: "dark",
      color: "#52525b",
      extractedPalette: null,
      fontFamily: "'Inter', sans-serif",
    });
  });

  test("5. @db/schema still exports events, its theme column and DEFAULT_EVENT_THEME", () => {
    expect(schema.events.theme.name).toBe("theme");
    expect(schema.events).toBeDefined();
    expect(schema.DEFAULT_EVENT_THEME).toBe(DEFAULT_EVENT_THEME);
  });

  test("6. no CREATE TABLE line other than the theme line has an unbalanced single quote", () => {
    const createTables = generated.filter((s) => s.startsWith("CREATE TABLE"));
    expect(createTables.length).toBeGreaterThan(0);
    for (const statement of createTables) {
      for (const line of statement.split("\n")) {
        if (isThemeLine(line)) continue;
        expect(hasBalancedSingleQuotes(line)).toBe(true);
      }
    }
  });
});
