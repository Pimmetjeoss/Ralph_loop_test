<!--
===============================================================================
SYNC IMPACT REPORT
===============================================================================
Version Change: 0.0.0 → 1.0.0 (MAJOR - initial constitution ratification)

Modified Principles:
  - N/A (initial version)

Added Sections:
  - Core Principles (5 total):
    1. Task Granularity & Atomicity
    2. Ralph Loop Compatibility
    3. Tech Stack & Standards
    4. Environment & Security
    5. Output Format
  - Technology Constraints
  - Development Workflow
  - Governance

Removed Sections:
  - N/A (initial version)

Templates Requiring Updates:
  - .specify/templates/plan-template.md: ✅ Compatible (Constitution Check section
    aligns with principles)
  - .specify/templates/spec-template.md: ✅ Compatible (no conflicts)
  - .specify/templates/tasks-template.md: ✅ Compatible (checkbox format and phase
    grouping align with Ralph Loop Compatibility and Output Format principles)

Follow-up TODOs:
  - None
===============================================================================
-->

# Bol.com Retailer Integration Constitution

## Core Principles

### I. Task Granularity & Atomicity

Tasks MUST follow atomic operation principles to ensure clarity and traceability:

- **One File, One Task**: Creating or modifying a specific file MUST be a single task.
- **Atomic Operations**: Complex logic (e.g., "Sync Orders") MUST be decomposed into:
  1. Define Types/Interfaces
  2. Create Mock Data/Fixtures
  3. Implement API Fetch function
  4. Implement Database Insert function
  5. Integration logic
- **No Ambiguity**: Every task MUST explicitly state which file is being modified
  (e.g., `src/services/bolService.ts`).

**Rationale**: Atomic tasks enable parallel development, simplify code review, and
provide clear rollback boundaries when issues arise.

### II. Ralph Loop Compatibility

All task specifications MUST be compatible with automated task execution loops:

- **Checkbox Format**: All tasks MUST use the `- [ ] Task description` format.
- **Sequential Logic**: Tasks MUST be ordered logically with dependencies
  (e.g., package installation) preceding implementation.
- **Verification Steps**: Every implementation task MUST have a corresponding
  verification step (e.g., "Run test X" or "Execute script Y").

**Rationale**: Consistent formatting enables tooling integration and automated
progress tracking. Verification steps ensure quality gates are enforced.

### III. Tech Stack & Standards

The project adheres to these technology standards:

- **Language**: TypeScript (Node.js runtime environment)
- **Database**: Supabase (using `supabase-js` client library)
- **API Style**: Functional programming preferred; use `axios` or native `fetch`
  for Bol.com API calls
- **Testing**: Use `vitest` or standalone verification scripts; tests MUST verify
  against Bol.com DEMO environment static responses

**Rationale**: Consistent technology choices reduce cognitive load and ensure all
team members can contribute effectively to any part of the codebase.

### IV. Environment & Security

Security and configuration MUST follow these non-negotiable rules:

- **No Hardcoding**: Credentials MUST NEVER be hardcoded. All secrets MUST be
  loaded from environment variables via `.env`:
  - `BOL_CLIENT_ID`
  - `BOL_CLIENT_SECRET`
  - `SUPABASE_URL`
  - `SUPABASE_KEY`
- **Demo Mode Acknowledgment**: The project uses the Bol.com Retailer API Demo
  environment, which is stateless and requires specific test IDs for requests.

**Rationale**: Proper secret management prevents credential leaks and enables
secure deployment across environments.

### V. Output Format

Task documentation MUST follow structured output requirements:

- **Phase Grouping**: The output `tasks.md` (renamed to `PRD.md` for production)
  MUST be organized by Phases.
- **Clear Boundaries**: Each phase MUST have a defined purpose and completion
  checkpoint.

**Rationale**: Phase-based organization enables incremental delivery and provides
natural stopping points for review and validation.

## Technology Constraints

The following constraints apply to all development work:

| Constraint | Specification |
|------------|---------------|
| Runtime | Node.js (LTS version) |
| Language | TypeScript (strict mode) |
| Database Client | `@supabase/supabase-js` |
| HTTP Client | `axios` or native `fetch` |
| Test Framework | `vitest` |
| API Environment | Bol.com Retailer API (DEMO) |

## Development Workflow

All development work MUST follow this workflow:

1. **Task Definition**: Define atomic tasks with explicit file paths
2. **Dependency Check**: Ensure prerequisites are complete before starting
3. **Implementation**: Execute task according to specification
4. **Verification**: Run corresponding test or verification script
5. **Documentation**: Update relevant documentation if needed

## Governance

This constitution establishes the authoritative rules for project development:

- **Supremacy**: This constitution supersedes conflicting practices or preferences
- **Amendments**: Changes require documentation, rationale, and version increment
- **Compliance**: All PRs and code reviews MUST verify adherence to these principles
- **Complexity Justification**: Any deviation from simplicity MUST be documented
  with clear rationale

**Version**: 1.0.0 | **Ratified**: 2025-01-13 | **Last Amended**: 2025-01-13
