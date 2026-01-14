# Data Model: Bol.com Retailer API to Supabase Sync

**Feature**: 001-bol-supabase-sync | **Date**: 2025-01-13

## Entities

### 1. AuthToken (Runtime Only)

**Purpose**: OAuth2 Bearer token for Bol.com API authentication

**Storage**: In-memory only (not persisted to database)

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| accessToken | string | Yes | JWT Bearer token |
| expiresAt | number | Yes | Unix timestamp of expiration |
| tokenType | string | Yes | Always "Bearer" |

**TypeScript Interface**:
```typescript
interface AuthToken {
  accessToken: string;
  expiresAt: number;
  tokenType: 'Bearer';
}
```

**Validation Rules**:
- `accessToken` must be non-empty string
- `expiresAt` must be future timestamp when created
- `tokenType` must be "Bearer"

---

### 2. BolOrder (Database Entity)

**Purpose**: Customer order from Bol.com Retailer API

**Table Name**: `bol_orders`

| Column | Type | Nullable | Default | Description |
|--------|------|----------|---------|-------------|
| order_id | text | No | - | Primary key, Bol.com order ID |
| order_placed_at | timestamptz | No | - | When order was placed |
| last_changed_at | timestamptz | Yes | - | Last modification timestamp |
| order_items | jsonb | No | - | Array of order item objects |
| shipment_details | jsonb | Yes | - | Delivery address info |
| billing_details | jsonb | Yes | - | Billing address (may be anonymised) |
| raw_response | jsonb | No | - | Full API response for reference |
| synced_at | timestamptz | No | now() | When record was synced |

**Primary Key**: `order_id`

**TypeScript Interface**:
```typescript
interface BolOrder {
  order_id: string;
  order_placed_at: string;      // ISO 8601
  last_changed_at: string | null;
  order_items: BolOrderItem[];
  shipment_details: ShipmentDetails | null;
  billing_details: BillingDetails | null;
  raw_response: Record<string, unknown>;
  synced_at: string;            // ISO 8601
}

interface BolOrderItem {
  orderItemId: string;
  quantity: number;
  quantityShipped: number;
  quantityCancelled: number;
  unitPrice: number;
  totalPrice: number;
  timeFrameType: 'STANDARD' | 'EVENING' | 'APPOINTMENT' | 'SAMEDAY' | 'SUNDAY';
  fulfilmentMethod: 'FBB' | 'FBR';
  distributionParty: 'BOL' | 'RETAILER';
  cancellationRequest: boolean;
}

interface ShipmentDetails {
  firstName?: string;
  surname?: string;
  streetName?: string;
  houseNumber?: string;
  zipCode?: string;
  city?: string;
  countryCode?: string;
}

interface BillingDetails {
  firstName?: string;
  surname?: string;
  streetName?: string;
  houseNumber?: string;
  zipCode?: string;
  city?: string;
  countryCode?: string;
}
```

**Validation Rules**:
- `order_id` must be non-empty string
- `order_placed_at` must be valid ISO 8601 timestamp
- `order_items` must be non-empty array
- Each `orderItemId` in items must be unique

**State Transitions**: N/A (orders are read-only from Bol.com)

---

### 3. BolOffer (Database Entity)

**Purpose**: Product listing/offer from Bol.com Retailer API

**Table Name**: `bol_offers`

| Column | Type | Nullable | Default | Description |
|--------|------|----------|---------|-------------|
| offer_id | text | No | - | Primary key, Bol.com offer ID (UUID) |
| reference | text | Yes | - | User-defined reference |
| ean | text | Yes | - | European Article Number |
| condition_name | text | Yes | - | Product condition |
| condition_category | text | Yes | - | NEW or SECONDHAND |
| on_hold_by_retailer | boolean | No | false | Availability for sale |
| bundle_prices | jsonb | No | - | Array of quantity/price tiers |
| stock | jsonb | No | - | Stock information object |
| fulfilment_method | text | Yes | - | FBB or FBR |
| mutation_at | timestamptz | Yes | - | Last mutation timestamp |
| raw_response | jsonb | No | - | Full API response |
| synced_at | timestamptz | No | now() | When record was synced |

**Primary Key**: `offer_id`

**TypeScript Interface**:
```typescript
interface BolOffer {
  offer_id: string;             // UUID format
  reference: string | null;
  ean: string | null;
  condition_name: string | null;
  condition_category: 'NEW' | 'SECONDHAND' | null;
  on_hold_by_retailer: boolean;
  bundle_prices: BundlePrice[];
  stock: StockInfo;
  fulfilment_method: 'FBB' | 'FBR' | null;
  mutation_at: string | null;   // ISO 8601
  raw_response: Record<string, unknown>;
  synced_at: string;            // ISO 8601
}

interface BundlePrice {
  quantity: number;
  price: number;
}

interface StockInfo {
  amount: number;
  correctedStock: number;
  managedByRetailer: boolean;
}
```

**Validation Rules**:
- `offer_id` must be valid UUID format
- `bundle_prices` must be non-empty array with at least one price
- `stock.amount` must be non-negative integer
- `condition_category` must be "NEW" or "SECONDHAND" if present

**State Transitions**: N/A (offers are read-only from Bol.com)

---

## Database Schema (SQL)

```sql
-- Enable UUID extension if needed
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Orders table
CREATE TABLE IF NOT EXISTS bol_orders (
  order_id TEXT PRIMARY KEY,
  order_placed_at TIMESTAMPTZ NOT NULL,
  last_changed_at TIMESTAMPTZ,
  order_items JSONB NOT NULL,
  shipment_details JSONB,
  billing_details JSONB,
  raw_response JSONB NOT NULL,
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Offers table
CREATE TABLE IF NOT EXISTS bol_offers (
  offer_id TEXT PRIMARY KEY,
  reference TEXT,
  ean TEXT,
  condition_name TEXT,
  condition_category TEXT CHECK (condition_category IN ('NEW', 'SECONDHAND')),
  on_hold_by_retailer BOOLEAN NOT NULL DEFAULT FALSE,
  bundle_prices JSONB NOT NULL,
  stock JSONB NOT NULL,
  fulfilment_method TEXT CHECK (fulfilment_method IN ('FBB', 'FBR')),
  mutation_at TIMESTAMPTZ,
  raw_response JSONB NOT NULL,
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for common queries
CREATE INDEX IF NOT EXISTS idx_orders_placed_at ON bol_orders(order_placed_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_synced_at ON bol_orders(synced_at DESC);
CREATE INDEX IF NOT EXISTS idx_offers_ean ON bol_offers(ean);
CREATE INDEX IF NOT EXISTS idx_offers_synced_at ON bol_offers(synced_at DESC);
```

---

## Entity Relationships

```
┌─────────────────┐
│   AuthToken     │  (Runtime only)
│   (in-memory)   │
└─────────────────┘
        │
        │ authenticates requests to
        ▼
┌─────────────────┐     fetches     ┌─────────────────┐
│  Bol.com API    │ ──────────────▶ │   bol_orders    │
│                 │                 │   (Supabase)    │
│                 │     fetches     ├─────────────────┤
│                 │ ──────────────▶ │   bol_offers    │
└─────────────────┘                 │   (Supabase)    │
                                    └─────────────────┘
```

**Notes**:
- Orders and Offers are independent entities (no foreign key relationship)
- Both entities store `raw_response` for debugging and future field extraction
- JSONB columns allow flexible storage of nested API responses
