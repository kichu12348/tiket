# Design Document

## Overview

This change adds one Markdown file, `.kiro/steering/tiket-rules.md`, that Kiro loads into every session in the Tiket workspace. The file does three things:

1. Embeds `AGENTS.md` in full through the `#[[file:AGENTS.md]]` directive, so the authoritative rules travel with every session without being copied.
2. Points to `CODEBASE_STANDARDS.md` in plain text as a reference to read only for architecture questions. It is not embedded, which keeps session context small and matches the "deep references, read only when needed" guidance in `AGENTS.md`.
3. Repeats six core rules in a short list so they sit at the top of the context: Bun-only, no `any`, `import type`, zero client trust, CSS variables only, and no backwards compatibility.

The no-backwards-compatibility rule explicitly overrides the `CODEBASE_STANDARDS.md` statement in the "L — Liskov Substitution" section: "Zustand slices exposed by selectors must remain backward-compatible; callers should not break when the internal shape changes." `CODEBASE_STANDARDS.md` and `AGENTS.md` are not edited.

No source code, tests, build configuration or dependencies change.

## Architecture

```mermaid
flowchart LR
    S[Kiro session start] --> T[".kiro/steering/tiket-rules.md<br/>inclusion: always"]
    T -->|"#[[file:AGENTS.md]]"| A[AGENTS.md<br/>embedded in context]
    T -->|plain-text pointer| C[CODEBASE_STANDARDS.md<br/>read on demand]
    T --> R[Core rules summary<br/>6 items]
    R -->|overrides Zustand selector<br/>backward-compat statement| C
```

Precedence inside a session:

- `AGENTS.md` says workspace rules take precedence and that conflicts should be raised. The steering file does not change that.
- For the one known conflict (Zustand selector backward compatibility), the steering file states the resolution up front: no backwards compatibility wins over `CODEBASE_STANDARDS.md`.

## Components and Interfaces

### Steering file: `.kiro/steering/tiket-rules.md`

Structure, top to bottom:

| Section | Purpose | Requirements |
| --- | --- | --- |
| Front matter (`---` / `inclusion: always` / `---`) | Tells Kiro to load the file in every session | 1.1, 1.2, 1.3 |
| Title and one-line intro | Says what the file is | — |
| "Project rules" with `#[[file:AGENTS.md]]` | Embeds the full rules | 2.1 |
| "Architecture reference" pointer | Plain-text pointer to `CODEBASE_STANDARDS.md`, read only for architecture questions | 2.2, 2.3 |
| "Core rules" numbered list of six items | Summary of the most important rules | 3.1–3.7 |
| Override note inside rule 6 | States the override of the Zustand selector line | 4.1, 4.2 |

### Planned content

The implementation should write this content (wording may be tightened, but every required token must remain):

```markdown
---
inclusion: always
---

# Tiket rules

Always-on guidance for Kiro sessions in this repo.

## Project rules

#[[file:AGENTS.md]]

## Architecture reference

For architecture questions only, read `CODEBASE_STANDARDS.md` at the repo root. Do not read it for other tasks.

## Core rules

1. **Bun only.** Use `bun` and `bunx`. Never use `npm`, `npx`, `yarn`, `pnpm` or `node`.
2. **No `any`.** No `any` and no `as any`. Define interfaces, aliases or generics instead.
3. **Type imports.** Import types with `import type { ... }` or inline `type` modifiers.
4. **Zero client trust.** The server owns pricing (integer paise from DB records, never client totals), capacity and stock (`lockEvent` / `FOR UPDATE`), permissions (`verifyEventPermission`) and payment verification (the `PaymentGateway` interface).
5. **CSS variables only.** Colors come only from CSS variables in `app/globals.css`. No hex or rgb values in `.module.css` files.
6. **No backwards compatibility.** Do not add compatibility shims, deprecated aliases or legacy fallbacks. Update call sites directly. This applies to Zustand selectors too, and overrides the `CODEBASE_STANDARDS.md` statement that Zustand slices exposed by selectors must remain backward-compatible.
```

Notes on the content:

- `app/globals.css` is written as in `AGENTS.md`; the real path is `tiket-frontend/app/globals.css`. Keeping the `AGENTS.md` wording avoids two names for one file.
- The override cites the statement by its text, not only by line number, so it stays correct if `CODEBASE_STANDARDS.md` lines shift.
- The pointer to `CODEBASE_STANDARDS.md` uses backticks, never `#[[file:...]]`, so Kiro does not embed it.

## Data Models

No data models. The only structured data is the YAML front matter:

```yaml
inclusion: always
```

## Error Handling

| Risk | Effect | Mitigation |
| --- | --- | --- |
| Front matter missing or malformed | Kiro may not load the file every session | Front matter is the first three lines; checked during verification |
| `AGENTS.md` moved or renamed | `#[[file:AGENTS.md]]` resolves to nothing | Path is relative to the workspace root, where `AGENTS.md` lives today; out of scope to guard further |
| `CODEBASE_STANDARDS.md` line numbers shift | A line-number-only override would point at the wrong line | Override quotes the statement's text instead of relying on a line number |
| Summary drifts from `AGENTS.md` | Conflicting guidance | Summary wording mirrors `AGENTS.md`; `AGENTS.md` stays the full source |
| Accidental `#[[file:CODEBASE_STANDARDS.md]]` | Large doc embedded in every session | Property 1 check |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

This is a single static document, so these properties are checked once by inspection (or a one-off text search), not by property-based tests. Property reflection merged 2.1 and 2.3 into one directive property, 3.1–3.7 and 4.1–4.2 into one rule-coverage property, and 5.1–5.3 into one scope property.

### Property 1: File directives target only AGENTS.md

For any `#[[file:...]]` directive in the Steering_File, the target is `AGENTS.md`, and at least one such directive exists.

**Validates: Requirements 2.1, 2.3**

### Property 2: Core rules summary covers exactly the six rules

For any rule in the required set {Bun-only, no `any`, `import type`, zero client trust, CSS variables only, no backwards compatibility}, the Core_Rules_Summary contains exactly one list item for it, and that item contains all of the rule's required tokens:

| Rule | Required tokens |
| --- | --- |
| Bun-only | `bun`, `bunx`, `npm`, `npx`, `yarn`, `pnpm`, `node` |
| No `any` | `any`, `as any` |
| Type imports | `import type`, `type` modifiers |
| Zero client trust | integer paise, `lockEvent`, `FOR UPDATE`, `verifyEventPermission`, `PaymentGateway` |
| CSS variables only | CSS variables, `app/globals.css`, hex, rgb, `.module.css` |
| No backwards compatibility | shims, deprecated aliases, legacy fallbacks, call sites, Zustand selectors, `CODEBASE_STANDARDS.md`, override |

The summary contains no other list items, so its item count is 6.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 4.1, 4.2**

### Property 3: Change stays inside the allowed files

For any path reported as added or modified by `git status --porcelain` for this change, the path is `.kiro/steering/tiket-rules.md` or lies under `.kiro/specs/tiket-steering-rules/`. In particular `AGENTS.md` and `CODEBASE_STANDARDS.md` show no diff.

**Validates: Requirements 5.1, 5.2, 5.3**

## Testing Strategy

The user asked for a docs-only change with no code or tests, so no `bun test` files are added. Verification is manual:

- **Smoke (1.1, 1.2):** the file exists and its first three lines are `---`, `inclusion: always`, `---`.
- **Integration (1.3):** start a new Kiro session in the workspace and confirm `tiket-rules.md` and the embedded `AGENTS.md` content appear in context.
- **Content review (2.2, Properties 1 and 2):** read the file and check each row of the Property 2 token table; search for `#[[file:` and confirm the only hit is `AGENTS.md`.
- **Scope (Property 3):** run `git status --porcelain` and `git diff --stat -- AGENTS.md CODEBASE_STANDARDS.md`.

The repo quality gate (`bun run typecheck`, `bun run lint`, `bun run test`) is unaffected by a Markdown file under `.kiro/`, but should still be run once to confirm nothing else changed.
