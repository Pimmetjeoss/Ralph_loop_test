# Data Model: Bol.com Product Content Upload Pipeline

**Feature Branch**: `002-bol-content-upload`
**Date**: 2026-01-16

## Overview

This document defines the data entities, database schema, and TypeScript types for the Product Content Upload Pipeline.

## Entity Relationship Diagram

```
┌─────────────────────────────────┐       ┌─────────────────────────────────┐
│        product_content          │       │         product_assets          │
├─────────────────────────────────┤       ├─────────────────────────────────┤
│ ean (PK)           VARCHAR(13)  │──────<│ id (PK)                 UUID    │
│ name               TEXT         │       │ ean (FK)           VARCHAR(13)  │
│ description        TEXT         │       │ asset_type         VARCHAR(20)  │
│ weight             DECIMAL      │       │ original_path      TEXT         │
│ weight_unit        VARCHAR(10)  │       │ storage_path       TEXT         │
│ language           VARCHAR(5)   │       │ public_url         TEXT         │
│ status             VARCHAR(20)  │       │ labels             TEXT[]       │
│ upload_id          UUID         │       │ uploaded_at        TIMESTAMPTZ  │
│ bol_process_id     VARCHAR(50)  │       │ created_at         TIMESTAMPTZ  │
│ error_message      TEXT         │       └─────────────────────────────────┘
│ retry_count        INTEGER      │
│ last_attempt_at    TIMESTAMPTZ  │
│ raw_csv_row        JSONB        │
│ created_at         TIMESTAMPTZ  │
│ updated_at         TIMESTAMPTZ  │
└─────────────────────────────────┘
```

## Database Schema

### Table: `product_content`

Stores product attributes and publication status.

```sql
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
    updated_at TIMESTAMPTZ DEFAULT NOW(),

    CONSTRAINT valid_status CHECK (
        status IN ('PENDING', 'UPLOADING', 'UPLOADED', 'FAILED')
    ),
    CONSTRAINT valid_ean CHECK (
        ean ~ '^\d{8}$' OR ean ~ '^\d{13}$'
    ),
    CONSTRAINT valid_language CHECK (
        language IN ('nl', 'nl-BE', 'fr', 'fr-BE')
    )
);

-- Index for status queries (FR-014: status:content command)
CREATE INDEX IF NOT EXISTS idx_product_content_status ON product_content(status);

-- Index for updated_at for ordering
CREATE INDEX IF NOT EXISTS idx_product_content_updated ON product_content(updated_at DESC);
```

### Table: `product_assets`

Stores asset metadata and public URLs for products.

```sql
CREATE TABLE IF NOT EXISTS product_assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ean VARCHAR(13) NOT NULL REFERENCES product_content(ean) ON DELETE CASCADE,
    asset_type VARCHAR(20) NOT NULL,
    original_path TEXT NOT NULL,
    storage_path TEXT,
    public_url TEXT,
    labels TEXT[] NOT NULL DEFAULT '{}',
    uploaded_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),

    CONSTRAINT valid_asset_type CHECK (
        asset_type IN ('IMAGE', 'PDF', 'VIDEO')
    ),
    CONSTRAINT valid_labels CHECK (
        labels <@ ARRAY['FRONT', 'SIDE', 'BACK', 'DETAIL', 'ON_MODEL', 'MANUAL', 'VIDEO', 'CE_MARKING']::TEXT[]
    )
);

-- Index for finding assets by product
CREATE INDEX IF NOT EXISTS idx_product_assets_ean ON product_assets(ean);

-- Unique constraint: one asset per original path per product
CREATE UNIQUE INDEX IF NOT EXISTS idx_product_assets_unique
ON product_assets(ean, original_path);
```

## TypeScript Types

### File: `src/types/content.ts`

```typescript
/**
 * Product Content Upload Types
 *
 * Type definitions for the product content upload pipeline.
 */

// ============================================================================
// Enums
// ============================================================================

/**
 * Upload status for product content.
 * Maps to Bol.com upload report statuses.
 */
export type UploadStatus = 'PENDING' | 'UPLOADING' | 'UPLOADED' | 'FAILED';

/**
 * Supported languages for content submission.
 */
export type ContentLanguage = 'nl' | 'nl-BE' | 'fr' | 'fr-BE';

/**
 * Asset types supported by the pipeline.
 */
export type AssetType = 'IMAGE' | 'PDF' | 'VIDEO';

/**
 * Bol.com asset labels for categorization.
 */
export type AssetLabel =
  | 'FRONT'
  | 'SIDE'
  | 'BACK'
  | 'DETAIL'
  | 'ON_MODEL'
  | 'MANUAL'
  | 'VIDEO'
  | 'CE_MARKING';

// ============================================================================
// Database Entities
// ============================================================================

/**
 * Product content entity stored in Supabase.
 * Table: product_content
 */
export interface ProductContent {
  ean: string;
  name: string;
  description: string;
  weight: number | null;
  weight_unit: string | null;
  language: ContentLanguage;
  status: UploadStatus;
  upload_id: string | null;
  bol_process_id: string | null;
  error_message: string | null;
  retry_count: number;
  last_attempt_at: string | null;
  raw_csv_row: Record<string, string> | null;
  created_at: string;
  updated_at: string;
}

/**
 * Product asset entity stored in Supabase.
 * Table: product_assets
 */
export interface ProductAsset {
  id: string;
  ean: string;
  asset_type: AssetType;
  original_path: string;
  storage_path: string | null;
  public_url: string | null;
  labels: AssetLabel[];
  uploaded_at: string | null;
  created_at: string;
}

// ============================================================================
// CSV Import Types
// ============================================================================

/**
 * Raw CSV row before validation.
 */
export interface CsvRow {
  ean: string;
  name: string;
  description: string;
  weight?: string;
  weight_unit?: string;
  image_front: string;
  image_side?: string;
  image_back?: string;
  image_detail?: string;
  manual_pdf?: string;
  video_url?: string;
  [key: string]: string | undefined;
}

/**
 * Validated product from CSV parsing.
 */
export interface ValidatedProduct {
  ean: string;
  name: string;
  description: string;
  weight: number | null;
  weightUnit: string | null;
  assets: Array<{
    type: AssetType;
    path: string;
    labels: AssetLabel[];
  }>;
  rawRow: Record<string, string>;
}

/**
 * Result of CSV validation for a single row.
 */
export interface CsvValidationResult {
  valid: boolean;
  row: number;
  ean?: string;
  errors: string[];
  product?: ValidatedProduct;
}

/**
 * Result of CSV import operation.
 */
export interface CsvImportResult {
  totalRows: number;
  successCount: number;
  errorCount: number;
  skippedCount: number;
  errors: Array<{
    row: number;
    ean?: string;
    message: string;
  }>;
}

// ============================================================================
// Bol.com Content API Types
// ============================================================================

/**
 * Attribute value for Bol.com Content API.
 */
export interface BolAttributeValue {
  value: string;
  unitId?: string;
}

/**
 * Attribute for Bol.com Content API.
 */
export interface BolAttribute {
  id: string;
  values: BolAttributeValue[];
}

/**
 * Asset for Bol.com Content API.
 */
export interface BolAsset {
  url: string;
  labels: string[];
}

/**
 * Content request payload for Bol.com Content API.
 * POST /retailer-demo/content/products
 */
export interface BolContentRequest {
  language: ContentLanguage;
  attributes: BolAttribute[];
  assets?: BolAsset[];
}

/**
 * Process status from Bol.com Content API response.
 */
export interface BolProcessStatus {
  id: string;
  entityId?: string;
  eventType: string;
  description: string;
  status: 'PENDING' | 'SUCCESS' | 'FAILURE' | 'TIMEOUT';
  createTimestamp: string;
  links?: Array<{
    rel: string;
    href: string;
    method: string;
  }>;
}

/**
 * Upload report status for individual items.
 */
export type BolUploadItemStatus = 'PUBLISHED' | 'DECLINED' | 'IN_PROGRESS';

/**
 * Upload report item for attribute or asset.
 */
export interface BolUploadReportItem {
  id: string;
  status: BolUploadItemStatus;
  subStatus?: string;
  subStatusDescription?: string;
}

/**
 * Upload report from Bol.com Content API.
 * GET /retailer-demo/content/upload-report/{uploadId}
 */
export interface BolUploadReport {
  uploadId: string;
  language: ContentLanguage;
  status: BolUploadItemStatus;
  attributes?: BolUploadReportItem[];
  assets?: BolUploadReportItem[];
}

// ============================================================================
// Operation Result Types
// ============================================================================

/**
 * Result of pushing content to Bol.com.
 */
export interface PushContentResult {
  totalProducts: number;
  successCount: number;
  failureCount: number;
  skippedCount: number;
  results: Array<{
    ean: string;
    success: boolean;
    processId?: string;
    error?: string;
  }>;
}

/**
 * Status summary for CLI output.
 */
export interface StatusSummary {
  pending: number;
  uploading: number;
  uploaded: number;
  failed: number;
  total: number;
  products: ProductContent[];
}

// ============================================================================
// Transformation Functions
// ============================================================================

/**
 * Transform validated product to database insert format.
 */
export function toProductContentInsert(
  product: ValidatedProduct,
  language: ContentLanguage = 'nl'
): Omit<ProductContent, 'upload_id' | 'bol_process_id' | 'error_message' | 'last_attempt_at' | 'created_at' | 'updated_at'> {
  return {
    ean: product.ean,
    name: product.name,
    description: product.description,
    weight: product.weight,
    weight_unit: product.weightUnit,
    language,
    status: 'PENDING',
    retry_count: 0,
    raw_csv_row: product.rawRow,
  };
}

/**
 * Transform product content to Bol.com API request format.
 */
export function toBolContentRequest(
  product: ProductContent,
  assets: ProductAsset[]
): BolContentRequest {
  const attributes: BolAttribute[] = [
    { id: 'EAN', values: [{ value: product.ean }] },
    { id: 'Title', values: [{ value: product.name }] },
    { id: 'Description', values: [{ value: product.description }] },
  ];

  if (product.weight !== null && product.weight_unit !== null) {
    attributes.push({
      id: 'Weight',
      values: [{ value: String(product.weight), unitId: product.weight_unit }],
    });
  }

  const bolAssets: BolAsset[] = assets
    .filter((asset) => asset.public_url !== null)
    .map((asset) => ({
      url: asset.public_url!,
      labels: asset.labels,
    }));

  return {
    language: product.language,
    attributes,
    assets: bolAssets.length > 0 ? bolAssets : undefined,
  };
}
```

## State Transitions

### Product Content Status Flow

```
CSV Import           Publication          Status Check
    │                    │                    │
    ▼                    │                    │
┌─────────┐              │                    │
│ PENDING │◄─────────────┼────────────────────┤
└────┬────┘              │                    │
     │                   │                    │
     │ push:content      │                    │
     ▼                   │                    │
┌───────────┐            │                    │
│ UPLOADING │            │                    │
└─────┬─────┘            │                    │
      │                  │                    │
      ├──── Success ─────┤                    │
      │                  ▼                    │
      │            ┌──────────┐               │
      │            │ UPLOADED │               │
      │            └──────────┘               │
      │                                       │
      └──── Failure (permanent) ──────────────┤
      │                                       │
      │                                 ┌────────┐
      └──── Failure (temp, retries) ───►│ FAILED │
                                        └────────┘
```

### Retry Logic

1. **Temporary failures** (429, 5xx, network): Retry up to 3 times
2. **Permanent failures** (400, 401, 404): Mark as FAILED immediately
3. **Max retries exceeded**: Mark as FAILED with "Max retries exceeded" message

## Validation Rules

### EAN Validation

```typescript
// Valid: 8 or 13 digits
const EAN_REGEX = /^\d{8}$|^\d{13}$/;

// Examples:
// Valid: "1234567890123" (13 digits)
// Valid: "12345678" (8 digits)
// Invalid: "123456789012" (12 digits)
// Invalid: "123456789012A" (contains letter)
```

### Required Fields

| Field | Rule |
|-------|------|
| `ean` | 8 or 13 digits, unique per import |
| `name` | Non-empty string |
| `description` | Non-empty string |
| `image_front` | Valid file path, file must exist |

### Asset File Rules

| Type | Extensions | Max Size |
|------|------------|----------|
| IMAGE | .jpg, .jpeg, .png | 10 MB |
| PDF | .pdf | 10 MB |
| VIDEO | External URL only | N/A |

## Indexes and Performance

| Index | Purpose | Query Pattern |
|-------|---------|---------------|
| `idx_product_content_status` | Status filtering | `SELECT * FROM product_content WHERE status = ?` |
| `idx_product_content_updated` | Recent products | `SELECT * FROM product_content ORDER BY updated_at DESC` |
| `idx_product_assets_ean` | Asset lookup | `SELECT * FROM product_assets WHERE ean = ?` |
