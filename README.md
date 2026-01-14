# Bol.com to Supabase Sync

Een robuuste CLI-applicatie geschreven in TypeScript die orders en aanbiedingen synchroniseert van de Bol.com Retailer API (Demo omgeving) naar een Supabase database.

## 🚀 Features

- **OAuth2 Authenticatie:** Automatische token-afhandeling, caching en verversing.
- **Rate Limit Handling:** Respecteert HTTP 429 responses en `Retry-After` headers met exponential backoff.
- **Supabase Integratie:** Slaat data op via `upserts` (update of insert) om data consistent te houden.
- **Graceful Shutdown:** Rond lopende processen netjes af bij afsluiten (Ctrl+C).
- **Structured Logging:** Gedetailleerde JSON logging voor betere observability.
- **Type Safety:** Volledig getypeerd met TypeScript definities voor zowel Bol.com als Supabase entiteiten.

## 📋 Vereisten

- Node.js (v18 of hoger)
- npm
- Een Supabase project
- Bol.com API Credentials (Client ID en Secret voor de Demo omgeving)

## 🛠️ Installatie

1. **Dependencies installeren:**
   ```bash
   npm install
   ```

2. **Applicatie bouwen:**
   ```bash
   npm run build
   ```

## ⚙️ Configuratie

### 1. Environment Variabelen
Maak een `.env` bestand aan in de root van het project (gebruik `.env.example` als basis als die bestaat) en vul de volgende variabelen in:

```env
# Bol.com Retailer API Credentials (Demo omgeving)
BOL_CLIENT_ID=jouw_client_id
BOL_CLIENT_SECRET=jouw_client_secret

# Supabase Configuratie
SUPABASE_URL=https://jouw-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=jouw_service_role_key
```

> **Let op:** Gebruik de `SERVICE_ROLE_KEY` voor Supabase, niet de publieke `ANON` key, omdat de CLI schrijfrechten nodig heeft en Row Level Security (RLS) policies mogelijk moet omzeilen voor backend-taken.

### 2. Database Setup (Supabase)
De applicatie verwacht dat de volgende tabellen bestaan in je Supabase database. Draai deze SQL in de SQL Editor van Supabase:

```sql
-- Tabel voor Orders
create table bol_orders (
  order_id text primary key,
  order_placed_at timestamptz not null,
  last_changed_at timestamptz,
  order_items jsonb, -- Bevat details over de items
  shipment_details jsonb, -- NAW gegevens
  billing_details jsonb,
  raw_response jsonb, -- Volledige JSON van Bol.com
  synced_at timestamptz default now()
);

-- Tabel voor Offers (Aanbiedingen)
create table bol_offers (
  offer_id text primary key,
  reference text,
  ean text,
  condition_name text,
  condition_category text,
  on_hold_by_retailer boolean,
  bundle_prices jsonb,
  stock jsonb, -- Bevat voorraad info
  fulfilment_method text,
  mutation_at timestamptz,
  raw_response jsonb, -- Volledige JSON van Bol.com
  synced_at timestamptz default now()
);
```

## ▶️ Gebruik

De synchronisatie kan worden gestart via `npm run sync`.

### Beschikbare commando's

```bash
# Volledige sync (Orders én Offers)
npm run sync

# Alleen orders synchroniseren
npm run sync -- --orders-only

# Alleen offers synchroniseren
npm run sync -- --offers-only

# Verbose logging aanzetten (handig voor debuggen)
npm run sync -- --verbose

# Hulp en opties tonen
npm run sync -- --help
```

### Development Scripts

- `npm run build`: Compileer TypeScript naar JavaScript (`dist/` map).
- `npm test`: Draai de unit tests met Vitest.
- `npm run lint`: Controleer code kwaliteit met ESLint.
- `npm run typecheck`: Controleer TypeScript types zonder te compileren.

## ℹ️ Opmerking over Demo Data
Deze applicatie is momenteel geconfigureerd om te verbinden met de **Bol.com Retailer Demo API**. De applicatie haalt specifieke test-orders en test-offers op gebaseerd op een hardcoded lijst van ID's (te vinden in `src/services/bolApi.ts`). Dit is bedoeld voor demonstratie- en testdoeleinden.

## 📁 Project Structuur

```
src/
├── cli/          # CLI entrypoint en argument parsing
├── lib/          # Algemene utilities (config, logger)
├── services/     # Core logica (Auth, Bol API, Supabase)
└── types/        # TypeScript definities
```
