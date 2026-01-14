# Quickstart: Bol.com Retailer API to Supabase Sync

**Feature**: 001-bol-supabase-sync | **Date**: 2025-01-13

## Prerequisites

1. **Node.js** LTS version installed (18.x or 20.x)
2. **Bol.com Partner Account** with API credentials (Client ID and Client Secret)
3. **Supabase Project** created and accessible

## Setup

### 1. Clone and Install Dependencies

```bash
# Navigate to project directory
cd ralph_loop_test

# Install dependencies
npm install
```

### 2. Configure Environment Variables

Create a `.env` file in the project root:

```bash
# Bol.com API Credentials
BOL_CLIENT_ID=your_client_id_here
BOL_CLIENT_SECRET=your_client_secret_here

# Supabase Configuration
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key_here
```

**Where to find these values:**
- **BOL_CLIENT_ID / BOL_CLIENT_SECRET**: Bol.com Partner Portal > API Access
- **SUPABASE_URL**: Supabase Dashboard > Settings > API > Project URL
- **SUPABASE_SERVICE_ROLE_KEY**: Supabase Dashboard > Settings > API > Service Role Key

### 3. Create Database Tables

Run the following SQL in your Supabase SQL Editor:

```sql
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

-- Indexes
CREATE INDEX IF NOT EXISTS idx_orders_placed_at ON bol_orders(order_placed_at DESC);
CREATE INDEX IF NOT EXISTS idx_offers_ean ON bol_offers(ean);
```

## Running the Sync

### Full Sync (Orders + Offers)

```bash
npm run sync
```

Expected output:
```
[INFO] Starting Bol.com sync...
[INFO] Authenticating with Bol.com API...
[INFO] Token obtained, expires in 299 seconds
[INFO] Fetching orders...
[INFO] Synced 6 orders to Supabase
[INFO] Fetching offers...
[INFO] Synced 1 offer to Supabase
[INFO] Sync complete!
```

### Verify Sync Results

Check your Supabase Dashboard > Table Editor:
- `bol_orders` table should contain test orders
- `bol_offers` table should contain test offer

Or query via SQL:
```sql
SELECT order_id, order_placed_at, synced_at FROM bol_orders;
SELECT offer_id, ean, synced_at FROM bol_offers;
```

## Test Order IDs (Demo Environment)

The Demo environment returns static data for these test IDs:

| Type | Order ID | Description |
|------|----------|-------------|
| FBB | 1042823870 | Multi-item FBB order |
| FBB | 1043965710 | FBB order |
| FBR | 1042831430 | FBR order |
| FBR | 1043946570 | FBR with pickup |
| FBR | A4K8290LP0 | FBR order |
| FBR | B3K8290LP0 | FBR order |

**Test Offer ID**: `13722de8-8182-d161-5422-4a0a1caab5c8`

## Troubleshooting

### Authentication Errors

```
Error: Invalid OAuth credentials
```
- Verify `BOL_CLIENT_ID` and `BOL_CLIENT_SECRET` are correct
- Check credentials are for the Demo environment (not production)

### Database Connection Errors

```
Error: Failed to connect to Supabase
```
- Verify `SUPABASE_URL` is correct (should start with `https://`)
- Verify `SUPABASE_SERVICE_ROLE_KEY` is the service role key (not anon key)

### Rate Limiting

```
Error: Rate limit exceeded (429)
```
- Wait for the `Retry-After` duration and try again
- Reduce sync frequency if running repeatedly

## Development Commands

```bash
# Run sync
npm run sync

# Run tests
npm test

# Type checking
npm run typecheck

# Lint
npm run lint
```

## Project Structure

```
src/
├── types/           # TypeScript interfaces
├── services/        # API clients (auth, bolApi, supabase)
├── cli/            # Entry point (sync.ts)
└── lib/            # Utilities (config, logger)

tests/
├── unit/           # Unit tests
├── integration/    # API integration tests
└── e2e/           # End-to-end tests
```

## Next Steps

1. **Schedule Sync**: Set up a cron job or scheduled task to run `npm run sync`
2. **Monitor Logs**: Review `synced_at` timestamps to track sync history
3. **Extend**: Add more Bol.com endpoints (shipments, returns, etc.)
