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
    const response = await client.get<import('../types/bol.js').Order>(`/orders/${orderId}`);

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
