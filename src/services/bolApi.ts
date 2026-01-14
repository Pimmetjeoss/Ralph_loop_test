import axios, { AxiosInstance, AxiosError } from 'axios';
import { getToken } from './auth.js';
import { upsertOrder, upsertOffer } from './supabase.js';
import { getLogger } from '../lib/logger.js';
import type { ProblemDetails, ProblemViolation } from '../types/bol.js';

/**
 * Parses a response body as RFC 7807 Problem Details format.
 * Validates the structure and returns a properly typed ProblemDetails object,
 * or undefined if the response doesn't conform to the format.
 *
 * RFC 7807 defines these standard members:
 * - type (string): A URI reference that identifies the problem type
 * - title (string): A short, human-readable summary of the problem type
 * - status (number): The HTTP status code
 * - detail (string, optional): A human-readable explanation specific to this occurrence
 * - instance (string, optional): A URI reference that identifies the specific occurrence
 *
 * Bol.com extensions:
 * - violations (array, optional): List of validation violations
 *
 * @param data - The response data to parse
 * @returns Parsed ProblemDetails or undefined if not valid RFC 7807 format
 */
export function parseProblemDetails(data: unknown): ProblemDetails | undefined {
  // Must be a non-null object
  if (data === null || typeof data !== 'object') {
    return undefined;
  }

  const obj = data as Record<string, unknown>;

  // RFC 7807 requires 'type' and 'title' as minimum (though status is commonly included)
  // We require at least type, title, and status for proper problem details
  if (
    typeof obj.type !== 'string' ||
    typeof obj.title !== 'string' ||
    typeof obj.status !== 'number'
  ) {
    return undefined;
  }

  // Validate optional detail field
  if (obj.detail !== undefined && typeof obj.detail !== 'string') {
    return undefined;
  }

  // Validate optional violations array (Bol.com extension)
  let violations: ProblemViolation[] | undefined;
  if (obj.violations !== undefined) {
    if (!Array.isArray(obj.violations)) {
      return undefined;
    }
    violations = [];
    for (const v of obj.violations) {
      if (
        v === null ||
        typeof v !== 'object' ||
        typeof (v as Record<string, unknown>).name !== 'string' ||
        typeof (v as Record<string, unknown>).reason !== 'string'
      ) {
        // If violations array contains invalid entries, skip them but continue
        continue;
      }
      violations.push({
        name: (v as Record<string, unknown>).name as string,
        reason: (v as Record<string, unknown>).reason as string,
      });
    }
  }

  return {
    type: obj.type,
    title: obj.title,
    status: obj.status,
    detail: obj.detail as string | undefined,
    violations,
  };
}

/**
 * Creates an RFC 7807 Problem Details object for cases where the API
 * returns an error without proper problem format.
 *
 * @param statusCode - HTTP status code
 * @param message - Error message
 * @returns Synthetic ProblemDetails object
 */
export function createSyntheticProblemDetails(
  statusCode: number,
  message: string
): ProblemDetails {
  return {
    type: 'https://api.bol.com/problems/unknown',
    title: getStatusTitle(statusCode),
    status: statusCode,
    detail: message,
  };
}

/**
 * Gets a human-readable title for an HTTP status code.
 *
 * @param statusCode - HTTP status code
 * @returns Human-readable title
 */
function getStatusTitle(statusCode: number): string {
  const titles: Record<number, string> = {
    400: 'Bad Request',
    401: 'Unauthorized',
    403: 'Forbidden',
    404: 'Not Found',
    405: 'Method Not Allowed',
    408: 'Request Timeout',
    429: 'Too Many Requests',
    500: 'Internal Server Error',
    502: 'Bad Gateway',
    503: 'Service Unavailable',
    504: 'Gateway Timeout',
  };
  return titles[statusCode] ?? 'Error';
}

/**
 * Bol.com Retailer API Demo environment base URL.
 */
const BASE_URL = 'https://api.bol.com/retailer-demo/';

/**
 * API version media type for Bol.com Retailer API v10.
 */
const API_MEDIA_TYPE = 'application/vnd.retailer.v10+json';

/**
 * Custom error class for Bol.com API errors.
 * Includes RFC 7807 Problem Details when available.
 */
export class BolApiError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number | undefined,
    public readonly problemDetails?: ProblemDetails
  ) {
    super(message);
    this.name = 'BolApiError';
  }
}

/**
 * Creates an axios instance configured for Bol.com Retailer API.
 *
 * Configuration:
 * - Base URL: https://api.bol.com/retailer-demo/
 * - Headers: Accept and Content-Type set to application/vnd.retailer.v10+json
 * - Request interceptor: Injects Bearer token from auth service
 * - Response interceptor: Handles errors and logs requests
 *
 * @returns Configured axios instance
 */
function createBolApiClient(): AxiosInstance {
  const logger = getLogger();

  const client = axios.create({
    baseURL: BASE_URL,
    headers: {
      'Accept': API_MEDIA_TYPE,
      'Content-Type': API_MEDIA_TYPE,
    },
    timeout: 30000, // 30 second timeout
  });

  // Request interceptor: inject Bearer token
  client.interceptors.request.use(
    async (config) => {
      const token = await getToken();
      config.headers.Authorization = `Bearer ${token.accessToken}`;

      logger.debug('Making Bol.com API request', {
        method: config.method?.toUpperCase(),
        url: config.url,
        baseURL: config.baseURL,
      });

      return config;
    },
    (error) => {
      logger.error('Request interceptor error', { error: error.message });
      return Promise.reject(error);
    }
  );

  // Response interceptor: log responses and handle errors
  client.interceptors.response.use(
    (response) => {
      logger.debug('Bol.com API response received', {
        status: response.status,
        url: response.config.url,
      });
      return response;
    },
    (error: AxiosError) => {
      const statusCode = error.response?.status;

      // Parse response data as RFC 7807 Problem Details
      // If parsing fails, create synthetic problem details
      let problemDetails: ProblemDetails | undefined = parseProblemDetails(error.response?.data);

      if (!problemDetails && statusCode !== undefined) {
        // Response didn't have valid RFC 7807 format, create synthetic problem details
        problemDetails = createSyntheticProblemDetails(statusCode, error.message);
        logger.debug('Created synthetic problem details for non-RFC 7807 response', {
          statusCode,
          originalData: error.response?.data,
        });
      }

      logger.error('Bol.com API error', {
        status: statusCode,
        url: error.config?.url,
        error: error.message,
        problemDetails: problemDetails,
      });

      // Attach parsed problem details to the error for downstream handling
      (error as AxiosError & { problemDetails?: ProblemDetails }).problemDetails = problemDetails;

      return Promise.reject(error);
    }
  );

  return client;
}

/**
 * Default maximum number of retries for rate-limited requests.
 */
const DEFAULT_MAX_RETRIES = 3;

/**
 * Default delay in milliseconds when Retry-After header is not present.
 */
const DEFAULT_RETRY_DELAY_MS = 1000;

/**
 * Maximum delay in milliseconds to wait for retry (5 minutes).
 */
const MAX_RETRY_DELAY_MS = 300000;

// Singleton axios instance for Bol.com API
let apiClient: AxiosInstance | null = null;

/**
 * Gets the Bol.com API client instance.
 * Creates a new instance if one doesn't exist.
 *
 * @returns Configured axios instance for Bol.com API
 */
export function getBolApiClient(): AxiosInstance {
  if (!apiClient) {
    apiClient = createBolApiClient();
  }
  return apiClient;
}

/**
 * Resets the API client instance.
 * Useful for testing or when reconfiguration is needed.
 */
export function resetBolApiClient(): void {
  apiClient = null;
}

/**
 * Parses the Retry-After header value from a 429 response.
 * Supports both delay-seconds and HTTP-date formats as per RFC 7231.
 *
 * @param retryAfterValue - The value of the Retry-After header
 * @returns Delay in milliseconds to wait before retrying
 */
export function parseRetryAfter(retryAfterValue: string | undefined): number {
  if (!retryAfterValue) {
    return DEFAULT_RETRY_DELAY_MS;
  }

  // Try parsing as number (delay-seconds)
  const seconds = parseInt(retryAfterValue, 10);
  if (!isNaN(seconds) && seconds >= 0) {
    const delayMs = seconds * 1000;
    return Math.min(delayMs, MAX_RETRY_DELAY_MS);
  }

  // Try parsing as HTTP-date
  const date = new Date(retryAfterValue);
  if (!isNaN(date.getTime())) {
    const delayMs = date.getTime() - Date.now();
    if (delayMs > 0) {
      return Math.min(delayMs, MAX_RETRY_DELAY_MS);
    }
    // If the date is in the past, retry immediately
    return 0;
  }

  // Could not parse, use default
  return DEFAULT_RETRY_DELAY_MS;
}

/**
 * Delays execution for the specified number of milliseconds.
 *
 * @param ms - Milliseconds to delay
 * @returns Promise that resolves after the delay
 */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Options for rate-limited API requests.
 */
export interface RateLimitOptions {
  /** Maximum number of retries for 429 responses. Defaults to 3. */
  maxRetries?: number;
}

/**
 * Executes an API request with rate limit handling.
 * Automatically retries on 429 responses, respecting the Retry-After header.
 *
 * @param requestFn - Function that performs the actual API request
 * @param options - Rate limit handling options
 * @returns The result of the request function
 * @throws Re-throws the error if max retries exceeded or non-429 error
 *
 * @example
 * ```typescript
 * const result = await withRateLimitHandling(
 *   () => client.get('/orders/123'),
 *   { maxRetries: 3 }
 * );
 * ```
 */
export async function withRateLimitHandling<T>(
  requestFn: () => Promise<T>,
  options: RateLimitOptions = {}
): Promise<T> {
  const { maxRetries = DEFAULT_MAX_RETRIES } = options;
  const logger = getLogger();

  let lastError: AxiosError | undefined;
  let attempt = 0;

  while (attempt <= maxRetries) {
    try {
      return await requestFn();
    } catch (error) {
      if (!axios.isAxiosError(error)) {
        throw error;
      }

      const statusCode = error.response?.status;

      // Only retry on 429 (Too Many Requests)
      if (statusCode !== 429) {
        throw error;
      }

      lastError = error;
      attempt++;

      if (attempt > maxRetries) {
        logger.error('Rate limit: max retries exceeded', {
          attempts: attempt,
          maxRetries,
        });
        throw error;
      }

      // Parse Retry-After header
      const retryAfterHeader = error.response?.headers?.['retry-after'] as string | undefined;
      const retryDelayMs = parseRetryAfter(retryAfterHeader);

      logger.warn('Rate limited by Bol.com API, waiting to retry', {
        attempt,
        maxRetries,
        retryAfterHeader,
        retryDelayMs,
        url: error.config?.url,
      });

      // Wait before retrying
      await delay(retryDelayMs);
    }
  }

  // Should not reach here, but TypeScript needs this
  throw lastError;
}

/**
 * Result type for getOrder operation.
 * Null indicates order not found (404).
 */
export type GetOrderResult = {
  success: true;
  order: import('../types/bol.js').Order;
} | {
  success: false;
  notFound: true;
} | {
  success: false;
  notFound: false;
  error: BolApiError;
};

/**
 * Fetches a single order by its ID from the Bol.com Retailer API.
 *
 * @param orderId - The unique identifier of the order to fetch
 * @returns GetOrderResult - Success with order data, or failure with notFound flag or error
 *
 * @example
 * ```typescript
 * const result = await getOrder('1042823870');
 * if (result.success) {
 *   console.log('Order:', result.order);
 * } else if (result.notFound) {
 *   console.log('Order not found');
 * } else {
 *   console.error('Error:', result.error);
 * }
 * ```
 */
export async function getOrder(orderId: string): Promise<GetOrderResult> {
  const logger = getLogger();
  const client = getBolApiClient();

  logger.info('Fetching order from Bol.com API', { orderId });

  try {
    // Use rate limit handling wrapper for the API call
    const response = await withRateLimitHandling(
      () => client.get<import('../types/bol.js').Order>(`/orders/${orderId}`)
    );

    logger.info('Successfully fetched order', { orderId });

    return {
      success: true,
      order: response.data,
    };
  } catch (error) {
    if (axios.isAxiosError(error)) {
      const statusCode = error.response?.status;
      // Get parsed problem details from interceptor (properly validated RFC 7807 format)
      const problemDetails = (error as AxiosError & { problemDetails?: ProblemDetails }).problemDetails;

      // Handle 404 - order not found
      if (statusCode === 404) {
        logger.warn('Order not found', { orderId, problemDetails });
        return {
          success: false,
          notFound: true,
        };
      }

      // Handle 429 - rate limit exceeded (after max retries exhausted)
      if (statusCode === 429) {
        const apiError = new BolApiError(
          problemDetails?.detail ?? `Rate limit exceeded for order ${orderId} after max retries`,
          statusCode,
          problemDetails
        );

        logger.error('Rate limit exceeded after max retries', {
          orderId,
          statusCode,
          problemDetails,
        });

        return {
          success: false,
          notFound: false,
          error: apiError,
        };
      }

      // Other API errors - use problem details message if available
      const errorMessage = problemDetails?.detail ?? error.message;
      const apiError = new BolApiError(
        `Failed to fetch order ${orderId}: ${errorMessage}`,
        statusCode,
        problemDetails
      );

      logger.error('Failed to fetch order', {
        orderId,
        statusCode,
        error: errorMessage,
        problemDetails,
      });

      return {
        success: false,
        notFound: false,
        error: apiError,
      };
    }

    // Non-axios errors (network issues, etc.) - create synthetic problem details
    const errorMessage = error instanceof Error ? error.message : String(error);
    const syntheticProblem = createSyntheticProblemDetails(0, errorMessage);
    syntheticProblem.type = 'https://api.bol.com/problems/network-error';
    syntheticProblem.title = 'Network Error';

    const unknownError = new BolApiError(
      `Unexpected error fetching order ${orderId}: ${errorMessage}`,
      undefined,
      syntheticProblem
    );

    logger.error('Unexpected error fetching order', {
      orderId,
      error: errorMessage,
      problemDetails: syntheticProblem,
    });

    return {
      success: false,
      notFound: false,
      error: unknownError,
    };
  }
}

/**
 * Known test Order IDs from the Bol.com Demo environment.
 * These are static IDs that return consistent demo data.
 */
export const TEST_ORDER_IDS = [
  '1042823870',
  '1043965710',
  '1042831430',
  '1043946570',
  'A4K8290LP0',
  'B3K8290LP0',
] as const;

/**
 * Result type for fetchAndStoreOrders operation.
 */
export interface FetchAndStoreOrdersResult {
  /** Number of orders successfully synced */
  successCount: number;
  /** Number of orders that failed to sync */
  failureCount: number;
  /** Number of orders that were not found (404) */
  notFoundCount: number;
  /** Details of failed orders */
  failures: Array<{
    orderId: string;
    error: string;
  }>;
}

/**
 * Fetches all test orders from Bol.com Demo API and upserts them to Supabase.
 *
 * This function iterates through all known test Order IDs, fetches each order
 * from the Bol.com API, and upserts it to the Supabase `bol_orders` table.
 *
 * Error handling:
 * - Continues processing remaining orders if one fails
 * - Logs failures for debugging
 * - Returns summary with success/failure counts
 *
 * @returns FetchAndStoreOrdersResult with counts and failure details
 *
 * @example
 * ```typescript
 * const result = await fetchAndStoreOrders();
 * console.log(`Synced ${result.successCount} orders`);
 * if (result.failures.length > 0) {
 *   console.error('Failed orders:', result.failures);
 * }
 * ```
 */
/**
 * Result type for getOffer operation.
 * Null indicates offer not found (404).
 */
export type GetOfferResult = {
  success: true;
  offer: import('../types/bol.js').Offer;
} | {
  success: false;
  notFound: true;
} | {
  success: false;
  notFound: false;
  error: BolApiError;
};

/**
 * Fetches a single offer by its ID from the Bol.com Retailer API.
 *
 * @param offerId - The unique identifier of the offer to fetch (UUID format)
 * @returns GetOfferResult - Success with offer data, or failure with notFound flag or error
 *
 * @example
 * ```typescript
 * const result = await getOffer('13722de8-8182-d161-5422-4a0a1caab5c8');
 * if (result.success) {
 *   console.log('Offer:', result.offer);
 * } else if (result.notFound) {
 *   console.log('Offer not found');
 * } else {
 *   console.error('Error:', result.error);
 * }
 * ```
 */
export async function getOffer(offerId: string): Promise<GetOfferResult> {
  const logger = getLogger();
  const client = getBolApiClient();

  logger.info('Fetching offer from Bol.com API', { offerId });

  try {
    // Use rate limit handling wrapper for the API call
    const response = await withRateLimitHandling(
      () => client.get<import('../types/bol.js').Offer>(`/offers/${offerId}`)
    );

    logger.info('Successfully fetched offer', { offerId });

    return {
      success: true,
      offer: response.data,
    };
  } catch (error) {
    if (axios.isAxiosError(error)) {
      const statusCode = error.response?.status;
      // Get parsed problem details from interceptor (properly validated RFC 7807 format)
      const problemDetails = (error as AxiosError & { problemDetails?: ProblemDetails }).problemDetails;

      // Handle 404 - offer not found
      if (statusCode === 404) {
        logger.warn('Offer not found', { offerId, problemDetails });
        return {
          success: false,
          notFound: true,
        };
      }

      // Handle 429 - rate limit exceeded (after max retries exhausted)
      if (statusCode === 429) {
        const apiError = new BolApiError(
          problemDetails?.detail ?? `Rate limit exceeded for offer ${offerId} after max retries`,
          statusCode,
          problemDetails
        );

        logger.error('Rate limit exceeded after max retries', {
          offerId,
          statusCode,
          problemDetails,
        });

        return {
          success: false,
          notFound: false,
          error: apiError,
        };
      }

      // Other API errors - use problem details message if available
      const errorMessage = problemDetails?.detail ?? error.message;
      const apiError = new BolApiError(
        `Failed to fetch offer ${offerId}: ${errorMessage}`,
        statusCode,
        problemDetails
      );

      logger.error('Failed to fetch offer', {
        offerId,
        statusCode,
        error: errorMessage,
        problemDetails,
      });

      return {
        success: false,
        notFound: false,
        error: apiError,
      };
    }

    // Non-axios errors (network issues, etc.) - create synthetic problem details
    const errorMessage = error instanceof Error ? error.message : String(error);
    const syntheticProblem = createSyntheticProblemDetails(0, errorMessage);
    syntheticProblem.type = 'https://api.bol.com/problems/network-error';
    syntheticProblem.title = 'Network Error';

    const unknownError = new BolApiError(
      `Unexpected error fetching offer ${offerId}: ${errorMessage}`,
      undefined,
      syntheticProblem
    );

    logger.error('Unexpected error fetching offer', {
      offerId,
      error: errorMessage,
      problemDetails: syntheticProblem,
    });

    return {
      success: false,
      notFound: false,
      error: unknownError,
    };
  }
}

export async function fetchAndStoreOrders(): Promise<FetchAndStoreOrdersResult> {
  const logger = getLogger();

  const result: FetchAndStoreOrdersResult = {
    successCount: 0,
    failureCount: 0,
    notFoundCount: 0,
    failures: [],
  };

  logger.info('Starting orders sync', { orderCount: TEST_ORDER_IDS.length });

  for (const orderId of TEST_ORDER_IDS) {
    try {
      // Fetch order from Bol.com API
      const orderResult = await getOrder(orderId);

      if (!orderResult.success) {
        if (orderResult.notFound) {
          // Order not found - log and continue
          logger.warn('Order not found during sync, skipping', { orderId });
          result.notFoundCount++;
          continue;
        }

        // Other error - log failure and continue
        const errorMessage = orderResult.error.message;
        logger.error('Failed to fetch order during sync', {
          orderId,
          error: errorMessage,
        });
        result.failureCount++;
        result.failures.push({ orderId, error: errorMessage });
        continue;
      }

      // Upsert order to Supabase
      await upsertOrder(orderResult.order);
      result.successCount++;

      logger.debug('Order synced successfully', { orderId });
    } catch (error) {
      // Catch any unexpected errors (e.g., Supabase upsert failures)
      const errorMessage = error instanceof Error ? error.message : String(error);

      logger.error('Unexpected error syncing order', {
        orderId,
        error: errorMessage,
      });

      result.failureCount++;
      result.failures.push({ orderId, error: errorMessage });
    }
  }

  logger.info('Orders sync completed', {
    successCount: result.successCount,
    failureCount: result.failureCount,
    notFoundCount: result.notFoundCount,
    total: TEST_ORDER_IDS.length,
  });

  return result;
}

/**
 * Known test Offer IDs from the Bol.com Demo environment.
 * These are static IDs that return consistent demo data.
 */
export const TEST_OFFER_IDS = [
  '13722de8-8182-d161-5422-4a0a1caab5c8',
] as const;

/**
 * Result type for fetchAndStoreOffers operation.
 */
export interface FetchAndStoreOffersResult {
  /** Number of offers successfully synced */
  successCount: number;
  /** Number of offers that failed to sync */
  failureCount: number;
  /** Number of offers that were not found (404) */
  notFoundCount: number;
  /** Details of failed offers */
  failures: Array<{
    offerId: string;
    error: string;
  }>;
}

/**
 * Fetches all test offers from Bol.com Demo API and upserts them to Supabase.
 *
 * This function iterates through all known test Offer IDs, fetches each offer
 * from the Bol.com API, and upserts it to the Supabase `bol_offers` table.
 *
 * Error handling:
 * - Continues processing remaining offers if one fails
 * - Logs failures for debugging
 * - Returns summary with success/failure counts
 *
 * @returns FetchAndStoreOffersResult with counts and failure details
 *
 * @example
 * ```typescript
 * const result = await fetchAndStoreOffers();
 * console.log(`Synced ${result.successCount} offers`);
 * if (result.failures.length > 0) {
 *   console.error('Failed offers:', result.failures);
 * }
 * ```
 */
export async function fetchAndStoreOffers(): Promise<FetchAndStoreOffersResult> {
  const logger = getLogger();

  const result: FetchAndStoreOffersResult = {
    successCount: 0,
    failureCount: 0,
    notFoundCount: 0,
    failures: [],
  };

  logger.info('Starting offers sync', { offerCount: TEST_OFFER_IDS.length });

  for (const offerId of TEST_OFFER_IDS) {
    try {
      // Fetch offer from Bol.com API
      const offerResult = await getOffer(offerId);

      if (!offerResult.success) {
        if (offerResult.notFound) {
          // Offer not found - log and continue
          logger.warn('Offer not found during sync, skipping', { offerId });
          result.notFoundCount++;
          continue;
        }

        // Other error - log failure and continue
        const errorMessage = offerResult.error.message;
        logger.error('Failed to fetch offer during sync', {
          offerId,
          error: errorMessage,
        });
        result.failureCount++;
        result.failures.push({ offerId, error: errorMessage });
        continue;
      }

      // Upsert offer to Supabase
      await upsertOffer(offerResult.offer);
      result.successCount++;

      logger.debug('Offer synced successfully', { offerId });
    } catch (error) {
      // Catch any unexpected errors (e.g., Supabase upsert failures)
      const errorMessage = error instanceof Error ? error.message : String(error);

      logger.error('Unexpected error syncing offer', {
        offerId,
        error: errorMessage,
      });

      result.failureCount++;
      result.failures.push({ offerId, error: errorMessage });
    }
  }

  logger.info('Offers sync completed', {
    successCount: result.successCount,
    failureCount: result.failureCount,
    notFoundCount: result.notFoundCount,
    total: TEST_OFFER_IDS.length,
  });

  return result;
}
