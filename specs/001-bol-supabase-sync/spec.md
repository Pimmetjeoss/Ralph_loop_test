# Feature Specification: Bol.com Retailer API to Supabase Sync

**Feature Branch**: `001-bol-supabase-sync`
**Created**: 2025-01-13
**Status**: Draft
**Input**: Backend integration that synchronizes Orders and Offers from Bol.com Retailer API (Demo Environment) to a Supabase database.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Authenticate with Bol.com API (Priority: P1)

As a system operator, I need the system to authenticate with the Bol.com Retailer API using OAuth2 client credentials so that subsequent API calls can be authorized.

**Why this priority**: Authentication is the foundation for all other operations. Without valid authentication, no data can be fetched from Bol.com.

**Independent Test**: Can be fully tested by requesting a token from the Bol.com OAuth endpoint and verifying a valid Bearer token is returned.

**Acceptance Scenarios**:

1. **Given** valid BOL_CLIENT_ID and BOL_CLIENT_SECRET environment variables, **When** the authentication module requests a token, **Then** a valid Bearer token is returned with an expiration time.
2. **Given** invalid or missing credentials, **When** the authentication module requests a token, **Then** an appropriate error is logged and the process halts gracefully.
3. **Given** a previously obtained token that has not expired, **When** a new API call is made, **Then** the existing token is reused (not requesting a new one).

---

### User Story 2 - Fetch and Store Orders (Priority: P2)

As a system operator, I need to fetch order data from the Bol.com Demo API and store it in the Supabase database so that order information is centralized for reporting and processing.

**Why this priority**: Orders are typically the primary business data needed for fulfillment operations and revenue tracking.

**Independent Test**: Can be fully tested by calling the orders endpoint with a known test Order ID, receiving order data, and verifying it is persisted to the `bol_orders` table in Supabase.

**Acceptance Scenarios**:

1. **Given** a valid Bearer token and the Demo environment, **When** fetching orders with a test Order ID (e.g., `1042823870`), **Then** order data matching the Bol.com response schema is returned.
2. **Given** fetched order data, **When** upserting to Supabase, **Then** the order is stored in `bol_orders` with all relevant fields populated.
3. **Given** an order that already exists in the database, **When** the same order is fetched again, **Then** the existing record is updated (upsert behavior) rather than duplicated.
4. **Given** the Demo environment returns an error response, **When** fetching orders, **Then** the error is logged and the sync continues with remaining operations.

---

### User Story 3 - Fetch and Store Offers (Priority: P3)

As a system operator, I need to fetch offer data from the Bol.com Demo API and store it in the Supabase database so that product listing information is available for inventory management.

**Why this priority**: Offers represent product listings and are essential for inventory and pricing management, but are secondary to transactional order data.

**Independent Test**: Can be fully tested by calling the offers endpoint with a known test Offer ID, receiving offer data, and verifying it is persisted to the `bol_offers` table in Supabase.

**Acceptance Scenarios**:

1. **Given** a valid Bearer token and the Demo environment, **When** fetching an offer with test Offer ID (e.g., `13722de8-8182-d161-5422-4a0a1caab5c8`), **Then** offer data matching the Bol.com response schema is returned.
2. **Given** fetched offer data, **When** upserting to Supabase, **Then** the offer is stored in `bol_offers` with all relevant fields populated.
3. **Given** an offer that already exists in the database, **When** the same offer is fetched again, **Then** the existing record is updated (upsert behavior) rather than duplicated.

---

### User Story 4 - Run End-to-End Sync (Priority: P4)

As a system operator, I need a single orchestration script that authenticates, fetches orders and offers, and stores them in Supabase so that the entire sync process can be executed with one command.

**Why this priority**: The orchestrator ties all components together and is the entry point for production use, but depends on all other stories being complete.

**Independent Test**: Can be fully tested by running the sync script and verifying that both orders and offers tables contain the expected demo data.

**Acceptance Scenarios**:

1. **Given** all environment variables are configured correctly, **When** running the sync script, **Then** it authenticates, fetches orders, fetches offers, and stores all data in Supabase.
2. **Given** one API call fails during sync, **When** the error occurs, **Then** the sync logs the error and continues with remaining operations where possible.
3. **Given** the sync completes, **When** checking the output, **Then** a summary of synced records (counts for orders and offers) is displayed.

---

### Edge Cases

- What happens when the OAuth token expires mid-sync? The system should detect expiration and request a fresh token before retrying.
- How does the system handle Bol.com rate limiting? The system should respect rate limit headers and implement appropriate backoff.
- What happens when Supabase is unreachable? The system should log the error and fail gracefully without losing fetched data context.
- How does the system handle malformed API responses? The system should validate response structure and skip invalid records with logging.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST authenticate with Bol.com using OAuth2 Client Credentials flow via the `https://login.bol.com/token` endpoint.
- **FR-002**: System MUST use the Demo environment base URL (`https://api.bol.com/retailer-demo/`) for all API calls.
- **FR-003**: System MUST include required headers for all API requests: `Accept: application/vnd.retailer.v10+json`, `Content-Type: application/vnd.retailer.v10+json`, and `Authorization: Bearer {token}`.
- **FR-004**: System MUST fetch orders from `GET /retailer-demo/orders/{orderId}` using documented test Order IDs.
- **FR-005**: System MUST fetch offers from `GET /retailer-demo/offers/{offerId}` using documented test Offer IDs.
- **FR-006**: System MUST store fetched orders in a `bol_orders` table with upsert behavior (insert new, update existing).
- **FR-007**: System MUST store fetched offers in a `bol_offers` table with upsert behavior (insert new, update existing).
- **FR-008**: System MUST read all credentials from environment variables: `BOL_CLIENT_ID`, `BOL_CLIENT_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`.
- **FR-009**: System MUST reuse valid tokens and only request new tokens when the current token is expired or about to expire.
- **FR-010**: System MUST log all API interactions (requests, responses, errors) for debugging purposes.
- **FR-011**: System MUST provide a single entry-point script that orchestrates the full sync process.

### Key Entities

- **Order**: Represents a customer order from Bol.com. Key attributes include: order ID, order items, fulfillment method (FBB/FBR), order status, customer shipping details, order date.
- **Offer**: Represents a product listing on Bol.com. Key attributes include: offer ID, EAN, condition, pricing, stock level, fulfillment method, offer status.
- **AuthToken**: Represents the OAuth2 Bearer token. Key attributes include: access token string, expiration timestamp, token type.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: System successfully authenticates with Bol.com and obtains a valid token within 5 seconds of startup.
- **SC-002**: System fetches and stores at least one order from the Demo environment per sync run.
- **SC-003**: System fetches and stores at least one offer from the Demo environment per sync run.
- **SC-004**: All synced records are persisted to Supabase and can be queried immediately after sync completion.
- **SC-005**: System completes a full sync cycle (auth + orders + offers) within 30 seconds under normal network conditions.
- **SC-006**: System handles API errors gracefully without crashing, logging all errors for operator review.
- **SC-007**: System correctly implements upsert logic: running sync twice with the same data does not create duplicate records.

## Assumptions

- The Bol.com Demo environment is available and returns consistent hardcoded responses for documented test IDs.
- Supabase project is already created and accessible via the provided URL and service role key.
- Network connectivity to both Bol.com and Supabase APIs is stable.
- The operator has obtained valid Bol.com API credentials (Client ID and Client Secret) from the bol.com partner portal.
- Token expiration handling uses standard JWT practices: refresh when remaining lifetime is below a threshold (e.g., 5 minutes).

## API Reference Summary

**Authentication Endpoint**: `https://login.bol.com/token`
- Method: POST
- Headers: `Authorization: Basic {base64(clientId:clientSecret)}`, `Content-Type: application/x-www-form-urlencoded`
- Body: `grant_type=client_credentials`

**Demo Base URL**: `https://api.bol.com/retailer-demo/`

**Test Order IDs** (from Bol.com documentation):
- FBB Orders: `1042823870`, `1043965710`
- FBR Orders: `1042831430`, `1043946570`, `A4K8290LP0`, `B3K8290LP0`

**Test Offer ID** (from Bol.com documentation):
- `13722de8-8182-d161-5422-4a0a1caab5c8`

**Required Headers for API Calls**:
```
Accept: application/vnd.retailer.v10+json
Content-Type: application/vnd.retailer.v10+json
Authorization: Bearer {token}
```
