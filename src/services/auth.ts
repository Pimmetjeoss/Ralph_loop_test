import axios from 'axios';
import { getConfig } from '../lib/config.js';
import { getLogger } from '../lib/logger.js';
import type { AuthToken, AuthTokenResponse } from '../types/bol.js';

/**
 * Bol.com OAuth2 authentication endpoint.
 */
const TOKEN_URL = 'https://login.bol.com/token';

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
