/**
 * Unit tests for Bol.com type transformation functions.
 *
 * Tests the transformOrderToDbEntity and transformOfferToDbEntity functions
 * that convert API responses to database entity format.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  transformOrderToDbEntity,
  transformOfferToDbEntity,
  type Order,
  type Offer,
  type OrderItem,
  type ShipmentDetails,
  type BillingDetails,
  type Stock,
  type BundlePrice,
  type Fulfilment,
} from '../../src/types/bol.js';

describe('bol-types transformations', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('transformOrderToDbEntity()', () => {
    it('should map all fields correctly', () => {
      const now = new Date('2024-01-15T10:30:00.000Z');
      vi.setSystemTime(now);

      const orderItems: OrderItem[] = [
        {
          orderItemId: 'item-001',
          quantity: 2,
          quantityShipped: 1,
          quantityCancelled: 0,
          unitPrice: 25.99,
          totalPrice: 51.98,
          timeFrameType: 'STANDARD',
          fulfilmentMethod: 'FBR',
          distributionParty: 'RETAILER',
          cancellationRequest: false,
        },
      ];

      const shipmentDetails: ShipmentDetails = {
        firstName: 'John',
        surname: 'Doe',
        streetName: 'Main Street',
        houseNumber: '123',
        houseNumberExtension: 'A',
        zipCode: '1234AB',
        city: 'Amsterdam',
        countryCode: 'NL',
        email: 'john.doe@example.com',
        deliveryPhoneNumber: '+31612345678',
      };

      const billingDetails: BillingDetails = {
        firstName: 'John',
        surname: 'Doe',
        streetName: 'Main Street',
        houseNumber: '123',
        zipCode: '1234AB',
        city: 'Amsterdam',
        countryCode: 'NL',
        email: 'john.doe@example.com',
      };

      const order: Order = {
        orderId: '1042823870',
        orderPlacedDateTime: '2024-01-14T09:00:00+01:00',
        latestChangedDateTime: '2024-01-14T12:30:00+01:00',
        orderItems,
        shipmentDetails,
        billingDetails,
      };

      const rawResponse = { ...order };

      const result = transformOrderToDbEntity(order, rawResponse);

      expect(result.order_id).toBe('1042823870');
      expect(result.order_placed_at).toBe('2024-01-14T09:00:00+01:00');
      expect(result.last_changed_at).toBe('2024-01-14T12:30:00+01:00');
      expect(result.order_items).toEqual(orderItems);
      expect(result.shipment_details).toEqual(shipmentDetails);
      expect(result.billing_details).toEqual(billingDetails);
      expect(result.raw_response).toEqual(rawResponse);
      expect(result.synced_at).toBe('2024-01-15T10:30:00.000Z');
    });

    it('should handle optional fields (null for missing)', () => {
      const now = new Date('2024-01-15T10:30:00.000Z');
      vi.setSystemTime(now);

      const orderItems: OrderItem[] = [
        {
          orderItemId: 'item-002',
          quantity: 1,
          quantityShipped: 0,
          quantityCancelled: 0,
          unitPrice: 10.00,
          totalPrice: 10.00,
          timeFrameType: 'EVENING',
          fulfilmentMethod: 'FBB',
          distributionParty: 'BOL',
          cancellationRequest: false,
        },
      ];

      // Order with minimal required fields - no optional fields
      const order: Order = {
        orderId: '1042831430',
        orderPlacedDateTime: '2024-01-14T08:00:00+01:00',
        orderItems,
        // No latestChangedDateTime
        // No shipmentDetails
        // No billingDetails
      };

      const rawResponse = { ...order };

      const result = transformOrderToDbEntity(order, rawResponse);

      expect(result.order_id).toBe('1042831430');
      expect(result.order_placed_at).toBe('2024-01-14T08:00:00+01:00');
      expect(result.last_changed_at).toBeNull();
      expect(result.order_items).toEqual(orderItems);
      expect(result.shipment_details).toBeNull();
      expect(result.billing_details).toBeNull();
      expect(result.raw_response).toEqual(rawResponse);
    });

    it('should set synced_at to current timestamp', () => {
      const now = new Date('2024-03-20T15:45:30.123Z');
      vi.setSystemTime(now);

      const order: Order = {
        orderId: 'test-order',
        orderPlacedDateTime: '2024-03-19T10:00:00Z',
        orderItems: [],
      };

      const result = transformOrderToDbEntity(order, {});

      expect(result.synced_at).toBe('2024-03-20T15:45:30.123Z');
    });

    it('should preserve order items array structure', () => {
      const now = new Date('2024-01-15T10:30:00.000Z');
      vi.setSystemTime(now);

      const orderItems: OrderItem[] = [
        {
          orderItemId: 'item-001',
          quantity: 2,
          quantityShipped: 2,
          quantityCancelled: 0,
          unitPrice: 15.00,
          totalPrice: 30.00,
          timeFrameType: 'SAMEDAY',
          fulfilmentMethod: 'FBR',
          distributionParty: 'RETAILER',
          cancellationRequest: false,
        },
        {
          orderItemId: 'item-002',
          quantity: 1,
          quantityShipped: 0,
          quantityCancelled: 1,
          unitPrice: 50.00,
          totalPrice: 50.00,
          timeFrameType: 'SUNDAY',
          fulfilmentMethod: 'FBB',
          distributionParty: 'BOL',
          cancellationRequest: true,
        },
      ];

      const order: Order = {
        orderId: 'multi-item-order',
        orderPlacedDateTime: '2024-01-14T09:00:00Z',
        orderItems,
      };

      const result = transformOrderToDbEntity(order, {});

      expect(result.order_items).toHaveLength(2);
      expect(result.order_items[0].orderItemId).toBe('item-001');
      expect(result.order_items[0].cancellationRequest).toBe(false);
      expect(result.order_items[1].orderItemId).toBe('item-002');
      expect(result.order_items[1].cancellationRequest).toBe(true);
    });
  });

  describe('transformOfferToDbEntity()', () => {
    it('should map all fields correctly', () => {
      const now = new Date('2024-01-15T11:00:00.000Z');
      vi.setSystemTime(now);

      const bundlePrices: BundlePrice[] = [
        { quantity: 1, price: 29.99 },
        { quantity: 5, price: 24.99 },
        { quantity: 10, price: 19.99 },
      ];

      const stock: Stock = {
        amount: 100,
        correctedStock: 95,
        managedByRetailer: true,
      };

      const fulfilment: Fulfilment = {
        method: 'FBR',
        deliveryCode: '24uurs-23',
      };

      const offer: Offer = {
        offerId: '13722de8-8182-d161-5422-4a0a1caab5c8',
        reference: 'MY-PRODUCT-001',
        ean: '8712345678901',
        conditionName: 'NEW',
        conditionCategory: 'NEW',
        onHoldByRetailer: false,
        bundlePrices,
        stock,
        fulfilment,
        mutationDateTime: '2024-01-14T14:30:00+01:00',
      };

      const rawResponse = { ...offer };

      const result = transformOfferToDbEntity(offer, rawResponse);

      expect(result.offer_id).toBe('13722de8-8182-d161-5422-4a0a1caab5c8');
      expect(result.reference).toBe('MY-PRODUCT-001');
      expect(result.ean).toBe('8712345678901');
      expect(result.condition_name).toBe('NEW');
      expect(result.condition_category).toBe('NEW');
      expect(result.on_hold_by_retailer).toBe(false);
      expect(result.bundle_prices).toEqual(bundlePrices);
      expect(result.stock).toEqual(stock);
      expect(result.fulfilment_method).toBe('FBR');
      expect(result.mutation_at).toBe('2024-01-14T14:30:00+01:00');
      expect(result.raw_response).toEqual(rawResponse);
      expect(result.synced_at).toBe('2024-01-15T11:00:00.000Z');
    });

    it('should extract fulfilment.method correctly', () => {
      const now = new Date('2024-01-15T11:00:00.000Z');
      vi.setSystemTime(now);

      const stock: Stock = {
        amount: 50,
        correctedStock: 50,
        managedByRetailer: false,
      };

      // Test FBB (Fulfilled By Bol.com)
      const offerFBB: Offer = {
        offerId: 'offer-fbb',
        onHoldByRetailer: false,
        bundlePrices: [],
        stock,
        fulfilment: {
          method: 'FBB',
          deliveryCode: '1-2d',
        },
      };

      const resultFBB = transformOfferToDbEntity(offerFBB, {});
      expect(resultFBB.fulfilment_method).toBe('FBB');

      // Test FBR (Fulfilled By Retailer)
      const offerFBR: Offer = {
        offerId: 'offer-fbr',
        onHoldByRetailer: false,
        bundlePrices: [],
        stock,
        fulfilment: {
          method: 'FBR',
        },
      };

      const resultFBR = transformOfferToDbEntity(offerFBR, {});
      expect(resultFBR.fulfilment_method).toBe('FBR');
    });

    it('should handle optional fields (null for missing)', () => {
      const now = new Date('2024-01-15T11:00:00.000Z');
      vi.setSystemTime(now);

      const stock: Stock = {
        amount: 25,
        correctedStock: 25,
        managedByRetailer: true,
      };

      // Offer with minimal required fields - no optional fields
      const offer: Offer = {
        offerId: 'minimal-offer',
        onHoldByRetailer: true,
        bundlePrices: [{ quantity: 1, price: 9.99 }],
        stock,
        // No reference
        // No ean
        // No conditionName
        // No conditionCategory
        // No fulfilment
        // No mutationDateTime
      };

      const rawResponse = { ...offer };

      const result = transformOfferToDbEntity(offer, rawResponse);

      expect(result.offer_id).toBe('minimal-offer');
      expect(result.reference).toBeNull();
      expect(result.ean).toBeNull();
      expect(result.condition_name).toBeNull();
      expect(result.condition_category).toBeNull();
      expect(result.on_hold_by_retailer).toBe(true);
      expect(result.bundle_prices).toEqual([{ quantity: 1, price: 9.99 }]);
      expect(result.stock).toEqual(stock);
      expect(result.fulfilment_method).toBeNull();
      expect(result.mutation_at).toBeNull();
      expect(result.raw_response).toEqual(rawResponse);
    });

    it('should handle fulfilment without method gracefully', () => {
      const now = new Date('2024-01-15T11:00:00.000Z');
      vi.setSystemTime(now);

      const stock: Stock = {
        amount: 10,
        correctedStock: 10,
        managedByRetailer: true,
      };

      // Offer with no fulfilment at all
      const offerNoFulfilment: Offer = {
        offerId: 'no-fulfilment-offer',
        onHoldByRetailer: false,
        bundlePrices: [],
        stock,
      };

      const result = transformOfferToDbEntity(offerNoFulfilment, {});

      expect(result.fulfilment_method).toBeNull();
    });

    it('should set synced_at to current timestamp', () => {
      const now = new Date('2024-05-10T08:15:45.789Z');
      vi.setSystemTime(now);

      const stock: Stock = {
        amount: 5,
        correctedStock: 5,
        managedByRetailer: true,
      };

      const offer: Offer = {
        offerId: 'timestamp-test-offer',
        onHoldByRetailer: false,
        bundlePrices: [],
        stock,
      };

      const result = transformOfferToDbEntity(offer, {});

      expect(result.synced_at).toBe('2024-05-10T08:15:45.789Z');
    });

    it('should preserve bundle prices array structure', () => {
      const now = new Date('2024-01-15T11:00:00.000Z');
      vi.setSystemTime(now);

      const bundlePrices: BundlePrice[] = [
        { quantity: 1, price: 99.99 },
        { quantity: 3, price: 89.99 },
        { quantity: 6, price: 79.99 },
        { quantity: 12, price: 69.99 },
      ];

      const stock: Stock = {
        amount: 200,
        correctedStock: 195,
        managedByRetailer: true,
      };

      const offer: Offer = {
        offerId: 'bundle-test',
        onHoldByRetailer: false,
        bundlePrices,
        stock,
      };

      const result = transformOfferToDbEntity(offer, {});

      expect(result.bundle_prices).toHaveLength(4);
      expect(result.bundle_prices[0]).toEqual({ quantity: 1, price: 99.99 });
      expect(result.bundle_prices[3]).toEqual({ quantity: 12, price: 69.99 });
    });

    it('should preserve stock structure with all fields', () => {
      const now = new Date('2024-01-15T11:00:00.000Z');
      vi.setSystemTime(now);

      const stock: Stock = {
        amount: 150,
        correctedStock: 142,
        managedByRetailer: false,
      };

      const offer: Offer = {
        offerId: 'stock-test',
        onHoldByRetailer: false,
        bundlePrices: [],
        stock,
      };

      const result = transformOfferToDbEntity(offer, {});

      expect(result.stock.amount).toBe(150);
      expect(result.stock.correctedStock).toBe(142);
      expect(result.stock.managedByRetailer).toBe(false);
    });

    it('should handle SECONDHAND condition category', () => {
      const now = new Date('2024-01-15T11:00:00.000Z');
      vi.setSystemTime(now);

      const stock: Stock = {
        amount: 3,
        correctedStock: 3,
        managedByRetailer: true,
      };

      const offer: Offer = {
        offerId: 'secondhand-offer',
        conditionName: 'Als nieuw',
        conditionCategory: 'SECONDHAND',
        onHoldByRetailer: false,
        bundlePrices: [{ quantity: 1, price: 49.99 }],
        stock,
      };

      const result = transformOfferToDbEntity(offer, {});

      expect(result.condition_name).toBe('Als nieuw');
      expect(result.condition_category).toBe('SECONDHAND');
    });
  });
});
