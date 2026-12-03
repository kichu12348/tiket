# Implementation Plan: Tiket Steering Rules

## Overview

Docs-only change. Create one always-included Kiro steering file at `.kiro/steering/tiket-rules.md` using the planned content from the design, then verify it by inspection, a scope check with git, and one run of the repo quality gate. No source code, tests or existing documents are modified, and no `bun test` files are added.

## Tasks

- [ ] 1. Create the steering file `.kiro/steering/tiket-rules.md`
  - [ ] 1.1 Write front matter and document references
    - Create `.kiro/steering/tiket-rules.md` (create the `.kiro/steering/` directory if missing)
    - First three lines must be exactly `---`, `inclusion: always`, `---`
    - Add title `# Tiket rules` and a one-line intro
    - Add `## Project rules` section containing `#[[file:AGENTS.md]]`
    - Add `## Architecture reference` section with a plain-text, backticked pointer to `CODEBASE_STANDARDS.md` saying to read it only for architecture questions; do not use a `#[[file:...]]` directive for it
    - _Requirements: 1.1, 1.2, 1.3, 2.1, 2.2, 2.3_

  - [ ] 1.2 Write the six-rule core rules summary
    - Add `## Core rules` as a numbered list of exactly six items, using the wording from the design's "Planned content" block
    - 1 Bun only: `bun`, `bunx`; never `npm`, `npx`, `yarn`, `pnpm`, `node`
    - 2 No `any`: no `any`, no `as any`; use interfaces, aliases or generics
    - 3 Type imports: `import type { ... }` or inline `type` modifiers
    - 4 Zero client trust: pricing in integer paise from DB records, capacity and stock via `lockEvent` / `FOR UPDATE`, permissions via `verifyEventPermission`, payment verification via the `PaymentGateway` interface
    - 5 CSS variables only: colors from CSS variables in `app/globals.css`; no hex or rgb in `.module.css`
    - 6 No backwards compatibility: no compatibility shims, deprecated aliases or legacy fallbacks; update call sites directly; applies to Zustand selectors and overrides the `CODEBASE_STANDARDS.md` statement that Zustand slices exposed by selectors must remain backward-compatible (cite the statement by its text, not only by line number)
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 4.1, 4.2_

- [ ] 2. Verify the steering file content
  - [ ] 2.1 Check front matter and file references
    - Confirm the file exists and its first three lines are `---`, `inclusion: always`, `---`
    - Search the file for `#[[file:` and confirm the only hit is `#[[file:AGENTS.md]]`
    - Confirm `CODEBASE_STANDARDS.md` appears only as plain text
    - **Property 1: File directives target only AGENTS.md**
    - **Validates: Requirements 1.1, 1.2, 2.1, 2.2, 2.3**

  - [ ] 2.2 Check six-rule keyword coverage
    - Confirm the `## Core rules` list has exactly six items
    - Check each item against the required-token table in design Property 2 (Bun-only, no `any`, type imports, zero client trust, CSS variables only, no backwards compatibility including Zustand selectors and the `CODEBASE_STANDARDS.md` override)
    - Fix the steering file if any token is missing
    - **Property 2: Core rules summary covers exactly the six rules**
    - **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 4.1, 4.2**

  - [ ] 2.3 Check change scope with git
    - Run `git status --porcelain` and confirm every added or modified path is `.kiro/steering/tiket-rules.md` or under `.kiro/specs/tiket-steering-rules/` (ignore pre-existing unrelated changes, but report them)
    - Run `git diff --stat -- AGENTS.md CODEBASE_STANDARDS.md` and confirm empty output
    - **Property 3: Change stays inside the allowed files**
    - **Validates: Requirements 5.1, 5.2, 5.3**

- [ ] 3. Run the quality gate
  - From the repo root run `bun run typecheck`, `bun run lint` and `bun run test`; all three must exit 0
  - If any command fails for reasons unrelated to this change, report it rather than modifying code
  - _Requirements: 5.3_

## Notes

- Docs-only change: no test files are created and no source code is touched.
- Requirement 1.3 (file loaded in every Kiro session) is confirmed by starting a new Kiro session and checking that `tiket-rules.md` and the embedded `AGENTS.md` appear in context; this is a manual step outside the task list.
- `app/globals.css` keeps the `AGENTS.md` wording; the real path is `tiket-frontend/app/globals.css`.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["2.1", "2.2", "2.3"] },
    { "id": 3, "tasks": ["3"] }
  ]
}
```
