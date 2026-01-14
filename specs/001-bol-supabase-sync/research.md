# Research: Bol.com Retailer API to Supabase Sync

**Feature**: 001-bol-supabase-sync | **Date**: 2025-01-13

## Research Questions Resolved

### 1. Bol.com Retailer API v10

#### OAuth2 Authentication

**Decision**: Use client credentials flow with Basic Auth

**Rationale**:
- Token endpoint: `https://login.bol.com/token`
- Method: POST with `Authorization: Basic {base64(clientId:clientSecret)}`
- Body: `grant_type=client_credentials`
- Tokens are JWT format with ~299 seconds (~5 minutes) expiration
- Response: `{ access_token, token_type: "Bearer", expires_in: 299 }`

**Alternatives considered**:
- None - this is the only supported flow for the Retailer API

#### Demo Environment

**Decision**: Use `https://api.bol.com/retailer-demo/` base URL

**Rationale**:
- Static, hardcoded test data with realistic scenarios
- Supports all test Order IDs (FBB and FBR)
- Same request/response format as production

**Key characteristics**:
- Responses are deterministic for the same test IDs
- No actual data mutation occurs
- Perfect for integration testing

#### Orders API Response Structure

**Decision**: Store core order fields plus order items as JSONB

**Order-Level Fields**:
- `orderId` - Unique identifier (string)
- `orderPlacementDateTime` - ISO timestamp
- `latestChangedDateTime` - Last modification timestamp

**Order Items Array (`orderItems`)**:
- `orderItemId` - Unique item identifier
- `quantity`, `quantityShipped`, `quantityCancelled`
- `unitPrice`, `totalPrice`
- `timeFrameType` - STANDARD/EVENING/APPOINTMENT/SAMEDAY/SUNDAY
- `fulfilmentMethod` - FBB or FBR
- `distributionParty` - BOL or RETAILER

**Nested Objects**:
- `shipmentDetails` - Delivery address
- `billingDetails` - Billing address (may be "ANONYMISED" per GDPR)

#### Offers API Response Structure

**Decision**: Store all pricing tiers and stock information

**Core Offer Fields**:
- `offerId` - Unique identifier (UUID format)
- `reference` - User-defined reference
- `onHoldByRetailer` - Boolean availability flag
- `mutationDateTime` - Last modification

**Pricing & Inventory**:
- `bundlePrices[]` - Array of `{ quantity, price }` for volume discounts
- `stock.amount` - Current quantity
- `stock.correctedStock` - Inventory excluding open orders
- `stock.managedByRetailer` - Boolean

**Product Info**:
- `ean` - EAN number
- `conditionName`, `conditionCategory` (NEW/SECONDHAND)
- `fulfilment.method` - FBB or FBR

#### Rate Limiting

**Decision**: Implement header-based rate limit tracking with exponential backoff

**Rationale**:
- API returns HTTP 429 when limits exceeded
- `Retry-After` header indicates wait time
- Rate limits vary by endpoint
- Headers must be parsed case-insensitively

**Implementation approach**:
1. Monitor rate limit headers on every response
2. Stop requests immediately on 429
3. Wait for `Retry-After` duration before retrying
4. Implement exponential backoff for 5xx errors

#### Error Handling

**Decision**: Parse RFC 7807 error format

**Error Response Structure**:
```json
{
  "type": "https://api.bol.com/problems",
  "title": "Error message",
  "status": 400,
  "detail": "Specific details",
  "violations": [{ "name": "field", "reason": "explanation" }]
}
```

**Retry Strategy**:
| Status | Retryable | Action |
|--------|-----------|--------|
| 200-299 | No | Success |
| 400 | No | Log validation error |
| 401/403 | No | Auth failure, halt |
| 404 | No | Resource not found |
| 429 | Yes | Wait for Retry-After |
| 5xx | Yes | Exponential backoff |

---

### 2. Supabase Upsert Patterns

#### Upsert Syntax

**Decision**: Use `@supabase/supabase-js` `.upsert()` with `onConflict`

**Rationale**:
```typescript
const { data, error } = await supabase
  .from('bol_orders')
  .upsert(orders, { onConflict: 'order_id' })
  .select()
```

**Key requirement**: Primary key must be included in upsert data

#### Conflict Resolution

**Decision**: Use primary key (order_id/offer_id) for conflict detection

**Rationale**:
- PostgreSQL `ON CONFLICT DO UPDATE` provides atomic upsert
- Single round-trip to database
- Guarantees insert OR update, not both

#### Batch Operations

**Decision**: Batch size of 500-1000 records per upsert call

**Rationale**:
- Smaller batches reduce memory pressure
- PostgreSQL handles 10k+ records but smaller batches are more resilient
- Easier to retry individual failed batches

**Pattern**:
```typescript
for (let i = 0; i < orders.length; i += 500) {
  const batch = orders.slice(i, i + 500)
  await supabase.from('bol_orders').upsert(batch)
}
```

#### Error Handling

**Decision**: Retry only network errors (5xx), not validation errors (4xx)

**Rationale**:
- Database constraint violations (23505, 23502) indicate data issues
- Network errors may resolve on retry
- Max 3 retries with exponential backoff
- Avoid exhausting connection pool

#### Type Safety

**Decision**: Generate types via Supabase CLI

**Rationale**:
- `npx supabase gen types --lang=typescript` generates accurate types
- Use `Row` for SELECT, `Insert` for INSERT/UPSERT, `Update` for UPDATE
- Provides compile-time validation

---

### 3. OAuth2 Token Management

#### Token Caching

**Decision**: In-memory singleton cache with expiration metadata

**Rationale**:
```typescript
interface CachedToken {
  accessToken: string;
  expiresAt: number;  // Unix timestamp
}
```
- Single cache instance shared across all requests
- Store absolute expiration time, not duration
- Fast, zero dependencies for CLI tool

#### Expiration Handling

**Decision**: Proactive refresh at 5 minutes before expiry (60 seconds for short-lived tokens)

**Rationale**:
- Bol.com tokens expire in ~299 seconds
- Refresh when <60 seconds remaining (20% buffer)
- Prevents failed requests from hitting API with expired token
- Client credentials flow re-authenticates with stored credentials (no refresh token)

**Implementation**:
```typescript
shouldRefresh(): boolean {
  const bufferSeconds = 60;
  return (this.expiresAt - Date.now()) / 1000 < bufferSeconds;
}
```

#### Concurrent Requests

**Decision**: Single-flight pattern (request coalescing)

**Rationale**:
- Node.js event loop prevents threading issues
- But concurrent async requests need coordination
- Only ONE refresh should occur when token expires
- Other requests wait for that result

**Pattern**:
```typescript
async getToken(): Promise<string> {
  if (this.cachedToken && !this.shouldRefresh()) return this.cachedToken;

  if (this.refreshPromise) return this.refreshPromise;

  this.refreshPromise = this.refreshToken()
    .finally(() => { this.refreshPromise = null; });

  return this.refreshPromise;
}
```

#### Error Recovery

**Decision**: Exponential backoff with jitter, max 3 retries

**Rationale**:
- `delay = baseDelay * 2^attempt + random(0-100ms)`
- Retry on 5xx and 429
- Do NOT retry on 401/403 (auth failures)
- Jitter prevents thundering herd

---

## Summary of Technology Decisions

| Component | Decision | Key Dependency |
|-----------|----------|----------------|
| HTTP Client | axios | Built-in retry support |
| Database | Supabase with upsert | @supabase/supabase-js |
| Auth | In-memory token cache | Native implementation |
| Token Refresh | Proactive at 60s remaining | Promise coalescing |
| Error Handling | Exponential backoff + jitter | Max 3 retries |
| Batch Size | 500 records per upsert | Supabase limits |
| Types | Generated from Supabase | CLI tool |
