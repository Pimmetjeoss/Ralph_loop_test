import axios, { AxiosInstance, AxiosError } from 'axios';
import { getToken } from './auth.js';
import { getLogger } from '../lib/logger.js';
import type { ProblemDetails } from '../types/bol.js';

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
    (error: AxiosError<ProblemDetails>) => {
      const statusCode = error.response?.status;
      const problemDetails = error.response?.data;

      logger.error('Bol.com API error', {
        status: statusCode,
        url: error.config?.url,
        error: error.message,
        problemDetails: problemDetails,
      });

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
      const problemDetails = error.response?.data as ProblemDetails | undefined;

      // Handle 404 - order not found
      if (statusCode === 404) {
        logger.warn('Order not found', { orderId });
        return {
          success: false,
          notFound: true,
        };
      }

      // Handle 429 - rate limit exceeded (after max retries exhausted)
      if (statusCode === 429) {
        const apiError = new BolApiError(
          `Rate limit exceeded for order ${orderId} after max retries`,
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

      // Other API errors
      const apiError = new BolApiError(
        `Failed to fetch order ${orderId}: ${error.message}`,
        statusCode,
        problemDetails
      );

      logger.error('Failed to fetch order', {
        orderId,
        statusCode,
        error: error.message,
        problemDetails,
      });

      return {
        success: false,
        notFound: false,
        error: apiError,
      };
    }

    // Non-axios errors (network issues, etc.)
    const unknownError = new BolApiError(
      `Unexpected error fetching order ${orderId}: ${error instanceof Error ? error.message : String(error)}`,
      undefined,
      undefined
    );

    logger.error('Unexpected error fetching order', {
      orderId,
      error: error instanceof Error ? error.message : String(error),
    });

    return {
      success: false,
      notFound: false,
      error: unknownError,
    };
  }
}
