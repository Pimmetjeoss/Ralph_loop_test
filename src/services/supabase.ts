import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { getConfig } from '../lib/config.js';
import { getLogger } from '../lib/logger.js';
import {
  Order,
  BolOrder,
  transformOrderToDbEntity,
  Offer,
  BolOffer,
  transformOfferToDbEntity,
} from '../types/bol.js';

/**
 * Supabase client singleton instance.
 * Initialized lazily on first access.
 */
let supabaseClient: SupabaseClient | null = null;

/**
 * Gets the Supabase client instance, creating it if necessary.
 * Uses service role key for full database access (server-side only).
 *
 * @returns Supabase client instance
 */
export function getSupabaseClient(): SupabaseClient {
  if (!supabaseClient) {
    const config = getConfig();
    const logger = getLogger();

    supabaseClient = createClient(
      config.supabase.url,
      config.supabase.serviceRoleKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    logger.debug('Supabase client initialized', {
      url: config.supabase.url,
    });
  }

  return supabaseClient;
}

/**
 * Resets the Supabase client singleton.
 * Useful for testing to force re-initialization.
 */
export function resetSupabaseClient(): void {
  supabaseClient = null;
}

/**
 * Upserts an order to the bol_orders table.
 * Transforms the API response to database schema and uses
 * order_id as the conflict resolution key.
 *
 * @param order - The order from Bol.com API
 * @returns The upserted order record
 * @throws Error if the upsert operation fails
 */
export async function upsertOrder(order: Order): Promise<BolOrder> {
  const client = getSupabaseClient();
  const logger = getLogger();

  // Transform API response to database schema
  const dbOrder = transformOrderToDbEntity(order, order as unknown as Record<string, unknown>);

  logger.debug('Upserting order', { orderId: dbOrder.order_id });

  const { data, error } = await client
    .from('bol_orders')
    .upsert(dbOrder, { onConflict: 'order_id' })
    .select()
    .single();

  if (error) {
    logger.error('Failed to upsert order', {
      orderId: dbOrder.order_id,
      error: error.message,
      code: error.code,
    });
    throw new Error(`Failed to upsert order ${dbOrder.order_id}: ${error.message}`);
  }

  logger.info('Order upserted successfully', { orderId: dbOrder.order_id });

  return data as BolOrder;
}

/**
 * Upserts an offer to the bol_offers table.
 * Transforms the API response to database schema and uses
 * offer_id as the conflict resolution key.
 *
 * @param offer - The offer from Bol.com API
 * @returns The upserted offer record
 * @throws Error if the upsert operation fails
 */
export async function upsertOffer(offer: Offer): Promise<BolOffer> {
  const client = getSupabaseClient();
  const logger = getLogger();

  // Transform API response to database schema
  const dbOffer = transformOfferToDbEntity(offer, offer as unknown as Record<string, unknown>);

  logger.debug('Upserting offer', { offerId: dbOffer.offer_id });

  const { data, error } = await client
    .from('bol_offers')
    .upsert(dbOffer, { onConflict: 'offer_id' })
    .select()
    .single();

  if (error) {
    logger.error('Failed to upsert offer', {
      offerId: dbOffer.offer_id,
      error: error.message,
      code: error.code,
    });
    throw new Error(`Failed to upsert offer ${dbOffer.offer_id}: ${error.message}`);
  }

  logger.info('Offer upserted successfully', { offerId: dbOffer.offer_id });

  return data as BolOffer;
}
