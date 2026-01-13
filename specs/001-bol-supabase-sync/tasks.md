# Tasks: Bol.com Retailer API to Supabase Sync

**Input**: Design documents from `/specs/001-bol-supabase-sync/`
**Prerequisites**: plan.md (required), spec.md (required), research.md, data-model.md, contracts/

**Tests**: Not explicitly requested in spec - test tasks are excluded.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3, US4)
- Include exact file paths in descriptions

## Path Conventions

- **Single project**: `src/`, `tests/` at repository root (per plan.md)

---

## Phase 1: Setup (Project Initialization)

**Purpose**: Initialize TypeScript project with required dependencies and configuration

- [x] T001 Create project directory structure per plan.md (`src/types/`, `src/services/`, `src/cli/`, `src/lib/`, `tests/`)
- [x] T002 Initialize npm project with `package.json` (name: "bol-supabase-sync", type: "module")
- [x] T003 [P] Install production dependencies: `@supabase/supabase-js`, `axios`, `dotenv`
- [x] T004 [P] Install dev dependencies: `typescript`, `vitest`, `@types/node`
- [x] T005 [P] Create `tsconfig.json` with strict mode, ES2022 target, Node16 module resolution
- [x] T006 [P] Create `.env.example` template with required env vars (BOL_CLIENT_ID, BOL_CLIENT_SECRET, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
- [x] T007 Add npm scripts to `package.json`: "sync", "build", "test", "typecheck", "lint"

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core infrastructure that MUST be complete before ANY user story can be implemented

**CRITICAL**: No user story work can begin until this phase is complete

- [x] T008 Create environment config loader with validation in `src/lib/config.ts`
- [x] T009 [P] Create structured logger utility in `src/lib/logger.ts`
- [x] T010 [P] Create type exports barrel file in `src/types/index.ts`
- [x] T011 Create Bol.com API types (AuthToken, Order, OrderItem, Offer, BundlePrice, Stock, etc.) in `src/types/bol.ts`
- [x] T012 Create Supabase client initialization in `src/services/supabase.ts` (client setup only, no upsert methods yet)

**Checkpoint**: Foundation ready - user story implementation can now begin

---

## Phase 3: User Story 1 - Authenticate with Bol.com API (Priority: P1)

**Goal**: System authenticates with Bol.com using OAuth2 client credentials and caches tokens

**Independent Test**: Request token from `https://login.bol.com/token` and verify valid Bearer token is returned

### Implementation for User Story 1

- [x] T013 [US1] Implement OAuth2 client credentials authentication in `src/services/auth.ts`:
  - POST to `https://login.bol.com/token` with Basic Auth header
  - Parse token response (access_token, expires_in)
  - Convert expires_in to absolute expiresAt timestamp
- [x] T014 [US1] Add in-memory token caching with expiration check in `src/services/auth.ts`:
  - Cache token in singleton
  - Check if cached token is valid (not expired with 60s buffer)
  - Reuse valid token, request new only when expired
- [x] T015 [US1] Add single-flight pattern for concurrent token requests in `src/services/auth.ts`:
  - Prevent multiple simultaneous refresh requests
  - Queue concurrent callers to wait for single refresh
- [x] T016 [US1] Add error handling for auth failures in `src/services/auth.ts`:
  - Handle 401/403 (invalid credentials) - halt with clear error
  - Handle 5xx with exponential backoff (max 3 retries)
  - Log all auth attempts

**Checkpoint**: Authentication module fully functional - can obtain and cache valid Bearer tokens

---

## Phase 4: User Story 2 - Fetch and Store Orders (Priority: P2)

**Goal**: Fetch order data from Bol.com Demo API and store in Supabase `bol_orders` table

**Independent Test**: Call orders endpoint with test Order ID `1042823870`, receive data, verify persisted to `bol_orders`

### Implementation for User Story 2

- [x] T017 [US2] Create Bol.com API client base in `src/services/bolApi.ts`:
  - Configure axios instance with base URL `https://api.bol.com/retailer-demo/`
  - Set required headers: Accept, Content-Type (application/vnd.retailer.v10+json)
  - Add Bearer token injection from auth service
- [x] T018 [US2] Implement `getOrder(orderId)` method in `src/services/bolApi.ts`:
  - GET `/orders/{orderId}` endpoint
  - Parse response to Order type
  - Handle 404 (order not found) gracefully
- [x] T019 [US2] Implement rate limit handling in `src/services/bolApi.ts`:
  - Detect 429 status and parse Retry-After header
  - Wait and retry after specified duration
  - Log rate limit events
- [x] T020 [US2] Add upsert method for orders in `src/services/supabase.ts`:
  - `upsertOrder(order)` method
  - Transform API response to database schema (order_id, order_placed_at, order_items, etc.)
  - Use onConflict: 'order_id' for upsert behavior
- [x] T021 [US2] Implement `fetchAndStoreOrders()` in `src/services/bolApi.ts`:
  - Fetch all test Order IDs (1042823870, 1043965710, 1042831430, 1043946570, A4K8290LP0, B3K8290LP0)
  - Upsert each order to Supabase
  - Continue on individual order errors, log failures
  - Return count of successfully synced orders

**Checkpoint**: Orders sync fully functional - can fetch demo orders and persist to Supabase

---

## Phase 5: User Story 3 - Fetch and Store Offers (Priority: P3)

**Goal**: Fetch offer data from Bol.com Demo API and store in Supabase `bol_offers` table

**Independent Test**: Call offers endpoint with test Offer ID `13722de8-8182-d161-5422-4a0a1caab5c8`, receive data, verify persisted to `bol_offers`

### Implementation for User Story 3

- [x] T022 [US3] Implement `getOffer(offerId)` method in `src/services/bolApi.ts`:
  - GET `/offers/{offerId}` endpoint
  - Parse response to Offer type
  - Handle 404 (offer not found) gracefully
- [x] T023 [US3] Add upsert method for offers in `src/services/supabase.ts`:
  - `upsertOffer(offer)` method
  - Transform API response to database schema (offer_id, ean, bundle_prices, stock, etc.)
  - Use onConflict: 'offer_id' for upsert behavior
- [x] T024 [US3] Implement `fetchAndStoreOffers()` in `src/services/bolApi.ts`:
  - Fetch test Offer ID (13722de8-8182-d161-5422-4a0a1caab5c8)
  - Upsert offer to Supabase
  - Log any errors
  - Return count of successfully synced offers

**Checkpoint**: Offers sync fully functional - can fetch demo offers and persist to Supabase

---

## Phase 6: User Story 4 - Run End-to-End Sync (Priority: P4)

**Goal**: Single CLI entry point that orchestrates authentication, orders sync, and offers sync

**Independent Test**: Run sync script and verify both `bol_orders` and `bol_offers` tables contain expected demo data

### Implementation for User Story 4

- [x] T025 [US4] Create CLI sync orchestrator in `src/cli/sync.ts`:
  - Parse command-line arguments (if any)
  - Load environment configuration
  - Initialize logger
- [x] T026 [US4] Implement main sync flow in `src/cli/sync.ts`:
  - Step 1: Authenticate with Bol.com (call auth service)
  - Step 2: Fetch and store orders (call bolApi.fetchAndStoreOrders)
  - Step 3: Fetch and store offers (call bolApi.fetchAndStoreOffers)
  - Handle token expiration mid-sync (re-authenticate if needed)
- [x] T027 [US4] Add error handling and summary output in `src/cli/sync.ts`:
  - Catch and log any fatal errors
  - Continue with remaining operations when one fails
  - Display summary: orders synced count, offers synced count, any errors
- [x] T028 [US4] Add executable shebang and verify `npm run sync` works in `src/cli/sync.ts`:
  - Add `#!/usr/bin/env node` shebang
  - Ensure package.json "sync" script points to compiled output
  - Test end-to-end execution

**Checkpoint**: Full sync orchestration complete - single command runs entire sync process

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Final validation and improvements that affect multiple user stories

- [x] T029 [P] Validate all environment variables are documented in `.env.example`
- [x] T030 [P] Ensure all API errors return structured RFC 7807 Problem format parsing in `src/services/bolApi.ts`
- [x] T031 Verify upsert idempotency: running sync twice does not create duplicates
- [x] T032 Run quickstart.md validation - verify documented steps work correctly
- [x] T033 Add graceful shutdown handling for SIGINT/SIGTERM in `src/cli/sync.ts`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies - can start immediately
- **Foundational (Phase 2)**: Depends on Setup completion - BLOCKS all user stories
- **User Story 1 (Phase 3)**: Depends on Foundational - authentication is foundation for US2, US3, US4
- **User Story 2 (Phase 4)**: Depends on US1 (authentication required for API calls)
- **User Story 3 (Phase 5)**: Depends on US1 (authentication required for API calls)
- **User Story 4 (Phase 6)**: Depends on US1, US2, US3 (orchestrates all components)
- **Polish (Phase 7)**: Depends on all user stories being complete

### User Story Dependencies

```
US1 (Auth) ────────┬────────> US2 (Orders) ────────┐
                   │                                │
                   └────────> US3 (Offers) ────────┤
                                                   │
                                                   └────> US4 (Orchestrator)
```

- **User Story 1 (P1)**: No dependencies on other stories - MUST complete first
- **User Story 2 (P2)**: Depends on US1 for authentication
- **User Story 3 (P3)**: Depends on US1 for authentication - can run in parallel with US2
- **User Story 4 (P4)**: Depends on US1, US2, US3 - orchestrates all

### Within Each User Story

- Config/types before services
- Services before CLI
- Core implementation before integration
- Story complete before moving to next priority

### Parallel Opportunities

**Phase 1 (Setup)**:
```bash
# These can run in parallel:
T003: Install production dependencies
T004: Install dev dependencies
T005: Create tsconfig.json
T006: Create .env.example
```

**Phase 2 (Foundational)**:
```bash
# These can run in parallel:
T009: Create logger utility
T010: Create type exports barrel
```

**Phase 4 & 5 (US2 & US3)** - after US1 completes:
```bash
# User Story 2 and User Story 3 can be worked on in parallel
# since both only depend on US1 (authentication)
```

**Phase 7 (Polish)**:
```bash
# These can run in parallel:
T029: Validate .env.example
T030: Ensure RFC 7807 parsing
```

---

## Implementation Strategy

### MVP First (User Story 1 + User Story 2)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (CRITICAL - blocks all stories)
3. Complete Phase 3: User Story 1 (Authentication)
4. Complete Phase 4: User Story 2 (Orders)
5. **STOP and VALIDATE**: Test authentication + orders sync independently
6. Deploy/demo with orders-only capability

### Incremental Delivery

1. Setup + Foundational -> Foundation ready
2. Add US1 (Auth) -> Can authenticate -> First milestone
3. Add US2 (Orders) -> Test independently -> Can sync orders (MVP!)
4. Add US3 (Offers) -> Test independently -> Can sync offers
5. Add US4 (Orchestrator) -> Full sync capability -> Feature complete

### File Creation Order

Based on dependencies, files should be created in this order:

1. `package.json`, `tsconfig.json`, `.env.example` (Setup)
2. `src/lib/config.ts`, `src/lib/logger.ts` (Foundational)
3. `src/types/bol.ts`, `src/types/index.ts` (Foundational)
4. `src/services/supabase.ts` (Foundational - client init only)
5. `src/services/auth.ts` (US1)
6. `src/services/bolApi.ts` (US2, US3)
7. `src/cli/sync.ts` (US4)

---

## Task Summary

| Phase | Tasks | Parallel Tasks |
|-------|-------|----------------|
| Phase 1: Setup | 7 | 4 |
| Phase 2: Foundational | 5 | 2 |
| Phase 3: User Story 1 | 4 | 0 |
| Phase 4: User Story 2 | 5 | 0 |
| Phase 5: User Story 3 | 3 | 0 |
| Phase 6: User Story 4 | 4 | 0 |
| Phase 7: Polish | 5 | 2 |
| **Total** | **33** | **8** |

### Tasks per User Story

- **US1 (Auth)**: 4 tasks
- **US2 (Orders)**: 5 tasks
- **US3 (Offers)**: 3 tasks
- **US4 (Orchestrator)**: 4 tasks

### Suggested MVP Scope

**Minimum Viable Product**: Phase 1 + Phase 2 + Phase 3 (US1) + Phase 4 (US2)
- Total: 21 tasks
- Delivers: Authentication + Orders sync
- Independently testable and valuable

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- Each user story should be independently completable and testable
- Commit after each task or logical group
- Stop at any checkpoint to validate story independently
- All credentials via environment variables - never hardcode
- Demo environment base URL: `https://api.bol.com/retailer-demo/`
- Auth endpoint: `https://login.bol.com/token`
