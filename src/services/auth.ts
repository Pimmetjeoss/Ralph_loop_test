import axios, { AxiosError } from 'axios';
import { getConfig } from '../lib/config.js';
import { getLogger } from '../lib/logger.js';
import type { AuthToken, AuthTokenResponse } from '../types/bol.js';

/**
 * Bol.com OAuth2 authentication endpoint.
 */
const TOKEN_URL = 'https://login.bol.com/token';

/**
 * Buffer time (in milliseconds) before expiration to consider token invalid.
 * This prevents using a token that might expire during a request.
 */
const EXPIRATION_BUFFER_MS = 60 * 1000; // 60 seconds

/**
 * Maximum number of retry attempts for server errors (5xx).
 */
const MAX_RETRIES = 3;

/**
 * Base delay in milliseconds for exponential backoff.
 * Actual delay = BASE_BACKOFF_MS * 2^attempt (e.g., 1000, 2000, 4000)
 */
const BASE_BACKOFF_MS = 1000;

/**
 * Custom error class for authentication failures.
 * Distinguishes between recoverable (5xx) and non-recoverable (401/403) errors.
 */
export class AuthError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number | undefined,
    public readonly isRetryable: boolean
  ) {
    super(message);
    this.name = 'AuthError';
  }
}

/**
 * Utility function for delay in exponential backoff.
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Calculates delay for exponential backoff.
 * @param attempt - The current attempt number (0-indexed)
 * @returns Delay in milliseconds
 */
function getBackoffDelay(attempt: number): number {
  return BASE_BACKOFF_MS * Math.pow(2, attempt);
}

/**
 * Cached token singleton - stores the current valid token in memory.
 */
let cachedToken: AuthToken | null = null;

/**
 * Single-flight pattern: stores the pending token request promise.
 * When a token refresh is in progress, concurrent callers will wait
 * for this same promise instead of making duplicate requests.
 */
let pendingTokenRequest: Promise<AuthToken> | null = null;

/**
 * Checks if a token is valid (not expired with buffer).
 *
 * @param token - The token to check
 * @returns true if token is valid and not expiring soon
 */
function isTokenValid(token: AuthToken | null): boolean {
  if (!token) {
    return false;
  }
  // Token is valid if it expires more than EXPIRATION_BUFFER_MS from now
  return token.expiresAt > Date.now() + EXPIRATION_BUFFER_MS;
}

/**
 * Makes a single token request attempt.
 *
 * @param credentials - Base64-encoded client credentials
 * @returns AuthToken on success
 * @throws {AxiosError} on failure
 */
async function attemptTokenRequest(credentials: string): Promise<AuthToken> {
  const response = await axios.post<AuthTokenResponse>(
    TOKEN_URL,
    'grant_type=client_credentials',
    {
      headers: {
        'Authorization': `Basic ${credentials}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Accept': 'application/json',
      },
    }
  );

  const tokenResponse = response.data;

  // Convert relative expires_in (seconds) to absolute timestamp (milliseconds)
  const expiresAt = Date.now() + tokenResponse.expires_in * 1000;

  return {
    accessToken: tokenResponse.access_token,
    expiresAt,
    tokenType: 'Bearer',
  };
}

/**
 * Requests a new access token from Bol.com using OAuth2 client credentials.
 *
 * Makes a POST request to the token endpoint with Basic Auth credentials
 * and returns a normalized AuthToken with absolute expiration timestamp.
 *
 * Implements error handling:
 * - 401/403: Non-recoverable credential errors - throws AuthError immediately
 * - 5xx: Server errors - retries with exponential backoff (max 3 attempts)
 * - All auth attempts are logged
 *
 * @throws {AuthError} If authentication fails after all retries
 * @returns AuthToken with accessToken, expiresAt, and tokenType
 */
export async function requestToken(): Promise<AuthToken> {
  const config = getConfig();
  const logger = getLogger();

  // Create Basic Auth header from client credentials
  const credentials = Buffer.from(
    `${config.bol.clientId}:${config.bol.clientSecret}`
  ).toString('base64');

  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const isRetry = attempt > 0;

    logger.info('Requesting access token from Bol.com', {
      url: TOKEN_URL,
      attempt: attempt + 1,
      maxAttempts: MAX_RETRIES + 1,
      isRetry,
    });

    try {
      const token = await attemptTokenRequest(credentials);

      logger.info('Successfully obtained access token', {
        expiresIn: Math.round((token.expiresAt - Date.now()) / 1000),
        expiresAt: new Date(token.expiresAt).toISOString(),
        attempt: attempt + 1,
      });

      return token;
    } catch (error) {
      const axiosError = error as AxiosError;
      const statusCode = axiosError.response?.status;

      logger.error('Token request failed', {
        attempt: attempt + 1,
        statusCode,
        error: axiosError.message,
      });

      // Handle 401/403 - invalid credentials (non-recoverable)
      if (statusCode === 401 || statusCode === 403) {
        const message =
          statusCode === 401
            ? 'Authentication failed: Invalid client credentials. Check BOL_CLIENT_ID and BOL_CLIENT_SECRET.'
            : 'Authentication failed: Access forbidden. Check that your credentials have the required permissions.';

        logger.error(message, { statusCode });

        throw new AuthError(message, statusCode, false);
      }

      // Handle 5xx - server errors (retryable)
      if (statusCode !== undefined && statusCode >= 500) {
        lastError = new AuthError(
          `Server error from Bol.com auth service: ${statusCode}`,
          statusCode,
          true
        );

        // Don't retry if we've exhausted all attempts
        if (attempt < MAX_RETRIES) {
          const delay = getBackoffDelay(attempt);
          logger.warn('Server error, will retry with backoff', {
            statusCode,
            attempt: attempt + 1,
            nextAttemptIn: `${delay}ms`,
            remainingRetries: MAX_RETRIES - attempt,
          });
          await sleep(delay);
          continue;
        }
      } else {
        // Other errors (network issues, etc.)
        lastError = new AuthError(
          `Authentication request failed: ${axiosError.message}`,
          statusCode,
          statusCode === undefined // Network errors are retryable
        );

        // Retry network errors
        if (statusCode === undefined && attempt < MAX_RETRIES) {
          const delay = getBackoffDelay(attempt);
          logger.warn('Network error, will retry with backoff', {
            error: axiosError.message,
            attempt: attempt + 1,
            nextAttemptIn: `${delay}ms`,
            remainingRetries: MAX_RETRIES - attempt,
          });
          await sleep(delay);
          continue;
        }
      }
    }
  }

  // All retries exhausted
  const finalMessage = `Authentication failed after ${MAX_RETRIES + 1} attempts: ${lastError?.message || 'Unknown error'}`;
  logger.error(finalMessage);
  throw new AuthError(finalMessage, (lastError as AuthError)?.statusCode, false);
}

/**
 * Gets a valid access token, using cached token if available and valid.
 *
 * This function implements in-memory token caching with expiration check
 * and single-flight pattern for concurrent requests:
 * - Returns cached token if it exists and won't expire within 60 seconds
 * - If a token refresh is already in progress, waits for that request
 * - Requests a new token if cache is empty or token is expiring soon
 * - Caches the new token for future calls
 *
 * The single-flight pattern prevents multiple simultaneous API calls
 * when several parts of the application need a token at the same time.
 *
 * @throws {Error} If authentication fails
 * @returns AuthToken with accessToken, expiresAt, and tokenType
 */
export async function getToken(): Promise<AuthToken> {
  const logger = getLogger();

  // Check if cached token is still valid
  if (isTokenValid(cachedToken)) {
    logger.debug('Using cached access token', {
      expiresAt: new Date(cachedToken!.expiresAt).toISOString(),
      remainingMs: cachedToken!.expiresAt - Date.now(),
    });
    return cachedToken!;
  }

  // Single-flight pattern: if a request is already in progress, wait for it
  if (pendingTokenRequest) {
    logger.debug('Token refresh already in progress, waiting for existing request');
    return pendingTokenRequest;
  }

  // Token is missing or expired, request a new one
  logger.debug('Cached token invalid or missing, requesting new token');

  // Create the pending request promise and store it for concurrent callers
  pendingTokenRequest = requestToken()
    .then((newToken) => {
      // Cache the new token
      cachedToken = newToken;
      return newToken;
    })
    .finally(() => {
      // Always clear the pending request when done (success or failure)
      pendingTokenRequest = null;
    });

  return pendingTokenRequest;
}

/**
 * Clears the cached token and any pending request.
 *
 * Useful for testing or when token needs to be invalidated manually
 * (e.g., after receiving a 401 response indicating token is invalid).
 */
export function clearTokenCache(): void {
  const logger = getLogger();
  logger.debug('Clearing cached access token');
  cachedToken = null;
  pendingTokenRequest = null;
}
