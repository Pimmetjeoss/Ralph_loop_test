/**
 * Bol.com Retailer API Types
 *
 * Type definitions for Bol.com Retailer API v10 responses.
 * Based on data-model.md specifications.
 */

// ============================================================================
// Authentication Types
// ============================================================================

/**
 * OAuth2 token response from Bol.com login endpoint.
 * Runtime only - not persisted to database.
 */
export interface AuthToken {
  accessToken: string;
  expiresAt: number; // Unix timestamp of expiration
  tokenType: 'Bearer';
}

/**
 * Raw token response from Bol.com token endpoint.
 */
export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number; // Seconds until expiration (~299)
}

// ============================================================================
// Order Types
// ============================================================================

/**
 * Time frame types for order delivery.
 */
export type TimeFrameType =
  | 'STANDARD'
  | 'EVENING'
  | 'APPOINTMENT'
  | 'SAMEDAY'
  | 'SUNDAY';

/**
 * Fulfilment method - Fulfilled By Bol.com or Fulfilled By Retailer.
 */
export type FulfilmentMethod = 'FBB' | 'FBR';

/**
 * Distribution party responsible for shipping.
 */
export type DistributionParty = 'BOL' | 'RETAILER';

/**
 * Individual item within a Bol.com order.
 */
export interface OrderItem {
  orderItemId: string;
  quantity: number;
  quantityShipped: number;
  quantityCancelled: number;
  unitPrice: number;
  totalPrice: number;
  timeFrameType: TimeFrameType;
  fulfilmentMethod: FulfilmentMethod;
  distributionParty: DistributionParty;
  cancellationRequest: boolean;
}

/**
 * Shipment address details.
 */
export interface ShipmentDetails {
  firstName?: string;
  surname?: string;
  streetName?: string;
  houseNumber?: string;
  houseNumberExtension?: string;
  zipCode?: string;
  city?: string;
  countryCode?: string;
  email?: string;
  deliveryPhoneNumber?: string;
}

/**
 * Billing address details.
 * May be "ANONYMISED" per GDPR.
 */
export interface BillingDetails {
  firstName?: string;
  surname?: string;
  streetName?: string;
  houseNumber?: string;
  houseNumberExtension?: string;
  zipCode?: string;
  city?: string;
  countryCode?: string;
  email?: string;
}

/**
 * Raw order response from Bol.com API.
 */
export interface Order {
  orderId: string;
  orderPlacedDateTime: string; // ISO 8601
  latestChangedDateTime?: string; // ISO 8601
  orderItems: OrderItem[];
  shipmentDetails?: ShipmentDetails;
  billingDetails?: BillingDetails;
}

/**
 * Database entity for orders stored in Supabase.
 * Table: bol_orders
 */
export interface BolOrder {
  order_id: string;
  order_placed_at: string; // ISO 8601
  last_changed_at: string | null;
  order_items: OrderItem[];
  shipment_details: ShipmentDetails | null;
  billing_details: BillingDetails | null;
  raw_response: Record<string, unknown>;
  synced_at: string; // ISO 8601
}

// ============================================================================
// Offer Types
// ============================================================================

/**
 * Condition category for offers.
 */
export type ConditionCategory = 'NEW' | 'SECONDHAND';

/**
 * Bundle price tier for volume discounts.
 */
export interface BundlePrice {
  quantity: number;
  price: number;
}

/**
 * Stock information for an offer.
 */
export interface Stock {
  amount: number;
  correctedStock: number;
  managedByRetailer: boolean;
}

/**
 * Fulfilment information for an offer.
 */
export interface Fulfilment {
  method: FulfilmentMethod;
  deliveryCode?: string;
}

/**
 * Raw offer response from Bol.com API.
 */
export interface Offer {
  offerId: string;
  reference?: string;
  ean?: string;
  conditionName?: string;
  conditionCategory?: ConditionCategory;
  onHoldByRetailer: boolean;
  bundlePrices: BundlePrice[];
  stock: Stock;
  fulfilment?: Fulfilment;
  mutationDateTime?: string; // ISO 8601
}

/**
 * Database entity for offers stored in Supabase.
 * Table: bol_offers
 */
export interface BolOffer {
  offer_id: string; // UUID format
  reference: string | null;
  ean: string | null;
  condition_name: string | null;
  condition_category: ConditionCategory | null;
  on_hold_by_retailer: boolean;
  bundle_prices: BundlePrice[];
  stock: Stock;
  fulfilment_method: FulfilmentMethod | null;
  mutation_at: string | null; // ISO 8601
  raw_response: Record<string, unknown>;
  synced_at: string; // ISO 8601
}

// ============================================================================
// API Error Types
// ============================================================================

/**
 * RFC 7807 Problem Details violation.
 */
export interface ProblemViolation {
  name: string;
  reason: string;
}

/**
 * RFC 7807 Problem Details error response from Bol.com API.
 */
export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
  violations?: ProblemViolation[];
}

// ============================================================================
// Transformation Helpers
// ============================================================================

/**
 * Transform API Order response to database BolOrder entity.
 */
export function transformOrderToDbEntity(
  order: Order,
  rawResponse: Record<string, unknown>
): BolOrder {
  return {
    order_id: order.orderId,
    order_placed_at: order.orderPlacedDateTime,
    last_changed_at: order.latestChangedDateTime ?? null,
    order_items: order.orderItems,
    shipment_details: order.shipmentDetails ?? null,
    billing_details: order.billingDetails ?? null,
    raw_response: rawResponse,
    synced_at: new Date().toISOString(),
  };
}

/**
 * Transform API Offer response to database BolOffer entity.
 */
export function transformOfferToDbEntity(
  offer: Offer,
  rawResponse: Record<string, unknown>
): BolOffer {
  return {
    offer_id: offer.offerId,
    reference: offer.reference ?? null,
    ean: offer.ean ?? null,
    condition_name: offer.conditionName ?? null,
    condition_category: offer.conditionCategory ?? null,
    on_hold_by_retailer: offer.onHoldByRetailer,
    bundle_prices: offer.bundlePrices,
    stock: offer.stock,
    fulfilment_method: offer.fulfilment?.method ?? null,
    mutation_at: offer.mutationDateTime ?? null,
    raw_response: rawResponse,
    synced_at: new Date().toISOString(),
  };
}
