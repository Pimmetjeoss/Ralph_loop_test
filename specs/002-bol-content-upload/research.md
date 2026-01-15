# Research: Bol.com Product Content Upload Pipeline

**Feature Branch**: `002-bol-content-upload`
**Date**: 2026-01-16

## Research Questions Resolved

### 1. Bol.com Content API Architecture

**Decision**: Use the Bol.com Product Content API v10 for uploading product content.

**Rationale**:
- The API provides dedicated endpoints for content creation and status tracking
- Supports both attributes (text data) and assets (images, PDFs, videos)
- Asynchronous processing model with upload reports for status tracking
- Demo environment available for testing

**Alternatives Considered**:
- Bulk Content API: Out of scope per specification (only single product endpoint)
- Direct catalog updates: Not available to retailers, only through Content API

### 2. Content API Endpoints

**Decision**: Implement two primary endpoints:

1. **POST `/retailer-demo/content/products`** - Create/update product content
   - Accepts JSON payload with language, EAN, attributes, and assets
   - Returns 202 Accepted with process status ID for tracking
   - Demo EAN: `0811571018314`

2. **GET `/retailer-demo/content/upload-report/{uploadId}`** - Retrieve upload status
   - Returns processing status: IN_PROGRESS, PUBLISHED, DECLINED
   - Includes per-attribute/asset status with substatus codes
   - Demo ID: `3f2cc9f9-79de-472c-aeb7-fef416b77928`
   - Reports available for 28 days

**Rationale**: These endpoints cover the complete upload lifecycle.

### 3. Content Payload Structure

**Decision**: Use the following JSON structure for content uploads:

```json
{
  "language": "nl",
  "attributes": [
    {
      "id": "EAN",
      "values": [{"value": "1234567890123"}]
    },
    {
      "id": "Title",
      "values": [{"value": "Product Name"}]
    },
    {
      "id": "Description",
      "values": [{"value": "Product description text"}]
    }
  ],
  "assets": [
    {
      "url": "https://storage.example.com/image.jpg",
      "labels": ["FRONT"]
    }
  ]
}
```

**Rationale**: Matches Bol.com API v10 specification. Attributes are identified by ID, not name.

### 4. Asset Upload Strategy

**Decision**: Two-step asset upload process:

1. Upload local files to Supabase Storage (public bucket)
2. Include public URLs in the Bol.com Content API request

**Rationale**:
- Bol.com requires publicly accessible URLs for assets
- Supabase Storage provides reliable public URLs
- Existing Supabase integration from feature 001 can be extended
- Avoids hosting complexity

**Supabase Storage Implementation**:
```typescript
// Upload file to storage
const { data, error } = await supabase.storage
  .from('product-assets')
  .upload(`products/${ean}/${filename}`, file, {
    upsert: true,
    contentType: 'image/jpeg'
  });

// Get public URL
const { data: { publicUrl } } = supabase.storage
  .from('product-assets')
  .getPublicUrl(`products/${ean}/${filename}`);
```

### 5. Asset Label Mapping

**Decision**: Map CSV asset columns to Bol.com asset labels:

| CSV Column | Bol.com Label(s) |
|------------|------------------|
| image_front | FRONT |
| image_side | SIDE |
| image_back | BACK |
| image_detail | DETAIL |
| manual_pdf | MANUAL |
| video_url | VIDEO |

**Rationale**: Standard Bol.com asset labels, each image can have 1-2 labels.

### 6. Status Tracking Model

**Decision**: Implement four status values as specified:

| Status | Description |
|--------|-------------|
| PENDING | Product imported, awaiting publication |
| UPLOADING | Currently being sent to Bol.com API |
| UPLOADED | Successfully published (Bol.com status: PUBLISHED) |
| FAILED | Upload failed or declined (includes error message) |

**Rationale**: Maps to Bol.com upload report statuses while providing clearer semantics.

### 7. Error Handling & Retry Strategy

**Decision**: Implement smart retry with error classification:

**Temporary Errors (retry up to 3 times with exponential backoff)**:
- HTTP 429 (Rate limit)
- HTTP 502, 503, 504 (Gateway errors)
- Network timeouts

**Permanent Errors (no retry)**:
- HTTP 400 (Validation errors - invalid EAN, missing fields)
- HTTP 401/403 (Authentication errors)
- HTTP 404 (Resource not found)

**Rationale**: Prevents wasting retries on unrecoverable errors.

### 8. CSV Parsing & Validation

**Decision**: Use native Node.js for CSV parsing with strict validation:

**Required Columns**:
- `ean` - 8 or 13 digit EAN
- `name` - Product name (Title attribute)
- `description` - Product description
- `image_front` - Path to front image (minimum 1 image required)

**Optional Columns**:
- `weight` - Product weight
- `weight_unit` - Weight unit (g, kg)
- `image_side`, `image_back`, `image_detail` - Additional images
- `manual_pdf` - Path to manual PDF
- `video_url` - External video URL

**Rationale**: Matches Bol.com requirements while keeping CSV simple.

### 9. EAN Validation

**Decision**: Validate EAN format before import:

```typescript
function isValidEAN(ean: string): boolean {
  // Must be 8 or 13 digits
  if (!/^\d{8}$|^\d{13}$/.test(ean)) {
    return false;
  }
  // Optional: validate check digit
  return true;
}
```

**Rationale**: Bol.com requires valid EAN format; early validation prevents API errors.

### 10. Rate Limiting

**Decision**: Respect Bol.com rate limits with existing `withRateLimitHandling` utility:

- Parse `Retry-After` header from 429 responses
- Maximum 3 retries with exponential backoff
- Log rate limit events for monitoring

**Rationale**: Existing implementation from feature 001 is proven and can be reused.

## Technology Decisions

### Database Schema Extension

**Decision**: Add two new tables to Supabase:

1. `product_content` - Store product attributes and publication status
2. `product_assets` - Store asset metadata and public URLs

**Rationale**: Separate tables for clarity and future extensibility.

### CLI Commands

**Decision**: Implement three commands per specification:

1. `npm run import:content -- --file=products.csv` - Import CSV to database
2. `npm run push:content` - Publish PENDING products to Bol.com
3. `npm run status:content` - Show status overview

**Rationale**: Matches FR-012, FR-013, FR-014 requirements.

## Dependencies

| Package | Purpose | Status |
|---------|---------|--------|
| `@supabase/supabase-js` | Database & Storage | Existing |
| `axios` | HTTP client for Bol.com API | Existing |
| `dotenv` | Environment variables | Existing |
| Native `fs/readline` | CSV parsing | Built-in |

**Decision**: No additional dependencies required.

## Best Practices Applied

1. **Atomic Operations**: CSV import and API upload are separate steps
2. **Idempotency**: Upsert behavior for duplicate EANs
3. **Graceful Degradation**: Continue processing on individual failures
4. **Detailed Logging**: Log all operations for troubleshooting
5. **Type Safety**: Full TypeScript with strict mode
