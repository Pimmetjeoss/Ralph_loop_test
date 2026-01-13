/**
 * Unit tests for the config module.
 *
 * Tests environment variable loading, validation, and caching behavior.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Mock dotenv to prevent loading .env file during tests
vi.mock('dotenv', () => ({
  config: vi.fn(() => ({ parsed: {} })),
}));

// Import after mocking
import { loadConfig, getConfig, resetConfig, ConfigError } from '../../src/lib/config.js';

describe('config module', () => {
  // Store original env vars to restore after each test
  const originalEnv = { ...process.env };

  beforeEach(() => {
    // Reset cached config before each test
    resetConfig();
    // Clear relevant env vars
    delete process.env.BOL_CLIENT_ID;
    delete process.env.BOL_CLIENT_SECRET;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  afterEach(() => {
    // Restore original env vars after each test
    process.env = { ...originalEnv };
    // Reset cached config
    resetConfig();
  });

  describe('loadConfig()', () => {
    it('should load config with valid environment variables', () => {
      // Set up valid env vars
      process.env.BOL_CLIENT_ID = 'test-client-id';
      process.env.BOL_CLIENT_SECRET = 'test-client-secret';
      process.env.SUPABASE_URL = 'https://test.supabase.co';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';

      const config = loadConfig();

      expect(config).toEqual({
        bol: {
          clientId: 'test-client-id',
          clientSecret: 'test-client-secret',
        },
        supabase: {
          url: 'https://test.supabase.co',
          serviceRoleKey: 'test-service-role-key',
        },
      });
    });

    it('should throw ConfigError for missing required BOL_CLIENT_ID', () => {
      process.env.BOL_CLIENT_SECRET = 'test-client-secret';
      process.env.SUPABASE_URL = 'https://test.supabase.co';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';

      expect(() => loadConfig()).toThrow(ConfigError);
      try {
        loadConfig();
      } catch (error) {
        expect(error).toBeInstanceOf(ConfigError);
        expect((error as ConfigError).missingVars).toContain('BOL_CLIENT_ID');
      }
    });

    it('should throw ConfigError for missing required BOL_CLIENT_SECRET', () => {
      process.env.BOL_CLIENT_ID = 'test-client-id';
      process.env.SUPABASE_URL = 'https://test.supabase.co';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';

      expect(() => loadConfig()).toThrow(ConfigError);
      try {
        loadConfig();
      } catch (error) {
        expect(error).toBeInstanceOf(ConfigError);
        expect((error as ConfigError).missingVars).toContain('BOL_CLIENT_SECRET');
      }
    });

    it('should throw ConfigError for missing required SUPABASE_URL', () => {
      process.env.BOL_CLIENT_ID = 'test-client-id';
      process.env.BOL_CLIENT_SECRET = 'test-client-secret';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';

      expect(() => loadConfig()).toThrow(ConfigError);
      try {
        loadConfig();
      } catch (error) {
        expect(error).toBeInstanceOf(ConfigError);
        expect((error as ConfigError).missingVars).toContain('SUPABASE_URL');
      }
    });

    it('should throw ConfigError for missing required SUPABASE_SERVICE_ROLE_KEY', () => {
      process.env.BOL_CLIENT_ID = 'test-client-id';
      process.env.BOL_CLIENT_SECRET = 'test-client-secret';
      process.env.SUPABASE_URL = 'https://test.supabase.co';

      expect(() => loadConfig()).toThrow(ConfigError);
      try {
        loadConfig();
      } catch (error) {
        expect(error).toBeInstanceOf(ConfigError);
        expect((error as ConfigError).missingVars).toContain('SUPABASE_SERVICE_ROLE_KEY');
      }
    });

    it('should throw ConfigError listing all missing vars when multiple are missing', () => {
      // Only set one var
      process.env.BOL_CLIENT_ID = 'test-client-id';

      expect(() => loadConfig()).toThrow(ConfigError);
      try {
        loadConfig();
      } catch (error) {
        expect(error).toBeInstanceOf(ConfigError);
        const configError = error as ConfigError;
        expect(configError.missingVars).toContain('BOL_CLIENT_SECRET');
        expect(configError.missingVars).toContain('SUPABASE_URL');
        expect(configError.missingVars).toContain('SUPABASE_SERVICE_ROLE_KEY');
        expect(configError.missingVars).not.toContain('BOL_CLIENT_ID');
      }
    });

    it('should throw ConfigError for invalid SUPABASE_URL format', () => {
      process.env.BOL_CLIENT_ID = 'test-client-id';
      process.env.BOL_CLIENT_SECRET = 'test-client-secret';
      process.env.SUPABASE_URL = 'not-a-valid-url';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';

      expect(() => loadConfig()).toThrow(ConfigError);
      try {
        loadConfig();
      } catch (error) {
        expect(error).toBeInstanceOf(ConfigError);
        expect((error as ConfigError).message).toContain('Invalid SUPABASE_URL');
        expect((error as ConfigError).message).toContain('not-a-valid-url');
      }
    });

    it('should accept valid URL formats for SUPABASE_URL', () => {
      process.env.BOL_CLIENT_ID = 'test-client-id';
      process.env.BOL_CLIENT_SECRET = 'test-client-secret';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';

      // Test various valid URL formats
      const validUrls = [
        'https://test.supabase.co',
        'http://localhost:54321',
        'https://abcdefghijklmnop.supabase.co',
      ];

      for (const url of validUrls) {
        resetConfig();
        process.env.SUPABASE_URL = url;
        const config = loadConfig();
        expect(config.supabase.url).toBe(url);
      }
    });

    it('should treat empty string as missing value', () => {
      process.env.BOL_CLIENT_ID = '';
      process.env.BOL_CLIENT_SECRET = 'test-client-secret';
      process.env.SUPABASE_URL = 'https://test.supabase.co';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';

      expect(() => loadConfig()).toThrow(ConfigError);
      try {
        loadConfig();
      } catch (error) {
        expect(error).toBeInstanceOf(ConfigError);
        expect((error as ConfigError).missingVars).toContain('BOL_CLIENT_ID');
      }
    });

    it('should treat whitespace-only string as missing value', () => {
      process.env.BOL_CLIENT_ID = '   ';
      process.env.BOL_CLIENT_SECRET = 'test-client-secret';
      process.env.SUPABASE_URL = 'https://test.supabase.co';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';

      expect(() => loadConfig()).toThrow(ConfigError);
      try {
        loadConfig();
      } catch (error) {
        expect(error).toBeInstanceOf(ConfigError);
        expect((error as ConfigError).missingVars).toContain('BOL_CLIENT_ID');
      }
    });
  });

  describe('getConfig() singleton caching', () => {
    it('should return cached config on subsequent calls', () => {
      process.env.BOL_CLIENT_ID = 'test-client-id';
      process.env.BOL_CLIENT_SECRET = 'test-client-secret';
      process.env.SUPABASE_URL = 'https://test.supabase.co';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';

      const config1 = getConfig();
      const config2 = getConfig();

      // Should be the same reference (cached)
      expect(config1).toBe(config2);
    });

    it('should only load config once when called multiple times', () => {
      process.env.BOL_CLIENT_ID = 'test-client-id';
      process.env.BOL_CLIENT_SECRET = 'test-client-secret';
      process.env.SUPABASE_URL = 'https://test.supabase.co';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';

      const config1 = getConfig();

      // Change env vars (shouldn't affect cached config)
      process.env.BOL_CLIENT_ID = 'different-client-id';

      const config2 = getConfig();

      // Should still have original value from cache
      expect(config2.bol.clientId).toBe('test-client-id');
      expect(config1).toBe(config2);
    });
  });

  describe('resetConfig()', () => {
    it('should clear cached config', () => {
      process.env.BOL_CLIENT_ID = 'test-client-id';
      process.env.BOL_CLIENT_SECRET = 'test-client-secret';
      process.env.SUPABASE_URL = 'https://test.supabase.co';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';

      const config1 = getConfig();

      // Reset the cache
      resetConfig();

      // Change env var
      process.env.BOL_CLIENT_ID = 'new-client-id';

      const config2 = getConfig();

      // Should have new value after reset
      expect(config2.bol.clientId).toBe('new-client-id');
      // Should be different objects
      expect(config1).not.toBe(config2);
    });

    it('should allow getConfig to reload after reset', () => {
      process.env.BOL_CLIENT_ID = 'original-id';
      process.env.BOL_CLIENT_SECRET = 'test-client-secret';
      process.env.SUPABASE_URL = 'https://test.supabase.co';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';

      getConfig();
      resetConfig();

      // After reset, env var changes should be picked up
      process.env.BOL_CLIENT_ID = 'updated-id';

      const config = getConfig();
      expect(config.bol.clientId).toBe('updated-id');
    });
  });

  describe('ConfigError', () => {
    it('should have correct name property', () => {
      const error = new ConfigError('test message');
      expect(error.name).toBe('ConfigError');
    });

    it('should store missing vars array', () => {
      const missingVars = ['VAR1', 'VAR2'];
      const error = new ConfigError('test message', missingVars);
      expect(error.missingVars).toEqual(missingVars);
    });

    it('should default to empty array for missingVars', () => {
      const error = new ConfigError('test message');
      expect(error.missingVars).toEqual([]);
    });

    it('should be instanceof Error', () => {
      const error = new ConfigError('test message');
      expect(error).toBeInstanceOf(Error);
    });
  });
});
