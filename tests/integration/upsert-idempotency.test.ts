/**
 * Integration tests for upsert idempotency.
 *
 * Verifies that running sync twice does not create duplicate records.
 * This is a critical property of the sync process - it must be idempotent.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { loadConfig } from '../../src/lib/config.js';
import { getSupabaseClient, resetSupabaseClient } from '../../src/services/supabase.js';
import { fetchAndStoreOrders, fetchAndStoreOffers, TEST_ORDER_IDS, TEST_OFFER_IDS } from '../../src/services/bolApi.js';

describe('Upsert Idempotency', () => {
  beforeAll(() => {
    // Load configuration (required for Supabase client)
    loadConfig();
    // Reset client to ensure fresh state
    resetSupabaseClient();
  });

  it('should not create duplicate orders when sync runs twice', async () => {
    const client = getSupabaseClient();

    // Step 1: Count orders before first sync
    const { count: countBefore } = await client
      .from('bol_orders')
      .select('*', { count: 'exact', head: true });

    // Step 2: Run first sync
    const result1 = await fetchAndStoreOrders();
    expect(result1.successCount).toBeGreaterThanOrEqual(0);

    // Step 3: Count orders after first sync
    const { count: countAfterFirst } = await client
      .from('bol_orders')
      .select('*', { count: 'exact', head: true });

    // Step 4: Run second sync (should upsert, not insert)
    const result2 = await fetchAndStoreOrders();
    expect(result2.successCount).toBe(result1.successCount);

    // Step 5: Count orders after second sync
    const { count: countAfterSecond } = await client
      .from('bol_orders')
      .select('*', { count: 'exact', head: true });

    // Step 6: Verify no duplicates - count should be same after both syncs
    expect(countAfterSecond).toBe(countAfterFirst);

    // Also verify we have the expected number of unique orders
    // (accounting for any that may have been in DB before test)
    const expectedNewOrders = result1.successCount;
    const actualNewOrders = (countAfterFirst ?? 0) - (countBefore ?? 0);
    expect(actualNewOrders).toBe(expectedNewOrders);
  }, 60000); // Extended timeout for API calls

  it('should not create duplicate offers when sync runs twice', async () => {
    const client = getSupabaseClient();

    // Step 1: Count offers before first sync
    const { count: countBefore } = await client
      .from('bol_offers')
      .select('*', { count: 'exact', head: true });

    // Step 2: Run first sync
    const result1 = await fetchAndStoreOffers();
    expect(result1.successCount).toBeGreaterThanOrEqual(0);

    // Step 3: Count offers after first sync
    const { count: countAfterFirst } = await client
      .from('bol_offers')
      .select('*', { count: 'exact', head: true });

    // Step 4: Run second sync (should upsert, not insert)
    const result2 = await fetchAndStoreOffers();
    expect(result2.successCount).toBe(result1.successCount);

    // Step 5: Count offers after second sync
    const { count: countAfterSecond } = await client
      .from('bol_offers')
      .select('*', { count: 'exact', head: true });

    // Step 6: Verify no duplicates - count should be same after both syncs
    expect(countAfterSecond).toBe(countAfterFirst);

    // Also verify we have the expected number of unique offers
    const expectedNewOffers = result1.successCount;
    const actualNewOffers = (countAfterFirst ?? 0) - (countBefore ?? 0);
    expect(actualNewOffers).toBe(expectedNewOffers);
  }, 60000); // Extended timeout for API calls

  it('should update synced_at timestamp on subsequent upserts', async () => {
    const client = getSupabaseClient();

    // Run first sync
    await fetchAndStoreOrders();

    // Get a sample order's synced_at
    const { data: ordersBefore } = await client
      .from('bol_orders')
      .select('order_id, synced_at')
      .limit(1);

    if (ordersBefore && ordersBefore.length > 0) {
      const syncedAtBefore = ordersBefore[0].synced_at;

      // Wait a moment to ensure timestamp difference
      await new Promise(resolve => setTimeout(resolve, 100));

      // Run second sync
      await fetchAndStoreOrders();

      // Get the same order's synced_at after second sync
      const { data: ordersAfter } = await client
        .from('bol_orders')
        .select('synced_at')
        .eq('order_id', ordersBefore[0].order_id)
        .single();

      if (ordersAfter) {
        // synced_at should be updated (newer timestamp)
        expect(new Date(ordersAfter.synced_at).getTime())
          .toBeGreaterThan(new Date(syncedAtBefore).getTime());
      }
    }
  }, 60000);

  it('should maintain unique constraint on order_id', async () => {
    const client = getSupabaseClient();

    // Run sync multiple times
    await fetchAndStoreOrders();
    await fetchAndStoreOrders();
    await fetchAndStoreOrders();

    // Query for each test order ID and verify only one record exists
    for (const orderId of TEST_ORDER_IDS) {
      const { count } = await client
        .from('bol_orders')
        .select('order_id', { count: 'exact', head: true })
        .eq('order_id', orderId);

      // Should have at most 1 record per order_id
      // (0 if order wasn't found in API, 1 if it was)
      // count can be null if no rows match
      expect(count ?? 0).toBeLessThanOrEqual(1);
    }
  }, 60000);

  it('should maintain unique constraint on offer_id', async () => {
    const client = getSupabaseClient();

    // Run sync multiple times
    await fetchAndStoreOffers();
    await fetchAndStoreOffers();
    await fetchAndStoreOffers();

    // Query for each test offer ID and verify only one record exists
    for (const offerId of TEST_OFFER_IDS) {
      const { count } = await client
        .from('bol_offers')
        .select('offer_id', { count: 'exact', head: true })
        .eq('offer_id', offerId);

      // Should have at most 1 record per offer_id
      // (0 if offer wasn't found in API, 1 if it was)
      // count can be null if no rows match
      expect(count ?? 0).toBeLessThanOrEqual(1);
    }
  }, 60000);
});
