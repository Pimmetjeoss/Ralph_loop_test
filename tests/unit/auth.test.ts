/**
 * Unit tests for the auth module.
 *
 * Tests OAuth2 token requests, caching, single-flight pattern, and error handling.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import axios, { AxiosError, type AxiosResponse } from 'axios';
import type { AuthTokenResponse } from '../../src/types/bol.js';

// Mock dotenv to prevent loading .env file during tests
vi.mock('dotenv', () => ({
  config: vi.fn(() => ({ parsed: {} })),
}));

// Mock axios
vi.mock('axios');
const mockedAxios = vi.mocked(axios, true);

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

// Import after mocking
import {
  requestToken,
  getToken,
  clearTokenCache,
  AuthError,
} from '../../src/services/auth.js';

describe('auth module', () => {
  beforeEach(() => {
    // Clear token cache before each test
    clearTokenCache();
    // Reset all mocks
    vi.clearAllMocks();
    // Reset timers
    vi.useFakeTimers();
  });

  afterEach(() => {
    // Restore real timers
    vi.useRealTimers();
    // Clear token cache
    clearTokenCache();
  });

  describe('requestToken()', () => {
    it('should make correct POST request with Basic Auth header', async () => {
      const mockResponse: AxiosResponse<AuthTokenResponse> = {
        data: {
          access_token: 'test-access-token',
          token_type: 'Bearer',
          expires_in: 299,
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as never,
      };

      mockedAxios.post.mockResolvedValueOnce(mockResponse);

      await requestToken();

      // Verify axios.post was called with correct parameters
      expect(mockedAxios.post).toHaveBeenCalledWith(
        'https://login.bol.com/token',
        'grant_type=client_credentials',
        {
          headers: {
            'Authorization': expect.stringMatching(/^Basic /),
            'Content-Type': 'application/x-www-form-urlencoded',
            'Accept': 'application/json',
          },
        }
      );

      // Verify Basic Auth header is correctly encoded
      const callArgs = mockedAxios.post.mock.calls[0];
      const headers = callArgs[2]?.headers as Record<string, string>;
      const authHeader = headers['Authorization'];
      const expectedCredentials = Buffer.from('test-client-id:test-client-secret').toString('base64');
      expect(authHeader).toBe(`Basic ${expectedCredentials}`);
    });

    it('should convert expires_in to absolute timestamp', async () => {
      const now = Date.now();
      vi.setSystemTime(now);

      const mockResponse: AxiosResponse<AuthTokenResponse> = {
        data: {
          access_token: 'test-access-token',
          token_type: 'Bearer',
          expires_in: 299,
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as never,
      };

      mockedAxios.post.mockResolvedValueOnce(mockResponse);

      const token = await requestToken();

      // expiresAt should be now + expires_in * 1000 (converted to ms)
      expect(token.expiresAt).toBe(now + 299 * 1000);
    });

    it('should retry on 5xx errors with exponential backoff', async () => {
      const serverError = new Error('Server error') as AxiosError;
      serverError.response = {
        status: 500,
        statusText: 'Internal Server Error',
        data: {},
        headers: {},
        config: {} as never,
      };

      const mockSuccessResponse: AxiosResponse<AuthTokenResponse> = {
        data: {
          access_token: 'test-access-token',
          token_type: 'Bearer',
          expires_in: 299,
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as never,
      };

      // First call fails with 500, second succeeds
      mockedAxios.post
        .mockRejectedValueOnce(serverError)
        .mockResolvedValueOnce(mockSuccessResponse);

      const tokenPromise = requestToken();

      // Advance timer for first retry (1000ms base backoff)
      await vi.advanceTimersByTimeAsync(1000);

      const token = await tokenPromise;

      expect(token.accessToken).toBe('test-access-token');
      expect(mockedAxios.post).toHaveBeenCalledTimes(2);
    });

    it('should throw AuthError immediately on 401', async () => {
      const authError = new Error('Unauthorized') as AxiosError;
      authError.response = {
        status: 401,
        statusText: 'Unauthorized',
        data: {},
        headers: {},
        config: {} as never,
      };

      mockedAxios.post.mockRejectedValueOnce(authError);

      let caughtError: AuthError | undefined;
      try {
        await requestToken();
      } catch (error) {
        caughtError = error as AuthError;
      }

      expect(caughtError).toBeInstanceOf(AuthError);
      expect(caughtError?.statusCode).toBe(401);
      expect(caughtError?.isRetryable).toBe(false);

      // Should not retry - only one call
      expect(mockedAxios.post).toHaveBeenCalledTimes(1);
    });

    it('should throw AuthError immediately on 403', async () => {
      const authError = new Error('Forbidden') as AxiosError;
      authError.response = {
        status: 403,
        statusText: 'Forbidden',
        data: {},
        headers: {},
        config: {} as never,
      };

      mockedAxios.post.mockRejectedValueOnce(authError);

      await expect(requestToken()).rejects.toThrow(AuthError);

      // Should not retry - only one call
      expect(mockedAxios.post).toHaveBeenCalledTimes(1);
    });

    it('should throw AuthError after max retries exceeded', async () => {
      const serverError = new Error('Server error') as AxiosError;
      serverError.response = {
        status: 500,
        statusText: 'Internal Server Error',
        data: {},
        headers: {},
        config: {} as never,
      };

      // All 4 attempts (initial + 3 retries) fail
      mockedAxios.post
        .mockRejectedValueOnce(serverError)
        .mockRejectedValueOnce(serverError)
        .mockRejectedValueOnce(serverError)
        .mockRejectedValueOnce(serverError);

      // Start the request and immediately attach a catch handler to prevent unhandled rejection
      let caughtError: AuthError | undefined;
      const tokenPromise = requestToken().catch((error) => {
        caughtError = error as AuthError;
      });

      // Run all timers (handles all backoff delays)
      await vi.runAllTimersAsync();

      // Wait for the promise to settle
      await tokenPromise;

      expect(caughtError).toBeInstanceOf(AuthError);
      expect(caughtError?.message).toContain('Authentication failed after 4 attempts');
      expect(mockedAxios.post).toHaveBeenCalledTimes(4); // Initial + 3 retries
    });
  });

  describe('isTokenValid() behavior', () => {
    it('should return false for expired tokens via getToken requesting new token', async () => {
      const now = Date.now();
      vi.setSystemTime(now);

      // First request - get a token that will expire soon
      const mockResponse: AxiosResponse<AuthTokenResponse> = {
        data: {
          access_token: 'first-token',
          token_type: 'Bearer',
          expires_in: 30, // 30 seconds - within 60s buffer
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as never,
      };

      mockedAxios.post.mockResolvedValueOnce(mockResponse);

      await getToken();

      // Token should be requested again because it expires within buffer
      const mockResponse2: AxiosResponse<AuthTokenResponse> = {
        data: {
          access_token: 'second-token',
          token_type: 'Bearer',
          expires_in: 299,
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as never,
      };

      mockedAxios.post.mockResolvedValueOnce(mockResponse2);

      const token = await getToken();

      // Should have made a second request since first token was within buffer
      expect(mockedAxios.post).toHaveBeenCalledTimes(2);
      expect(token.accessToken).toBe('second-token');
    });

    it('should return false when token expires within buffer period', async () => {
      const now = Date.now();
      vi.setSystemTime(now);

      // Get a valid token
      const mockResponse: AxiosResponse<AuthTokenResponse> = {
        data: {
          access_token: 'original-token',
          token_type: 'Bearer',
          expires_in: 299,
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as never,
      };

      mockedAxios.post.mockResolvedValueOnce(mockResponse);

      await getToken();
      expect(mockedAxios.post).toHaveBeenCalledTimes(1);

      // Advance time to within 60s of expiration (299 - 60 = 239 seconds)
      vi.advanceTimersByTime(240 * 1000); // 240 seconds forward

      // Prepare second token response
      const mockResponse2: AxiosResponse<AuthTokenResponse> = {
        data: {
          access_token: 'new-token',
          token_type: 'Bearer',
          expires_in: 299,
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as never,
      };

      mockedAxios.post.mockResolvedValueOnce(mockResponse2);

      const token = await getToken();

      // Should have requested new token since within buffer
      expect(mockedAxios.post).toHaveBeenCalledTimes(2);
      expect(token.accessToken).toBe('new-token');
    });
  });

  describe('getToken() caching behavior', () => {
    it('should return cached token when valid', async () => {
      const mockResponse: AxiosResponse<AuthTokenResponse> = {
        data: {
          access_token: 'cached-token',
          token_type: 'Bearer',
          expires_in: 299,
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as never,
      };

      mockedAxios.post.mockResolvedValueOnce(mockResponse);

      // First call - should request new token
      const token1 = await getToken();

      // Second call - should use cache
      const token2 = await getToken();

      // Only one HTTP request should have been made
      expect(mockedAxios.post).toHaveBeenCalledTimes(1);
      expect(token1.accessToken).toBe('cached-token');
      expect(token2.accessToken).toBe('cached-token');
    });

    it('should request new token when cache is empty', async () => {
      const mockResponse: AxiosResponse<AuthTokenResponse> = {
        data: {
          access_token: 'fresh-token',
          token_type: 'Bearer',
          expires_in: 299,
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as never,
      };

      mockedAxios.post.mockResolvedValueOnce(mockResponse);

      const token = await getToken();

      expect(mockedAxios.post).toHaveBeenCalledTimes(1);
      expect(token.accessToken).toBe('fresh-token');
    });

    it('should request new token when cached token is expired', async () => {
      const now = Date.now();
      vi.setSystemTime(now);

      const mockResponse: AxiosResponse<AuthTokenResponse> = {
        data: {
          access_token: 'original-token',
          token_type: 'Bearer',
          expires_in: 299,
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as never,
      };

      mockedAxios.post.mockResolvedValueOnce(mockResponse);

      await getToken();

      // Advance time past expiration
      vi.advanceTimersByTime(300 * 1000); // 300 seconds

      const mockResponse2: AxiosResponse<AuthTokenResponse> = {
        data: {
          access_token: 'refreshed-token',
          token_type: 'Bearer',
          expires_in: 299,
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as never,
      };

      mockedAxios.post.mockResolvedValueOnce(mockResponse2);

      const token = await getToken();

      expect(mockedAxios.post).toHaveBeenCalledTimes(2);
      expect(token.accessToken).toBe('refreshed-token');
    });
  });

  describe('getToken() single-flight pattern', () => {
    it('should prevent concurrent token requests', async () => {
      const mockResponse: AxiosResponse<AuthTokenResponse> = {
        data: {
          access_token: 'shared-token',
          token_type: 'Bearer',
          expires_in: 299,
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as never,
      };

      // Add a small delay to simulate network latency
      mockedAxios.post.mockImplementation(() => {
        return new Promise((resolve) => {
          setTimeout(() => resolve(mockResponse), 100);
        });
      });

      // Start multiple concurrent requests
      const promise1 = getToken();
      const promise2 = getToken();
      const promise3 = getToken();

      // Advance timers to complete the request
      await vi.advanceTimersByTimeAsync(100);

      const [token1, token2, token3] = await Promise.all([promise1, promise2, promise3]);

      // All should get the same token
      expect(token1.accessToken).toBe('shared-token');
      expect(token2.accessToken).toBe('shared-token');
      expect(token3.accessToken).toBe('shared-token');

      // Only ONE HTTP request should have been made
      expect(mockedAxios.post).toHaveBeenCalledTimes(1);
    });
  });

  describe('clearTokenCache()', () => {
    it('should reset cache and pending request', async () => {
      const mockResponse: AxiosResponse<AuthTokenResponse> = {
        data: {
          access_token: 'first-token',
          token_type: 'Bearer',
          expires_in: 299,
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as never,
      };

      mockedAxios.post.mockResolvedValueOnce(mockResponse);

      // Get first token
      await getToken();
      expect(mockedAxios.post).toHaveBeenCalledTimes(1);

      // Clear the cache
      clearTokenCache();

      // Prepare second response
      const mockResponse2: AxiosResponse<AuthTokenResponse> = {
        data: {
          access_token: 'second-token',
          token_type: 'Bearer',
          expires_in: 299,
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as never,
      };

      mockedAxios.post.mockResolvedValueOnce(mockResponse2);

      // Get new token - should request fresh
      const token = await getToken();

      expect(mockedAxios.post).toHaveBeenCalledTimes(2);
      expect(token.accessToken).toBe('second-token');
    });
  });

  describe('AuthError class', () => {
    it('should have correct name property', () => {
      const error = new AuthError('test message', 401, false);
      expect(error.name).toBe('AuthError');
    });

    it('should store statusCode', () => {
      const error = new AuthError('test message', 401, false);
      expect(error.statusCode).toBe(401);
    });

    it('should store isRetryable flag', () => {
      const nonRetryableError = new AuthError('test', 401, false);
      expect(nonRetryableError.isRetryable).toBe(false);

      const retryableError = new AuthError('test', 500, true);
      expect(retryableError.isRetryable).toBe(true);
    });

    it('should handle undefined statusCode', () => {
      const error = new AuthError('test message', undefined, true);
      expect(error.statusCode).toBeUndefined();
    });

    it('should be instanceof Error', () => {
      const error = new AuthError('test message', 401, false);
      expect(error).toBeInstanceOf(Error);
    });
  });
});
