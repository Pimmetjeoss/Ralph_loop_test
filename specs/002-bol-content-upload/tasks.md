# Tasks: Bol.com Product Content Upload Pipeline

**Input**: Design documents from `/specs/002-bol-content-upload/`
**Prerequisites**: plan.md (required), spec.md (required for user stories), research.md, data-model.md, contracts/

**Tests**: Not explicitly requested in specification - test tasks are excluded unless needed for TDD verification.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- **Single project**: `src/`, `tests/` at repository root (extending 001-bol-supabase-sync structure)

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Project initialization, TypeScript types, and database schema

- [ ] T001 Create content types file with all TypeScript interfaces in src/types/content.ts
- [ ] T002 Update types index file to re-export content types in src/types/index.ts
- [ ] T003 Create database migration for product_content and product_assets tables (run SQL in Supabase)
- [ ] T004 Configure Supabase Storage public bucket 'product-assets' with policies (run SQL in Supabase)
- [ ] T005 Add new npm scripts for CLI commands (import:content, push:content, status:content) in package.json

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core infrastructure that MUST be complete before ANY user story can be implemented

**Critical**: No user story work can begin until this phase is complete

- [ ] T006 Implement EAN validation utilities (8/13 digit validation) in src/lib/validation.ts
- [ ] T007 [P] Create CSV parsing module with row validation in src/services/csvParser.ts
- [ ] T008 [P] Create Supabase Storage service for file uploads in src/services/storageService.ts
- [ ] T009 Extend Supabase client with product_content and product_assets table operations in src/services/supabase.ts
- [ ] T010 Extend Bol.com API client with Content API endpoints in src/services/bolApi.ts

**Checkpoint**: Foundation ready - user story implementation can now begin in parallel

---

## Phase 3: User Story 1 - CSV Product Import (Priority: P1) - MVP

**Goal**: Als retailer wil ik productdata uit een CSV-bestand kunnen importeren naar mijn centrale database zodat ik productinformatie in bulk kan beheren zonder handmatige invoer per product.

**Independent Test**: Import a CSV file and verify all products are correctly stored in the database with their attributes and status "PENDING".

### Implementation for User Story 1

- [ ] T011 [US1] Implement CSV file reading and parsing logic in src/services/csvParser.ts
- [ ] T012 [US1] Add required column validation (ean, name, description, image_front) in src/services/csvParser.ts
- [ ] T013 [US1] Add optional column handling (weight, weight_unit, extra images) in src/services/csvParser.ts
- [ ] T014 [US1] Implement row-level validation with error collection in src/services/csvParser.ts
- [ ] T015 [US1] Create product content upsert function (handle duplicates by EAN) in src/services/supabase.ts
- [ ] T016 [US1] Create import:content CLI command entry point in src/cli/importContent.ts
- [ ] T017 [US1] Implement CSV validation feedback (row count, errors, skipped) in src/cli/importContent.ts
- [ ] T018 [US1] Implement database save with progress feedback in src/cli/importContent.ts
- [ ] T019 [US1] Add error handling for edge cases (empty CSV, headers only, missing columns) in src/cli/importContent.ts

**Checkpoint**: User Story 1 complete - CSV import works independently, products saved with PENDING status

---

## Phase 4: User Story 2 - Asset Upload (Priority: P1)

**Goal**: Als retailer wil ik dat bij het importeren van producten de bijbehorende asset-bestanden automatisch worden geüpload naar cloud storage zodat ze via publieke URLs beschikbaar zijn.

**Independent Test**: Import a CSV with asset paths and verify files are in Supabase Storage with public URLs generated.

**Dependency**: US1 (CSV parsing) - can be implemented immediately after US1 or integrated into US1 flow

### Implementation for User Story 2

- [ ] T020 [US2] Implement local file existence validation in src/services/storageService.ts
- [ ] T021 [US2] Implement file size validation (max 10MB) in src/services/storageService.ts
- [ ] T022 [US2] Implement file type detection (IMAGE, PDF, VIDEO URL) in src/services/storageService.ts
- [ ] T023 [US2] Implement single file upload to Supabase Storage in src/services/storageService.ts
- [ ] T024 [US2] Implement public URL generation after upload in src/services/storageService.ts
- [ ] T025 [US2] Create product asset record insert function in src/services/supabase.ts
- [ ] T026 [US2] Implement asset label mapping (image_front -> FRONT, etc.) in src/services/storageService.ts
- [ ] T027 [US2] Integrate asset upload into import flow in src/cli/importContent.ts
- [ ] T028 [US2] Add asset upload progress feedback in src/cli/importContent.ts
- [ ] T029 [US2] Handle missing file errors gracefully (skip product with error message) in src/cli/importContent.ts

**Checkpoint**: User Story 2 complete - Assets uploaded to storage with public URLs, linked to products

---

## Phase 5: User Story 3 - Content Publication to Bol.com (Priority: P2)

**Goal**: Als retailer wil ik met één commando alle producten met status "PENDING" kunnen publiceren naar Bol.com zodat ik controle heb over het moment waarop mijn productcontent live gaat.

**Independent Test**: Publish products with PENDING status and verify Bol.com API is called correctly, status updates to UPLOADING/UPLOADED.

**Dependency**: US1 + US2 (products must be imported with assets before publishing)

### Implementation for User Story 3

- [ ] T030 [US3] Create content service orchestration module in src/services/contentService.ts
- [ ] T031 [US3] Implement product content to Bol.com API payload transformation in src/services/contentService.ts
- [ ] T032 [US3] Implement POST /content/products API call in src/services/bolApi.ts
- [ ] T033 [US3] Implement status update to UPLOADING before API call in src/services/contentService.ts
- [ ] T034 [US3] Implement process ID storage from API response in src/services/contentService.ts
- [ ] T035 [US3] Implement status update to UPLOADED on success in src/services/contentService.ts
- [ ] T036 [US3] Implement error capture and FAILED status on API error in src/services/contentService.ts
- [ ] T037 [US3] Create push:content CLI command entry point in src/cli/pushContent.ts
- [ ] T038 [US3] Implement PENDING product query and filtering in src/cli/pushContent.ts
- [ ] T039 [US3] Add publication progress feedback in src/cli/pushContent.ts

**Checkpoint**: User Story 3 complete - Products can be published to Bol.com with tracking IDs

---

## Phase 6: User Story 4 - Status Overview (Priority: P2)

**Goal**: Als retailer wil ik per product kunnen zien wat de upload-status is (PENDING, UPLOADING, UPLOADED, FAILED) inclusief eventuele foutmeldingen zodat ik weet welke producten aandacht nodig hebben.

**Independent Test**: Create products in different statuses and verify status command shows correct grouping and error messages.

**Dependency**: US1 (products must exist in database)

### Implementation for User Story 4

- [ ] T040 [US4] Implement status summary query (count by status) in src/services/supabase.ts
- [ ] T041 [US4] Implement product listing by status with error messages in src/services/supabase.ts
- [ ] T042 [US4] Create status:content CLI command entry point in src/cli/statusContent.ts
- [ ] T043 [US4] Implement status summary table output in src/cli/statusContent.ts
- [ ] T044 [US4] Implement recent activity listing in src/cli/statusContent.ts
- [ ] T045 [US4] Add --status filter option for FAILED/PENDING/etc filtering in src/cli/statusContent.ts
- [ ] T046 [US4] Implement error message display for FAILED products in src/cli/statusContent.ts

**Checkpoint**: User Story 4 complete - Retailers can view status overview and troubleshoot failures

---

## Phase 7: User Story 5 - Automatic Retry (Priority: P3)

**Goal**: Als retailer wil ik dat gefaalde uploads automatisch worden herhaald (maximaal 3 pogingen) zodat tijdelijke fouten geen handmatige interventie vereisen.

**Independent Test**: Simulate temporary failures and verify system retries up to 3 times with exponential backoff.

**Dependency**: US3 (publication mechanism must exist)

### Implementation for User Story 5

- [ ] T047 [US5] Implement error classification (temporary vs permanent) in src/services/contentService.ts
- [ ] T048 [US5] Implement retry counter increment and max retry check in src/services/contentService.ts
- [ ] T049 [US5] Implement exponential backoff delay calculation in src/services/contentService.ts
- [ ] T050 [US5] Implement retry logic with delay in publication flow in src/services/contentService.ts
- [ ] T051 [US5] Update FAILED status with "Max retries exceeded" message in src/services/contentService.ts
- [ ] T052 [US5] Integrate existing withRateLimitHandling utility for 429 responses in src/services/bolApi.ts
- [ ] T053 [US5] Add retry progress feedback in CLI output in src/cli/pushContent.ts

**Checkpoint**: User Story 5 complete - Temporary failures are automatically retried

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Improvements that affect multiple user stories

- [ ] T054 [P] Add comprehensive logging throughout all services in src/services/*.ts
- [ ] T055 [P] Add input validation for CLI arguments in src/cli/*.ts
- [ ] T056 Verify all edge cases from spec.md work correctly (run manual testing)
- [ ] T057 Run quickstart.md validation - execute complete import-to-publish flow
- [ ] T058 Verify performance goals: 100 products in <2 minutes, status query <5 seconds

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies - can start immediately
- **Foundational (Phase 2)**: Depends on Phase 1 completion - BLOCKS all user stories
- **User Stories (Phase 3-7)**: All depend on Foundational phase completion
  - US1 + US2 can proceed together (P1 priority, tightly coupled)
  - US3 depends on US1 + US2 completion
  - US4 depends on US1 completion (only needs products in database)
  - US5 depends on US3 completion (needs publication mechanism)
- **Polish (Phase 8)**: Depends on all desired user stories being complete

### User Story Dependencies

```
           ┌──────────────────┐
           │  Setup (Phase 1) │
           └────────┬─────────┘
                    │
           ┌────────▼─────────┐
           │ Foundational (2) │
           └────────┬─────────┘
                    │
        ┌───────────┼───────────┐
        │           │           │
┌───────▼───────┐   │   ┌───────▼───────┐
│ US1: CSV (P1) │   │   │ US4: Status   │
└───────┬───────┘   │   │     (P2)      │
        │           │   └───────────────┘
┌───────▼───────┐   │
│ US2: Asset    │   │
│     (P1)      │   │
└───────┬───────┘   │
        │           │
┌───────▼───────┐   │
│ US3: Publish  │   │
│     (P2)      │   │
└───────┬───────┘   │
        │           │
┌───────▼───────┐   │
│ US5: Retry    │   │
│     (P3)      │   │
└───────────────┘   │
```

### Within Each User Story

- Models/Types before services
- Services before CLI commands
- Core implementation before integration
- Story complete before moving to next priority

### Parallel Opportunities

**Phase 2 (Foundational)**:
- T007 (csvParser) and T008 (storageService) can run in parallel

**Phase 3-4 (US1 + US2)**:
- These stories are tightly coupled (import includes asset upload)
- Implement sequentially or integrate closely

**Phase 5-6 (US3 + US4)**:
- US4 (status) only needs products in database (from US1)
- US4 can start as soon as US1 is complete
- US3 requires US1 + US2 complete

**Phase 8 (Polish)**:
- T054 and T055 can run in parallel

---

## Parallel Example: Foundational Phase

```bash
# Launch foundational services together:
Task: T007 "Create CSV parsing module with row validation in src/services/csvParser.ts"
Task: T008 "Create Supabase Storage service for file uploads in src/services/storageService.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 + 2 Only)

1. Complete Phase 1: Setup (types, database, npm scripts)
2. Complete Phase 2: Foundational (validation, parsing, storage, API extensions)
3. Complete Phase 3: User Story 1 (CSV import)
4. Complete Phase 4: User Story 2 (Asset upload)
5. **STOP and VALIDATE**: Test import with assets independently
6. Deploy/demo if ready - retailers can import and store products

### Incremental Delivery

1. Setup + Foundational → Foundation ready
2. Add US1 + US2 → Test independently → Demo (MVP - import works!)
3. Add US3 → Test independently → Demo (products publish to Bol.com!)
4. Add US4 → Test independently → Demo (status visibility!)
5. Add US5 → Test independently → Demo (resilient retries!)
6. Each story adds value without breaking previous stories

### Suggested MVP Scope

**MVP = Phase 1 + Phase 2 + User Story 1 + User Story 2**

This delivers:
- CSV product import with validation
- Asset upload to cloud storage
- Products stored in database with PENDING status
- Foundation ready for publication in next increment

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- Each user story should be independently completable and testable
- Commit after each task or logical group
- Stop at any checkpoint to validate story independently
- Existing code from 001-bol-supabase-sync can be reused (auth, config, logger, supabase client)
