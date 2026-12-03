# Requirements Document

## Introduction

This feature adds a Kiro steering file at `.kiro/steering/tiket-rules.md` so every Kiro session in the Tiket monorepo automatically follows the project rules defined in `AGENTS.md` and `CODEBASE_STANDARDS.md`. The steering file auto-includes `AGENTS.md`, points to `CODEBASE_STANDARDS.md` as a read-when-needed reference, and summarizes six core rules: Bun-only runtime, no `any`, `import type` for type imports, zero client trust, CSS variables only, and no backwards compatibility. The no-backwards-compatibility rule overrides the `CODEBASE_STANDARDS.md` statement "Zustand slices exposed by selectors must remain backward-compatible; callers should not break when the internal shape changes." This is a documentation-only change: no source code, tests or existing documents are modified.

## Glossary

- **Steering_File**: The Markdown file at `.kiro/steering/tiket-rules.md` that Kiro loads as session guidance.
- **Front_Matter**: The YAML block delimited by `---` lines at the top of the Steering_File that configures how Kiro includes the file.
- **File_Reference**: The Kiro steering directive `#[[file:<path>]]` that embeds the content of the referenced workspace file into the session context.
- **Core_Rules_Summary**: The section of the Steering_File that lists the six summarized project rules.
- **AGENTS_Doc**: The workspace file `AGENTS.md` at the repository root.
- **Standards_Doc**: The workspace file `CODEBASE_STANDARDS.md` at the repository root.
- **Kiro_Session**: Any agent session that Kiro starts in the Tiket workspace.

## Requirements

### Requirement 1: Always-Included Steering File

**User Story:** As a Tiket developer, I want a steering file that Kiro loads in every session, so that the agent follows project rules without being told each time.

#### Acceptance Criteria

1. THE Steering_File SHALL exist at the path `.kiro/steering/tiket-rules.md` relative to the workspace root.
2. THE Steering_File SHALL begin with a Front_Matter block containing the key-value pair `inclusion: always`.
3. WHEN a Kiro_Session starts in the Tiket workspace, THE Steering_File SHALL be included in the Kiro_Session context.

### Requirement 2: Project Document References

**User Story:** As a Tiket developer, I want the steering file to pull in AGENTS.md automatically and point to CODEBASE_STANDARDS.md, so that the full rules are available without duplicating them.

#### Acceptance Criteria

1. THE Steering_File SHALL contain the File_Reference `#[[file:AGENTS.md]]`.
2. THE Steering_File SHALL reference the Standards_Doc as plain text that instructs the agent to read the Standards_Doc only when a task involves architecture questions.
3. THE Steering_File SHALL reference the Standards_Doc without a File_Reference directive.

### Requirement 3: Core Rules Summary

**User Story:** As a Tiket developer, I want a short summary of the six most important rules, so that the agent sees them up front.

#### Acceptance Criteria

1. THE Core_Rules_Summary SHALL state that only `bun` and `bunx` are used, and that `npm`, `npx`, `yarn`, `pnpm` and `node` are prohibited.
2. THE Core_Rules_Summary SHALL state that `any` and `as any` are prohibited in TypeScript code.
3. THE Core_Rules_Summary SHALL state that type-only imports use `import type` or inline `type` modifiers.
4. THE Core_Rules_Summary SHALL state that the server owns pricing in integer paise from database records, capacity and stock via `lockEvent` or `FOR UPDATE`, permissions via `verifyEventPermission`, and payment verification via the `PaymentGateway` interface.
5. THE Core_Rules_Summary SHALL state that colors come only from CSS variables defined in `app/globals.css` and that hex and rgb values are prohibited in `.module.css` files.
6. THE Core_Rules_Summary SHALL state that changes include no compatibility shims, deprecated aliases or legacy fallbacks, and that call sites are updated directly.
7. THE Core_Rules_Summary SHALL contain exactly the six rules listed in criteria 3.1 through 3.6.

### Requirement 4: Backwards-Compatibility Override

**User Story:** As a Tiket developer, I want the no-backwards-compatibility rule to take precedence over the conflicting standards line, so that the agent does not keep legacy Zustand selectors alive.

#### Acceptance Criteria

1. THE Steering_File SHALL state that the no-backwards-compatibility rule overrides the Standards_Doc statement that Zustand slices exposed by selectors remain backward-compatible.
2. THE Steering_File SHALL state that the no-backwards-compatibility rule applies to Zustand selectors.

### Requirement 5: Documentation-Only Scope

**User Story:** As a Tiket developer, I want this change limited to documentation, so that no code or existing docs are affected.

#### Acceptance Criteria

1. THE change SHALL leave the content of the Standards_Doc unchanged.
2. THE change SHALL leave the content of the AGENTS_Doc unchanged.
3. THE change SHALL limit new or modified files to the Steering_File and the files under `.kiro/specs/tiket-steering-rules/`.
