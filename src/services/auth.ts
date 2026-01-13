import axios from 'axios';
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
 * Requests a new access token from Bol.com using OAuth2 client credentials.
 *
 * Makes a POST request to the token endpoint with Basic Auth credentials
 * and returns a normalized AuthToken with absolute expiration timestamp.
 *
 * @throws {Error} If authentication fails
 * @returns AuthToken with accessToken, expiresAt, and tokenType
 */
export async function requestToken(): Promise<AuthToken> {
  const config = getConfig();
  const logger = getLogger();

  // Create Basic Auth header from client credentials
  const credentials = Buffer.from(
    `${config.bol.clientId}:${config.bol.clientSecret}`
  ).toString('base64');

  logger.debug('Requesting new access token from Bol.com', {
    url: TOKEN_URL,
  });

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

  const token: AuthToken = {
    accessToken: tokenResponse.access_token,
    expiresAt,
    tokenType: 'Bearer',
  };

  logger.info('Successfully obtained access token', {
    expiresIn: tokenResponse.expires_in,
    expiresAt: new Date(expiresAt).toISOString(),
  });

  return token;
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
