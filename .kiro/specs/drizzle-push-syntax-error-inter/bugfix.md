# Bugfix Requirements Document

## Introduction

`bun db:push` in `tiket-backend` fails with `PostgresError: syntax error at or near "Inter"` (code 42601, position 278). No tables are created, so the database cannot be initialised from the schema.

Root cause: the `events.theme` column is a `jsonb` column whose default is `DEFAULT_EVENT_THEME` (`src/db/schema/events.schema.ts`). That object has `fontFamily: "'Inter', sans-serif"`, which contains single quotes. For non-string defaults on `jsonb` columns, drizzle-kit 0.31.11 builds the SQL default as `'${JSON.stringify(default)}'::jsonb` and does not escape `'`. The generated DDL is:

```sql
"theme" jsonb DEFAULT '{"preset":"minimal",...,"fontFamily":"'Inter', sans-serif"}'::jsonb NOT NULL
```

The `'` before `Inter` closes the SQL string literal early, so PostgreSQL reads `Inter` as a bare token and raises the syntax error.

Evidence:
- Character 278 of the `CREATE TABLE "events" (...)` statement is the `I` of `Inter`. This matches the reported `position: "278"`.
- The same malformed default is in the generated `drizzle/0000_empty_siren.sql` (line 261) and in `drizzle/meta/0000_snapshot.json` (line 2011).
- The `events.theme` default is the only column default in `src/db/schema/*.schema.ts` that is an object or array containing a single quote. All other `jsonb` defaults are `[]`, `{}`, `"[]"` or `"{}"`.
- The "Pulling schema from database..." line is only the last spinner label printed. The failing statement is the `CREATE TABLE "events"` that push applies after the pull and diff.
- The config, the `postgres` driver and the database connection are not at fault. The pull step succeeded (`[✓]`).

The same defect would also break `bun db:migrate`, because it runs the committed `0000_empty_siren.sql` containing the same malformed literal.

## Bug Analysis

### Current Behavior (Defect)

Bug condition: a `jsonb` or `json` column whose non-string default serialises (via `JSON.stringify`) to text containing a single quote, for example `events.theme` with `fontFamily: "'Inter', sans-serif"`.

```pascal
FUNCTION isBugCondition(X)
  INPUT: X of type ColumnDefinition (drizzle pg-core column)
  OUTPUT: boolean

  RETURN X.sqlType IN {"jsonb", "json"}
     AND typeof X.default IS object OR array
     AND "'" IN JSON.stringify(X.default)
END FUNCTION
```

1.1 WHEN `bun db:push` runs against a database where the `events` table does not exist and the `events.theme` default contains a single quote (`fontFamily: "'Inter', sans-serif"`) THEN the system fails with `PostgresError: syntax error at or near "Inter"` (42601) and creates no tables.

1.2 WHEN drizzle-kit serialises an object default for a `jsonb` column that contains a single quote THEN the system emits `'{"...":"'Inter', sans-serif"}'::jsonb` with the quote unescaped, producing an invalid string literal.

1.3 WHEN `bun db:generate` runs with the current schema THEN the system writes the invalid `DEFAULT '...'Inter'...'::jsonb` literal into the migration SQL and the snapshot JSON, so `bun db:migrate` fails with the same syntax error.

### Expected Behavior (Correct)

```pascal
// Property: Fix Checking
FOR ALL X WHERE isBugCondition(X) DO
  sql <- generateDDL'(X)
  ASSERT sql IS valid PostgreSQL
     AND parse(defaultOf(sql)) = X.default   // value round-trips exactly
END FOR
```

2.1 WHEN `bun db:push` runs against an empty database with the `events` table definition THEN the system SHALL create the `events` table and all other tables without a syntax error.

2.2 WHEN the `events.theme` default is serialised into DDL THEN the system SHALL produce a valid `jsonb` literal that decodes to the same `DEFAULT_EVENT_THEME` object, including `fontFamily` equal to `'Inter', sans-serif` with its quotes.

2.3 WHEN `bun db:generate` and `bun db:migrate` run with the fixed schema THEN the system SHALL produce and apply migration SQL and snapshot JSON that contain no unescaped single quote inside the `events.theme` default.

### Unchanged Behavior (Regression Prevention)

```pascal
// Property: Preservation Checking
FOR ALL X WHERE NOT isBugCondition(X) DO
  ASSERT generateDDL(X) = generateDDL'(X)
END FOR
```

3.1 WHEN events are created without a `theme` in the request body THEN the system SHALL CONTINUE TO use `DEFAULT_EVENT_THEME` (`preset: "minimal"`, `mode: "dark"`, `color: "#52525b"`, `extractedPalette: null`, a sans-serif font family) as the theme in `event.controller.ts`.

3.2 WHEN events are created with a `theme` in the request body THEN the system SHALL CONTINUE TO validate it against `eventThemeSchema` (`fontFamily` is a required string) and store it as provided.

3.3 WHEN other `jsonb` columns have defaults of `[]`, `{}`, `"[]"` or `"{}"` THEN the system SHALL CONTINUE TO generate the same DDL as today (`DEFAULT '[]'::jsonb`, `DEFAULT '[]'`, `DEFAULT '{}'`).

3.4 WHEN string, numeric, boolean, enum and `now()` defaults are generated (for example `'offline'`, `'UTC'`, `0`, `400`, `'draft'`) THEN the system SHALL CONTINUE TO generate the same DDL as today.

3.5 WHEN `bun db:push` runs for any schema state that contains no quoted `jsonb` object or array default THEN the system SHALL CONTINUE TO complete successfully using `drizzle.config.ts` as it is (`schema: ./src/db/schema/*.schema.ts`, `dialect: postgresql`, `DATABASE_URL`).

3.6 WHEN the `events` table is exported from `@db/schema` THEN the system SHALL CONTINUE TO expose the same `DEFAULT_EVENT_THEME`, `EventTheme` type and column names to existing consumers.
