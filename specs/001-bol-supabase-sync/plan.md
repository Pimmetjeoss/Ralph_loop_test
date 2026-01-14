# Implementation Plan: Bol.com Retailer API to Supabase Sync

**Branch**: `001-bol-supabase-sync` | **Date**: 2025-01-13 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `/specs/001-bol-supabase-sync/spec.md`

**Note**: This template is filled in by the `/speckit.plan` command. See `.specify/templates/commands/plan.md` for the execution workflow.

## Summary

Backend integration that synchronizes Orders and Offers from Bol.com Retailer API (Demo Environment) to a Supabase database. Uses TypeScript with OAuth2 client credentials authentication, implements upsert logic for idempotent syncs, and provides a single CLI entry point for orchestration.

## Technical Context

**Language/Version**: TypeScript (Node.js LTS, strict mode)
**Primary Dependencies**: `@supabase/supabase-js`, `axios` (HTTP client), `dotenv` (env loading)
**Storage**: Supabase (PostgreSQL) - tables: `bol_orders`, `bol_offers`
**Testing**: `vitest` - tests against Bol.com Demo environment static responses
**Target Platform**: Node.js CLI (local execution or CI/CD)
**Project Type**: Single project (CLI backend service)
**Performance Goals**: Full sync cycle < 30 seconds (per SC-005), auth token retrieval < 5 seconds
**Constraints**: Must handle OAuth token expiration mid-sync, respect Bol.com rate limits, graceful degradation on API errors
**Scale/Scope**: Demo environment with known test IDs (6 orders, 1 offer), production-ready patterns for future scaling

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

### Pre-Phase 0 Gate Evaluation

| Principle | Status | Notes |
|-----------|--------|-------|
| I. Task Granularity & Atomicity | ✅ PASS | Plan will decompose into atomic file-based tasks |
| II. Ralph Loop Compatibility | ✅ PASS | Tasks will use checkbox format with verification steps |
| III. Tech Stack & Standards | ✅ PASS | TypeScript, Supabase, axios/fetch, vitest - all aligned |
| IV. Environment & Security | ✅ PASS | All credentials via env vars (BOL_CLIENT_ID, BOL_CLIENT_SECRET, SUPABASE_URL, SUPABASE_KEY) |
| V. Output Format | ✅ PASS | Tasks will be phase-grouped with clear boundaries |

**Gate Result**: ✅ PASSED - Proceed to Phase 0

## Project Structure

### Documentation (this feature)

```text
specs/001-bol-supabase-sync/
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 output (/speckit.plan command)
├── data-model.md        # Phase 1 output (/speckit.plan command)
├── quickstart.md        # Phase 1 output (/speckit.plan command)
├── contracts/           # Phase 1 output (/speckit.plan command)
└── tasks.md             # Phase 2 output (/speckit.tasks command - NOT created by /speckit.plan)
```

### Source Code (repository root)

```text
src/
├── types/
│   ├── bol.ts           # Bol.com API response types (Order, Offer, AuthToken)
│   └── index.ts         # Type exports
├── services/
│   ├── auth.ts          # OAuth2 authentication with token caching
│   ├── bolApi.ts        # Bol.com API client (orders, offers endpoints)
│   └── supabase.ts      # Supabase client and upsert operations
├── cli/
│   └── sync.ts          # Main entry point - orchestrates full sync
└── lib/
    ├── config.ts        # Environment variable loading and validation
    └── logger.ts        # Structured logging utility

tests/
├── unit/
│   ├── auth.test.ts     # Token caching, expiration logic
│   └── config.test.ts   # Env validation tests
├── integration/
│   ├── bolApi.test.ts   # Live calls to Demo API
│   └── supabase.test.ts # Database operations
└── e2e/
    └── sync.test.ts     # Full sync cycle test
```

**Structure Decision**: Single project structure selected. This is a backend CLI service with no frontend component. The `src/` directory follows a service-oriented architecture with clear separation between types, services, and the CLI entry point.

### Post-Phase 1 Gate Evaluation

| Principle | Status | Evidence |
|-----------|--------|----------|
| I. Task Granularity & Atomicity | ✅ PASS | Source structure defines 8 atomic files (types/bol.ts, types/index.ts, services/auth.ts, services/bolApi.ts, services/supabase.ts, cli/sync.ts, lib/config.ts, lib/logger.ts) |
| II. Ralph Loop Compatibility | ✅ PASS | Design supports checkbox-based task decomposition; each file = one task |
| III. Tech Stack & Standards | ✅ PASS | Uses TypeScript, @supabase/supabase-js, axios, vitest per constitution |
| IV. Environment & Security | ✅ PASS | data-model.md confirms no hardcoded credentials; env vars: BOL_CLIENT_ID, BOL_CLIENT_SECRET, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY |
| V. Output Format | ✅ PASS | research.md, data-model.md, contracts/, quickstart.md all generated with clear structure |

**Gate Result**: ✅ PASSED - Ready for Phase 2 (task generation via `/speckit.tasks`)

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

No violations. All design decisions align with constitution principles.
