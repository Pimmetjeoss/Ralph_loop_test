/**
 * Unit tests for the bolApi module.
 *
 * Tests RFC 7807 Problem Details parsing, rate limit handling, and API operations.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { AxiosError, AxiosInstance } from 'axios';
import type { Order, Offer, ProblemDetails } from '../../src/types/bol.js';

// Mock dotenv to prevent loading .env file during tests
vi.mock('dotenv', () => ({
  config: vi.fn(() => ({ parsed: {} })),
}));

// Mock axios - use real isAxiosError implementation
vi.mock('axios', async (importOriginal) => {
  const actual = await importOriginal<typeof import('axios')>();
  return {
    ...actual,
    default: {
      ...actual.default,
      create: vi.fn(() => ({
        get: vi.fn(),
        post: vi.fn(),
        interceptors: {
          request: { use: vi.fn() },
          response: { use: vi.fn() },
        },
      })),
      // Use actual isAxiosError but make it work with our mock errors
      isAxiosError: (error: unknown): boolean => {
        return (error as { isAxiosError?: boolean })?.isAxiosError === true;
      },
    },
    // Named export
    isAxiosError: (error: unknown): boolean => {
      return (error as { isAxiosError?: boolean })?.isAxiosError === true;
    },
  };
});

// Mock config module
vi.mock('../../src/lib/config.js', () => ({
  getConfig: vi.fn(() => ({
    bol: {
      clientId: 'test-client-id',
      clientSecret: 'test-client-secret',
    },
    supabase: {
      url: 'https://test.supabase.co',
      serviceRoleKey: 'test-key',
    },
  })),
}));

// Mock logger module
vi.mock('../../src/lib/logger.js', () => ({
  getLogger: vi.fn(() => ({
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  })),
}));

// Mock auth module
vi.mock('../../src/services/auth.js', () => ({
  getToken: vi.fn(() =>
    Promise.resolve({
      accessToken: 'test-token',
      expiresAt: Date.now() + 299000,
    })
  ),
}));

// Mock supabase module
vi.mock('../../src/services/supabase.js', () => ({
  upsertOrder: vi.fn(() => Promise.resolve()),
  upsertOffer: vi.fn(() => Promise.resolve()),
}));

// Import axios and the module under test after mocking
import axios from 'axios';
import {
  parseRetryAfter,
  parseProblemDetails,
  createSyntheticProblemDetails,
  withRateLimitHandling,
  getOrder,
  getOffer,
  resetBolApiClient,
  getBolApiClient,
  BolApiError,
} from '../../src/services/bolApi.js';

describe('bolApi module', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetBolApiClient();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    resetBolApiClient();
  });

  describe('parseRetryAfter()', () => {
    it('should parse numeric seconds value', () => {
      const result = parseRetryAfter('5');
      expect(result).toBe(5000); // 5 seconds in ms
    });

    it('should parse HTTP-date format', () => {
      // Use real timers for date parsing test
      vi.useRealTimers();
      const now = Date.now();

      // Set retry-after to 10 seconds in the future
      const futureDate = new Date(now + 10000);
      const httpDate = futureDate.toUTCString();

      const result = parseRetryAfter(httpDate);
      // Allow tolerance due to execution time
      expect(result).toBeGreaterThanOrEqual(9000);
      expect(result).toBeLessThanOrEqual(10100);
    });

    it('should return default for missing header', () => {
      const result = parseRetryAfter(undefined);
      expect(result).toBe(1000); // DEFAULT_RETRY_DELAY_MS
    });

    it('should return default for invalid header', () => {
      const result = parseRetryAfter('invalid-value-xyz');
      expect(result).toBe(1000); // DEFAULT_RETRY_DELAY_MS
    });

    it('should cap delay at MAX_RETRY_DELAY_MS (5 minutes)', () => {
      // 600 seconds = 10 minutes, should be capped at 5 minutes
      const result = parseRetryAfter('600');
      expect(result).toBe(300000); // MAX_RETRY_DELAY_MS (5 minutes)
    });

    it('should handle zero seconds', () => {
      const result = parseRetryAfter('0');
      expect(result).toBe(0);
    });

    it('should handle negative seconds by trying HTTP-date fallback', () => {
      // The implementation checks for >= 0, so -5 fails that check
      // Then it tries parsing as HTTP-date. '-5' parses to a date in the past,
      // so it returns 0 (retry immediately)
      const result = parseRetryAfter('-5');
      // -5 gets parsed as a date (likely 1970-01-01), which is in the past
      expect(result).toBe(0); // Past dates return 0
    });

    it('should return 0 for HTTP-date in the past', () => {
      vi.useRealTimers();
      const now = Date.now();

      // Set retry-after to 10 seconds in the past
      const pastDate = new Date(now - 10000);
      const httpDate = pastDate.toUTCString();

      const result = parseRetryAfter(httpDate);
      expect(result).toBe(0); // Past dates should retry immediately
    });
  });

  describe('parseProblemDetails()', () => {
    it('should validate RFC 7807 required fields (type, title, status)', () => {
      const validProblem = {
        type: 'https://api.bol.com/problems/not-found',
        title: 'Not Found',
        status: 404,
      };

      const result = parseProblemDetails(validProblem);

      expect(result).toBeDefined();
      expect(result?.type).toBe('https://api.bol.com/problems/not-found');
      expect(result?.title).toBe('Not Found');
      expect(result?.status).toBe(404);
    });

    it('should handle optional fields correctly', () => {
      const problemWithOptionals = {
        type: 'https://api.bol.com/problems/bad-request',
        title: 'Bad Request',
        status: 400,
        detail: 'The request body is invalid',
        violations: [
          { name: 'field1', reason: 'required' },
          { name: 'field2', reason: 'invalid format' },
        ],
      };

      const result = parseProblemDetails(problemWithOptionals);

      expect(result).toBeDefined();
      expect(result?.detail).toBe('The request body is invalid');
      expect(result?.violations).toHaveLength(2);
      expect(result?.violations?.[0]).toEqual({ name: 'field1', reason: 'required' });
    });

    it('should return undefined for missing type', () => {
      const invalidProblem = {
        title: 'Not Found',
        status: 404,
      };

      const result = parseProblemDetails(invalidProblem);
      expect(result).toBeUndefined();
    });

    it('should return undefined for missing title', () => {
      const invalidProblem = {
        type: 'https://api.bol.com/problems/not-found',
        status: 404,
      };

      const result = parseProblemDetails(invalidProblem);
      expect(result).toBeUndefined();
    });

    it('should return undefined for missing status', () => {
      const invalidProblem = {
        type: 'https://api.bol.com/problems/not-found',
        title: 'Not Found',
      };

      const result = parseProblemDetails(invalidProblem);
      expect(result).toBeUndefined();
    });

    it('should return undefined for null input', () => {
      const result = parseProblemDetails(null);
      expect(result).toBeUndefined();
    });

    it('should return undefined for non-object input', () => {
      expect(parseProblemDetails('string')).toBeUndefined();
      expect(parseProblemDetails(123)).toBeUndefined();
      expect(parseProblemDetails(true)).toBeUndefined();
      expect(parseProblemDetails(undefined)).toBeUndefined();
    });

    it('should return undefined for invalid type field type', () => {
      const invalidProblem = {
        type: 123, // should be string
        title: 'Not Found',
        status: 404,
      };

      const result = parseProblemDetails(invalidProblem);
      expect(result).toBeUndefined();
    });

    it('should return undefined for invalid status field type', () => {
      const invalidProblem = {
        type: 'https://api.bol.com/problems/not-found',
        title: 'Not Found',
        status: '404', // should be number
      };

      const result = parseProblemDetails(invalidProblem);
      expect(result).toBeUndefined();
    });

    it('should return undefined for invalid detail field type', () => {
      const invalidProblem = {
        type: 'https://api.bol.com/problems/not-found',
        title: 'Not Found',
        status: 404,
        detail: 123, // should be string
      };

      const result = parseProblemDetails(invalidProblem);
      expect(result).toBeUndefined();
    });

    it('should return undefined for invalid violations array', () => {
      const invalidProblem = {
        type: 'https://api.bol.com/problems/not-found',
        title: 'Not Found',
        status: 404,
        violations: 'not-an-array',
      };

      const result = parseProblemDetails(invalidProblem);
      expect(result).toBeUndefined();
    });

    it('should skip invalid violation entries but continue parsing', () => {
      const problemWithInvalidViolations = {
        type: 'https://api.bol.com/problems/bad-request',
        title: 'Bad Request',
        status: 400,
        violations: [
          { name: 'valid', reason: 'valid reason' },
          { name: 123, reason: 'invalid name type' }, // invalid - should be skipped
          { name: 'valid2', reason: 'another valid' },
          null, // invalid - should be skipped
        ],
      };

      const result = parseProblemDetails(problemWithInvalidViolations);

      expect(result).toBeDefined();
      expect(result?.violations).toHaveLength(2);
      expect(result?.violations?.[0]).toEqual({ name: 'valid', reason: 'valid reason' });
      expect(result?.violations?.[1]).toEqual({ name: 'valid2', reason: 'another valid' });
    });
  });

  describe('createSyntheticProblemDetails()', () => {
    it('should create valid RFC 7807 structure', () => {
      const result = createSyntheticProblemDetails(500, 'Server error occurred');

      expect(result).toMatchObject({
        type: 'https://api.bol.com/problems/unknown',
        title: 'Internal Server Error',
        status: 500,
        detail: 'Server error occurred',
      });
    });

    it('should map common status codes to titles', () => {
      expect(createSyntheticProblemDetails(400, 'test').title).toBe('Bad Request');
      expect(createSyntheticProblemDetails(401, 'test').title).toBe('Unauthorized');
      expect(createSyntheticProblemDetails(403, 'test').title).toBe('Forbidden');
      expect(createSyntheticProblemDetails(404, 'test').title).toBe('Not Found');
      expect(createSyntheticProblemDetails(429, 'test').title).toBe('Too Many Requests');
      expect(createSyntheticProblemDetails(500, 'test').title).toBe('Internal Server Error');
      expect(createSyntheticProblemDetails(503, 'test').title).toBe('Service Unavailable');
    });

    it('should use "Error" for unknown status codes', () => {
      expect(createSyntheticProblemDetails(418, 'test').title).toBe('Error');
      expect(createSyntheticProblemDetails(599, 'test').title).toBe('Error');
    });

    it('should preserve the provided message in detail', () => {
      const result = createSyntheticProblemDetails(400, 'Custom error message');
      expect(result.detail).toBe('Custom error message');
    });
  });

  describe('withRateLimitHandling()', () => {
    it('should return result on successful request', async () => {
      const mockFn = vi.fn().mockResolvedValue({ data: 'success' });

      const result = await withRateLimitHandling(mockFn);

      expect(result).toEqual({ data: 'success' });
      expect(mockFn).toHaveBeenCalledTimes(1);
    });

    it('should retry on 429 with Retry-After header', async () => {
      const error429 = new Error('Rate limited') as AxiosError & { isAxiosError: boolean };
      error429.response = {
        status: 429,
        statusText: 'Too Many Requests',
        data: {},
        headers: { 'retry-after': '2' },
        config: {} as never,
      };
      error429.isAxiosError = true;

      const mockFn = vi
        .fn()
        .mockRejectedValueOnce(error429)
        .mockResolvedValueOnce({ data: 'success after retry' });

      const resultPromise = withRateLimitHandling(mockFn);

      // Advance timer for retry delay (2 seconds from Retry-After)
      await vi.advanceTimersByTimeAsync(2000);

      const result = await resultPromise;

      expect(result).toEqual({ data: 'success after retry' });
      expect(mockFn).toHaveBeenCalledTimes(2);
    });

    it('should throw after max retries exceeded', async () => {
      const error429 = new Error('Rate limited') as AxiosError & { isAxiosError: boolean };
      error429.response = {
        status: 429,
        statusText: 'Too Many Requests',
        data: {},
        headers: { 'retry-after': '1' },
        config: {} as never,
      };
      error429.isAxiosError = true;

      const mockFn = vi.fn().mockRejectedValue(error429);

      let caughtError: Error | undefined;
      const resultPromise = withRateLimitHandling(mockFn, { maxRetries: 2 }).catch((e) => {
        caughtError = e as Error;
      });

      // Advance through all retries
      await vi.runAllTimersAsync();

      await resultPromise;

      expect(caughtError).toBeDefined();
      expect(mockFn).toHaveBeenCalledTimes(3); // initial + 2 retries
    });

    it('should throw immediately for non-429 errors', async () => {
      const error500 = new Error('Server error') as AxiosError & { isAxiosError: boolean };
      error500.response = {
        status: 500,
        statusText: 'Internal Server Error',
        data: {},
        headers: {},
        config: {} as never,
      };
      error500.isAxiosError = true;

      const mockFn = vi.fn().mockRejectedValue(error500);

      await expect(withRateLimitHandling(mockFn)).rejects.toThrow('Server error');
      expect(mockFn).toHaveBeenCalledTimes(1);
    });

    it('should throw immediately for non-axios errors', async () => {
      const regularError = new Error('Network error');
      // Ensure isAxiosError is not set
      const mockFn = vi.fn().mockRejectedValue(regularError);

      await expect(withRateLimitHandling(mockFn)).rejects.toThrow('Network error');
      expect(mockFn).toHaveBeenCalledTimes(1);
    });

    it('should respect custom maxRetries option', async () => {
      const error429 = new Error('Rate limited') as AxiosError & { isAxiosError: boolean };
      error429.response = {
        status: 429,
        statusText: 'Too Many Requests',
        data: {},
        headers: { 'retry-after': '1' },
        config: {} as never,
      };
      error429.isAxiosError = true;

      const mockFn = vi.fn().mockRejectedValue(error429);

      const resultPromise = withRateLimitHandling(mockFn, { maxRetries: 1 }).catch(() => {
        // Expected to fail
      });

      await vi.runAllTimersAsync();
      await resultPromise;

      // Should have initial call + 1 retry = 2 calls total
      expect(mockFn).toHaveBeenCalledTimes(2);
    });
  });

  describe('getOrder()', () => {
    let mockClient: { get: ReturnType<typeof vi.fn> };

    beforeEach(() => {
      mockClient = {
        get: vi.fn(),
      };

      // Setup axios.create mock to return our mock client
      vi.mocked(axios.create).mockReturnValue({
        get: mockClient.get,
        post: vi.fn(),
        interceptors: {
          request: { use: vi.fn() },
          response: { use: vi.fn() },
        },
      } as unknown as AxiosInstance);

      // Reset client to trigger new creation
      resetBolApiClient();
    });

    it('should return success result with order data', async () => {
      const mockOrder: Order = {
        orderId: '1042823870',
        orderPlacedDateTime: '2023-01-15T10:30:00+01:00',
        orderItems: [
          {
            orderItemId: 'item-1',
            ean: '1234567890123',
            quantity: 2,
            quantityShipped: 0,
            quantityCancelled: 0,
            unitPrice: 19.99,
            commission: 2.0,
            fulfilmentMethod: 'FBR',
            cancellationRequest: false,
          },
        ],
      };

      mockClient.get.mockResolvedValueOnce({
        data: mockOrder,
        status: 200,
      });

      // Get the client (triggers creation with our mock)
      getBolApiClient();

      const result = await getOrder('1042823870');

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.order.orderId).toBe('1042823870');
        expect(result.order.orderItems).toHaveLength(1);
      }
    });

    it('should return notFound for 404 response', async () => {
      const error404 = new Error('Not Found') as AxiosError & {
        problemDetails?: ProblemDetails;
        isAxiosError: boolean;
      };
      error404.response = {
        status: 404,
        statusText: 'Not Found',
        data: {
          type: 'https://api.bol.com/problems/not-found',
          title: 'Not Found',
          status: 404,
          detail: 'Order not found',
        },
        headers: {},
        config: {} as never,
      };
      error404.isAxiosError = true;
      error404.problemDetails = {
        type: 'https://api.bol.com/problems/not-found',
        title: 'Not Found',
        status: 404,
        detail: 'Order not found',
      };

      mockClient.get.mockRejectedValueOnce(error404);

      // Get the client (triggers creation with our mock)
      getBolApiClient();

      const result = await getOrder('nonexistent-order');

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.notFound).toBe(true);
      }
    });

    it('should return error result for other API errors', async () => {
      const error500 = new Error('Server Error') as AxiosError & {
        problemDetails?: ProblemDetails;
        isAxiosError: boolean;
      };
      error500.response = {
        status: 500,
        statusText: 'Internal Server Error',
        data: {},
        headers: {},
        config: {} as never,
      };
      error500.isAxiosError = true;
      error500.problemDetails = {
        type: 'https://api.bol.com/problems/unknown',
        title: 'Internal Server Error',
        status: 500,
        detail: 'Server Error',
      };

      mockClient.get.mockRejectedValueOnce(error500);

      // Get the client (triggers creation with our mock)
      getBolApiClient();

      const result = await getOrder('1042823870');

      expect(result.success).toBe(false);
      if (!result.success && !result.notFound) {
        expect(result.error).toBeInstanceOf(BolApiError);
        expect(result.error.statusCode).toBe(500);
      }
    });
  });

  describe('getOffer()', () => {
    let mockClient: { get: ReturnType<typeof vi.fn> };

    beforeEach(() => {
      mockClient = {
        get: vi.fn(),
      };

      // Setup axios.create mock to return our mock client
      vi.mocked(axios.create).mockReturnValue({
        get: mockClient.get,
        post: vi.fn(),
        interceptors: {
          request: { use: vi.fn() },
          response: { use: vi.fn() },
        },
      } as unknown as AxiosInstance);

      // Reset client to trigger new creation
      resetBolApiClient();
    });

    it('should return success result with offer data', async () => {
      const mockOffer: Offer = {
        offerId: '13722de8-8182-d161-5422-4a0a1caab5c8',
        ean: '1234567890123',
        reference: 'REF-001',
        onHoldByRetailer: false,
        unknownProductTitle: 'Test Product',
        pricing: {
          bundlePrices: [
            {
              quantity: 1,
              unitPrice: 29.99,
            },
          ],
        },
        stock: {
          amount: 100,
          correctedStock: 100,
          managedByRetailer: true,
        },
        fulfilment: {
          method: 'FBR',
          deliveryCode: '24uurs-21',
        },
        condition: {
          name: 'NEW',
        },
        notPublishableReasons: [],
      };

      mockClient.get.mockResolvedValueOnce({
        data: mockOffer,
        status: 200,
      });

      // Get the client (triggers creation with our mock)
      getBolApiClient();

      const result = await getOffer('13722de8-8182-d161-5422-4a0a1caab5c8');

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.offer.offerId).toBe('13722de8-8182-d161-5422-4a0a1caab5c8');
        expect(result.offer.ean).toBe('1234567890123');
        expect(result.offer.stock.amount).toBe(100);
      }
    });

    it('should return notFound for 404 response', async () => {
      const error404 = new Error('Not Found') as AxiosError & {
        problemDetails?: ProblemDetails;
        isAxiosError: boolean;
      };
      error404.response = {
        status: 404,
        statusText: 'Not Found',
        data: {
          type: 'https://api.bol.com/problems/not-found',
          title: 'Not Found',
          status: 404,
          detail: 'Offer not found',
        },
        headers: {},
        config: {} as never,
      };
      error404.isAxiosError = true;
      error404.problemDetails = {
        type: 'https://api.bol.com/problems/not-found',
        title: 'Not Found',
        status: 404,
        detail: 'Offer not found',
      };

      mockClient.get.mockRejectedValueOnce(error404);

      // Get the client (triggers creation with our mock)
      getBolApiClient();

      const result = await getOffer('nonexistent-offer');

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.notFound).toBe(true);
      }
    });

    it('should return error result for other API errors', async () => {
      const error500 = new Error('Server Error') as AxiosError & {
        problemDetails?: ProblemDetails;
        isAxiosError: boolean;
      };
      error500.response = {
        status: 500,
        statusText: 'Internal Server Error',
        data: {},
        headers: {},
        config: {} as never,
      };
      error500.isAxiosError = true;
      error500.problemDetails = {
        type: 'https://api.bol.com/problems/unknown',
        title: 'Internal Server Error',
        status: 500,
        detail: 'Server Error',
      };

      mockClient.get.mockRejectedValueOnce(error500);

      // Get the client (triggers creation with our mock)
      getBolApiClient();

      const result = await getOffer('13722de8-8182-d161-5422-4a0a1caab5c8');

      expect(result.success).toBe(false);
      if (!result.success && !result.notFound) {
        expect(result.error).toBeInstanceOf(BolApiError);
        expect(result.error.statusCode).toBe(500);
      }
    });
  });

  describe('BolApiError class', () => {
    it('should have correct name property', () => {
      const error = new BolApiError('test message', 404);
      expect(error.name).toBe('BolApiError');
    });

    it('should store statusCode', () => {
      const error = new BolApiError('test message', 500);
      expect(error.statusCode).toBe(500);
    });

    it('should store problemDetails', () => {
      const problemDetails: ProblemDetails = {
        type: 'https://api.bol.com/problems/test',
        title: 'Test Error',
        status: 400,
        detail: 'Test detail',
      };
      const error = new BolApiError('test message', 400, problemDetails);
      expect(error.problemDetails).toEqual(problemDetails);
    });

    it('should handle undefined statusCode', () => {
      const error = new BolApiError('test message', undefined);
      expect(error.statusCode).toBeUndefined();
    });

    it('should be instanceof Error', () => {
      const error = new BolApiError('test message', 404);
      expect(error).toBeInstanceOf(Error);
    });
  });
});
