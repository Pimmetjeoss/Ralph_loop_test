# ralph_loop_test Development Guidelines

Auto-generated from all feature plans. Last updated: 2026-01-13

## Active Technologies
- TypeScript (Node.js LTS >=18.0.0, strict mode) + `@supabase/supabase-js` (database & storage), `axios` (HTTP client), `dotenv` (env loading) (002-bol-content-upload)
- Supabase PostgreSQL (product_content, product_assets tables) + Supabase Storage (public bucket for assets) (002-bol-content-upload)

- TypeScript (Node.js LTS, strict mode) + `@supabase/supabase-js`, `axios` (HTTP client), `dotenv` (env loading) (001-bol-supabase-sync)

## Project Structure

```text
src/
tests/
```

## Commands

npm test; npm run lint

## Code Style

TypeScript (Node.js LTS, strict mode): Follow standard conventions

## Recent Changes
- 002-bol-content-upload: Added TypeScript (Node.js LTS >=18.0.0, strict mode) + `@supabase/supabase-js` (database & storage), `axios` (HTTP client), `dotenv` (env loading)

- 001-bol-supabase-sync: Added TypeScript (Node.js LTS, strict mode) + `@supabase/supabase-js`, `axios` (HTTP client), `dotenv` (env loading)

<!-- MANUAL ADDITIONS START -->
<!-- MANUAL ADDITIONS END -->
