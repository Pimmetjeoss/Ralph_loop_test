# Implementation Plan: Bol.com Product Content Upload Pipeline

**Branch**: `002-bol-content-upload` | **Date**: 2026-01-16 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `/specs/002-bol-content-upload/spec.md`

## Summary

Implement a bidirectional sync pipeline for product content from CSV files through Supabase to the Bol.com Retailer API. The system provides CLI commands for bulk CSV import with asset upload to Supabase Storage, content publication to Bol.com's Content API, and status tracking. Key features include EAN validation, automatic retry with exponential backoff, and detailed error reporting.

## Technical Context

**Language/Version**: TypeScript (Node.js LTS >=18.0.0, strict mode)
**Primary Dependencies**: `@supabase/supabase-js` (database & storage), `axios` (HTTP client), `dotenv` (env loading)
**Storage**: Supabase PostgreSQL (product_content, product_assets tables) + Supabase Storage (public bucket for assets)
**Testing**: `vitest` - unit tests for validation/parsing, integration tests for CLI commands
**Target Platform**: Node.js CLI application (Windows/Linux/macOS)
**Project Type**: Single project (extending existing structure from 001-bol-supabase-sync)
**Performance Goals**: Import 100 products in <2 minutes (SC-001), status query <5 seconds (SC-003)
**Constraints**: Respect Bol.com rate limits, max 10MB per asset file
**Scale/Scope**: ~100 products per import batch, single retailer use case

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|-----------|--------|-------|
| **I. Task Granularity & Atomicity** | PASS | Each file modification is a single task; complex operations decomposed |
| **II. Ralph Loop Compatibility** | PASS | All tasks use checkbox format with verification steps |
| **III. Tech Stack & Standards** | PASS | TypeScript, Supabase, axios, vitest - all conform to constitution |
| **IV. Environment & Security** | PASS | All credentials via `.env` (BOL_CLIENT_ID, BOL_CLIENT_SECRET, SUPABASE_URL, SUPABASE_KEY) |
| **V. Output Format** | PASS | Phase-based organization with clear boundaries |

**Additional Checks:**
- Uses Bol.com Retailer API Demo environment: COMPLIANT
- Functional programming preferred: COMPLIANT (stateless service functions)
- No hardcoded credentials: COMPLIANT

## Project Structure

### Documentation (this feature)

```text
specs/002-bol-content-upload/
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 output - completed
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/           # Phase 1 output (OpenAPI specs)
└── tasks.md             # Phase 2 output (/speckit.tasks command)
```

### Source Code (repository root)

```text
src/
├── types/
│   ├── index.ts                    # Re-exports
│   ├── bol.ts                      # Existing Bol.com types
│   └── content.ts                  # NEW: ProductContent, ProductAsset, UploadStatus types
├── services/
│   ├── auth.ts                     # Existing OAuth service
│   ├── bolApi.ts                   # Existing API client (extend for Content API)
│   ├── supabase.ts                 # Existing Supabase client (extend for Storage)
│   ├── contentService.ts           # NEW: Content upload orchestration
│   ├── csvParser.ts                # NEW: CSV parsing & validation
│   └── storageService.ts           # NEW: Supabase Storage operations
├── cli/
│   ├── sync.ts                     # Existing sync command
│   ├── importContent.ts            # NEW: import:content command
│   ├── pushContent.ts              # NEW: push:content command
│   └── statusContent.ts            # NEW: status:content command
└── lib/
    ├── config.ts                   # Existing config
    ├── logger.ts                   # Existing logger
    └── validation.ts               # NEW: EAN validation utilities

tests/
├── unit/
│   ├── csvParser.test.ts           # NEW: CSV parsing tests
│   ├── validation.test.ts          # NEW: EAN validation tests
│   └── contentService.test.ts      # NEW: Content service tests
├── integration/
│   └── contentPipeline.test.ts     # NEW: End-to-end pipeline tests
└── fixtures/
    ├── valid-products.csv          # NEW: Test CSV files
    └── invalid-products.csv        # NEW: Test CSV files
```

**Structure Decision**: Extend existing single-project structure from `001-bol-supabase-sync`. New files are added to existing directories, maintaining consistency and enabling code reuse (auth, config, logger, Supabase client).

## Complexity Tracking

> No constitution violations - no justifications needed.

All design decisions follow the simplest approach:
- Single project structure (no monorepo complexity)
- Native Node.js CSV parsing (no external parser dependency)
- Direct Supabase client calls (no repository pattern)
- Functional service modules (no class-based architecture)
