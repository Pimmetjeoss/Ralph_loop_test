# Quickstart: Bol.com Product Content Upload Pipeline

**Feature Branch**: `002-bol-content-upload`

Get up and running with the product content upload pipeline in 5 minutes.

## Prerequisites

Before starting, ensure you have:

1. **Node.js** (LTS version 18+)
2. **Bol.com API credentials** (Client ID and Secret)
3. **Supabase project** with Storage enabled
4. **Completed setup** from `001-bol-supabase-sync`

## Quick Setup

### 1. Environment Variables

Ensure your `.env` file contains all required variables:

```bash
# Bol.com API (existing from 001)
BOL_CLIENT_ID=your-client-id
BOL_CLIENT_SECRET=your-client-secret

# Supabase (existing from 001)
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_KEY=your-service-role-key
```

### 2. Create Storage Bucket

Create a public bucket in Supabase for product assets:

```sql
-- Run in Supabase SQL Editor
INSERT INTO storage.buckets (id, name, public)
VALUES ('product-assets', 'product-assets', true);

-- Allow public read access
CREATE POLICY "Public Read"
ON storage.objects FOR SELECT
USING (bucket_id = 'product-assets');

-- Allow authenticated uploads
CREATE POLICY "Authenticated Upload"
ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'product-assets');
```

### 3. Create Database Tables

Run the migrations for the content tables:

```sql
-- Run in Supabase SQL Editor
-- See data-model.md for full schema

CREATE TABLE IF NOT EXISTS product_content (
    ean VARCHAR(13) PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    weight DECIMAL(10, 3),
    weight_unit VARCHAR(10),
    language VARCHAR(5) DEFAULT 'nl',
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    upload_id UUID,
    bol_process_id VARCHAR(50),
    error_message TEXT,
    retry_count INTEGER DEFAULT 0,
    last_attempt_at TIMESTAMPTZ,
    raw_csv_row JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS product_assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ean VARCHAR(13) NOT NULL REFERENCES product_content(ean) ON DELETE CASCADE,
    asset_type VARCHAR(20) NOT NULL,
    original_path TEXT NOT NULL,
    storage_path TEXT,
    public_url TEXT,
    labels TEXT[] NOT NULL DEFAULT '{}',
    uploaded_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
```

### 4. Install Dependencies

```bash
npm install
npm run build
```

## Usage

### Step 1: Prepare Your CSV

Create a CSV file with your product data:

```csv
ean,name,description,image_front,image_side,weight,weight_unit
1234567890123,Product A,Description for Product A,./images/product-a-front.jpg,./images/product-a-side.jpg,500,g
9876543210987,Product B,Description for Product B,./images/product-b-front.jpg,,250,g
```

**Required columns:**
- `ean` - 8 or 13 digit EAN
- `name` - Product name
- `description` - Product description
- `image_front` - Path to front image

**Optional columns:**
- `image_side`, `image_back`, `image_detail` - Additional images
- `weight`, `weight_unit` - Product weight
- `manual_pdf` - Path to manual PDF
- `video_url` - External video URL

### Step 2: Import Products

```bash
npm run import:content -- --file=products.csv
```

Expected output:
```
Importing products from: products.csv
Validating CSV file...
Found 2 valid products, 0 errors

Uploading assets to storage...
  [1/2] 1234567890123: Uploaded 2 assets
  [2/2] 9876543210987: Uploaded 1 asset

Saving to database...
  [1/2] 1234567890123: Saved (PENDING)
  [2/2] 9876543210987: Saved (PENDING)

Import complete!
  Total: 2
  Success: 2
  Errors: 0
```

### Step 3: Publish to Bol.com

```bash
npm run push:content
```

Expected output:
```
Publishing products to Bol.com...
Found 2 products with status PENDING

  [1/2] 1234567890123: Submitted (process: abc-123)
  [2/2] 9876543210987: Submitted (process: def-456)

Publication started!
  Submitted: 2
  Skipped: 0
  Errors: 0

Use 'npm run status:content' to check progress.
```

### Step 4: Check Status

```bash
npm run status:content
```

Expected output:
```
Product Content Status Summary
==============================

PENDING:   0 products
UPLOADING: 0 products
UPLOADED:  2 products
FAILED:    0 products
--------------------------
TOTAL:     2 products

Recent Activity:
  1234567890123  UPLOADED   2026-01-16 10:05:00
  9876543210987  UPLOADED   2026-01-16 10:05:02
```

## Common Workflows

### Re-import After Errors

If some products failed validation:

1. Fix the CSV errors noted in the output
2. Re-run import (will upsert existing products):
   ```bash
   npm run import:content -- --file=products-fixed.csv
   ```

### Retry Failed Uploads

Failed products can be retried by running push again:

```bash
# Products with status FAILED and retry_count < 3 will be retried
npm run push:content
```

### View Failed Products Only

```bash
npm run status:content -- --status=FAILED
```

### Force Re-upload

To re-upload a product that already succeeded:

```bash
# Reset status to PENDING in database
npm run status:content -- --reset=1234567890123
npm run push:content
```

## Troubleshooting

### "Invalid EAN format"

EAN must be exactly 8 or 13 digits. Check for:
- Leading zeros being stripped
- Extra whitespace
- Non-numeric characters

### "Asset file not found"

Ensure the path in CSV is relative to the current directory:
```csv
# Good
image_front,./images/product.jpg

# Bad
image_front,C:\Users\...\images\product.jpg
```

### "Rate limit exceeded"

The system handles rate limits automatically with retry. If you see persistent rate limit errors:
- Wait a few minutes before retrying
- Reduce batch size by splitting your CSV

### "Authentication failed"

Check your Bol.com credentials:
```bash
# Verify environment variables are set
echo $BOL_CLIENT_ID
```

## Next Steps

- See [data-model.md](./data-model.md) for database schema details
- See [research.md](./research.md) for API behavior documentation
- See [contracts/](./contracts/) for API specifications
