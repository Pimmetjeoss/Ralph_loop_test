/**
 * Unit tests for the logger module.
 *
 * Tests LogLevel ordering, message filtering, JSON output format,
 * context handling, and stderr/stdout routing.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  LogLevel,
  Logger,
  getLogger,
  resetLogger,
  type LogEntry,
} from '../../src/lib/logger.js';

describe('logger module', () => {
  // Store original env vars to restore after each test
  const originalEnv = { ...process.env };

  beforeEach(() => {
    // Reset logger singleton before each test
    resetLogger();
    // Clear relevant env vars
    delete process.env.LOG_LEVEL;
    delete process.env.NODE_ENV;
  });

  afterEach(() => {
    // Restore original env vars after each test
    process.env = { ...originalEnv };
    // Reset logger singleton
    resetLogger();
    // Restore console mocks
    vi.restoreAllMocks();
  });

  describe('LogLevel enum ordering', () => {
    it('should have DEBUG as the lowest level (0)', () => {
      expect(LogLevel.DEBUG).toBe(0);
    });

    it('should have INFO greater than DEBUG', () => {
      expect(LogLevel.INFO).toBeGreaterThan(LogLevel.DEBUG);
    });

    it('should have WARN greater than INFO', () => {
      expect(LogLevel.WARN).toBeGreaterThan(LogLevel.INFO);
    });

    it('should have ERROR greater than WARN', () => {
      expect(LogLevel.ERROR).toBeGreaterThan(LogLevel.WARN);
    });

    it('should have correct ordering: DEBUG < INFO < WARN < ERROR', () => {
      expect(LogLevel.DEBUG).toBeLessThan(LogLevel.INFO);
      expect(LogLevel.INFO).toBeLessThan(LogLevel.WARN);
      expect(LogLevel.WARN).toBeLessThan(LogLevel.ERROR);
    });
  });

  describe('Logger message filtering by minLevel', () => {
    it('should filter out DEBUG messages when minLevel is INFO', () => {
      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const logger = new Logger({ minLevel: LogLevel.INFO });

      logger.debug('debug message');

      expect(consoleSpy).not.toHaveBeenCalled();
    });

    it('should output INFO messages when minLevel is INFO', () => {
      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const logger = new Logger({ minLevel: LogLevel.INFO });

      logger.info('info message');

      expect(consoleSpy).toHaveBeenCalled();
    });

    it('should filter out DEBUG and INFO when minLevel is WARN', () => {
      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const logger = new Logger({ minLevel: LogLevel.WARN });

      logger.debug('debug message');
      logger.info('info message');

      expect(consoleSpy).not.toHaveBeenCalled();
    });

    it('should output WARN messages when minLevel is WARN', () => {
      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const logger = new Logger({ minLevel: LogLevel.WARN });

      logger.warn('warn message');

      expect(consoleSpy).toHaveBeenCalled();
    });

    it('should filter out DEBUG, INFO, and WARN when minLevel is ERROR', () => {
      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const logger = new Logger({ minLevel: LogLevel.ERROR });

      logger.debug('debug message');
      logger.info('info message');
      logger.warn('warn message');

      expect(consoleSpy).not.toHaveBeenCalled();
      expect(consoleErrorSpy).not.toHaveBeenCalled();
    });

    it('should output ERROR messages when minLevel is ERROR', () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const logger = new Logger({ minLevel: LogLevel.ERROR });

      logger.error('error message');

      expect(consoleErrorSpy).toHaveBeenCalled();
    });

    it('should output all messages when minLevel is DEBUG', () => {
      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const logger = new Logger({ minLevel: LogLevel.DEBUG });

      logger.debug('debug message');
      logger.info('info message');
      logger.warn('warn message');
      logger.error('error message');

      expect(consoleSpy).toHaveBeenCalledTimes(3); // debug, info, warn
      expect(consoleErrorSpy).toHaveBeenCalledTimes(1); // error
    });
  });

  describe('Logger JSON output format', () => {
    it('should output valid JSON with timestamp, level, and message', () => {
      let capturedOutput = '';
      vi.spyOn(console, 'log').mockImplementation((output: string) => {
        capturedOutput = output;
      });

      const logger = new Logger({ minLevel: LogLevel.INFO, pretty: false });
      logger.info('test message');

      const parsed = JSON.parse(capturedOutput) as LogEntry;
      expect(parsed).toHaveProperty('timestamp');
      expect(parsed).toHaveProperty('level', 'INFO');
      expect(parsed).toHaveProperty('message', 'test message');
    });

    it('should have ISO 8601 formatted timestamp', () => {
      let capturedOutput = '';
      vi.spyOn(console, 'log').mockImplementation((output: string) => {
        capturedOutput = output;
      });

      const logger = new Logger({ minLevel: LogLevel.INFO, pretty: false });
      logger.info('test message');

      const parsed = JSON.parse(capturedOutput) as LogEntry;
      // ISO 8601 format regex
      const iso8601Regex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
      expect(parsed.timestamp).toMatch(iso8601Regex);
    });

    it('should output correct level string for each level', () => {
      let capturedOutput = '';
      const mockLog = vi.spyOn(console, 'log').mockImplementation((output: string) => {
        capturedOutput = output;
      });
      const mockError = vi.spyOn(console, 'error').mockImplementation((output: string) => {
        capturedOutput = output;
      });

      const logger = new Logger({ minLevel: LogLevel.DEBUG, pretty: false });

      logger.debug('test');
      expect(JSON.parse(capturedOutput)).toHaveProperty('level', 'DEBUG');

      logger.info('test');
      expect(JSON.parse(capturedOutput)).toHaveProperty('level', 'INFO');

      logger.warn('test');
      expect(JSON.parse(capturedOutput)).toHaveProperty('level', 'WARN');

      logger.error('test');
      expect(JSON.parse(capturedOutput)).toHaveProperty('level', 'ERROR');

      mockLog.mockRestore();
      mockError.mockRestore();
    });
  });

  describe('Logger context handling', () => {
    it('should include context when provided', () => {
      let capturedOutput = '';
      vi.spyOn(console, 'log').mockImplementation((output: string) => {
        capturedOutput = output;
      });

      const logger = new Logger({ minLevel: LogLevel.INFO, pretty: false });
      logger.info('test message', { userId: 123, action: 'login' });

      const parsed = JSON.parse(capturedOutput) as LogEntry;
      expect(parsed.context).toEqual({ userId: 123, action: 'login' });
    });

    it('should not include context property when context is undefined', () => {
      let capturedOutput = '';
      vi.spyOn(console, 'log').mockImplementation((output: string) => {
        capturedOutput = output;
      });

      const logger = new Logger({ minLevel: LogLevel.INFO, pretty: false });
      logger.info('test message');

      const parsed = JSON.parse(capturedOutput) as LogEntry;
      expect(parsed).not.toHaveProperty('context');
    });

    it('should not include context property when context is empty object', () => {
      let capturedOutput = '';
      vi.spyOn(console, 'log').mockImplementation((output: string) => {
        capturedOutput = output;
      });

      const logger = new Logger({ minLevel: LogLevel.INFO, pretty: false });
      logger.info('test message', {});

      const parsed = JSON.parse(capturedOutput) as LogEntry;
      expect(parsed).not.toHaveProperty('context');
    });

    it('should handle nested context objects', () => {
      let capturedOutput = '';
      vi.spyOn(console, 'log').mockImplementation((output: string) => {
        capturedOutput = output;
      });

      const logger = new Logger({ minLevel: LogLevel.INFO, pretty: false });
      logger.info('test message', {
        user: { id: 123, name: 'John' },
        metadata: { timestamp: 1234567890 },
      });

      const parsed = JSON.parse(capturedOutput) as LogEntry;
      expect(parsed.context).toEqual({
        user: { id: 123, name: 'John' },
        metadata: { timestamp: 1234567890 },
      });
    });
  });

  describe('Logger.error() writes to stderr', () => {
    it('should write ERROR messages to stderr', () => {
      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const logger = new Logger({ minLevel: LogLevel.DEBUG });

      logger.error('error message');

      expect(consoleErrorSpy).toHaveBeenCalled();
      expect(consoleSpy).not.toHaveBeenCalled();
    });

    it('should write DEBUG, INFO, WARN to stdout', () => {
      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const logger = new Logger({ minLevel: LogLevel.DEBUG });

      logger.debug('debug message');
      logger.info('info message');
      logger.warn('warn message');

      expect(consoleSpy).toHaveBeenCalledTimes(3);
      expect(consoleErrorSpy).not.toHaveBeenCalled();
    });
  });

  describe('Logger pretty mode', () => {
    it('should format JSON with indentation when pretty is true', () => {
      let capturedOutput = '';
      vi.spyOn(console, 'log').mockImplementation((output: string) => {
        capturedOutput = output;
      });

      const logger = new Logger({ minLevel: LogLevel.INFO, pretty: true });
      logger.info('test message');

      // Pretty-printed JSON should contain newlines
      expect(capturedOutput).toContain('\n');
      // Should still be valid JSON
      expect(() => JSON.parse(capturedOutput)).not.toThrow();
    });

    it('should output compact JSON when pretty is false', () => {
      let capturedOutput = '';
      vi.spyOn(console, 'log').mockImplementation((output: string) => {
        capturedOutput = output;
      });

      const logger = new Logger({ minLevel: LogLevel.INFO, pretty: false });
      logger.info('test message');

      // Compact JSON should not contain newlines
      expect(capturedOutput).not.toContain('\n');
    });

    it('should default to non-pretty mode', () => {
      let capturedOutput = '';
      vi.spyOn(console, 'log').mockImplementation((output: string) => {
        capturedOutput = output;
      });

      const logger = new Logger({ minLevel: LogLevel.INFO });
      logger.info('test message');

      // Default should be compact JSON (no newlines)
      expect(capturedOutput).not.toContain('\n');
    });
  });

  describe('getLogger() environment variable handling', () => {
    it('should set minLevel to DEBUG when LOG_LEVEL is "debug"', () => {
      process.env.LOG_LEVEL = 'debug';

      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const logger = getLogger();

      logger.debug('debug message');

      expect(consoleSpy).toHaveBeenCalled();
    });

    it('should set minLevel to INFO when LOG_LEVEL is not "debug"', () => {
      process.env.LOG_LEVEL = 'info';

      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const logger = getLogger();

      logger.debug('debug message');

      expect(consoleSpy).not.toHaveBeenCalled();
    });

    it('should set minLevel to INFO when LOG_LEVEL is undefined', () => {
      delete process.env.LOG_LEVEL;

      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const logger = getLogger();

      logger.debug('debug message');

      expect(consoleSpy).not.toHaveBeenCalled();
    });

    it('should set pretty mode to false when NODE_ENV is "production"', () => {
      process.env.NODE_ENV = 'production';

      let capturedOutput = '';
      vi.spyOn(console, 'log').mockImplementation((output: string) => {
        capturedOutput = output;
      });

      const logger = getLogger();
      logger.info('test message');

      // Production mode should output compact JSON (no newlines)
      expect(capturedOutput).not.toContain('\n');
    });

    it('should set pretty mode to true when NODE_ENV is not "production"', () => {
      process.env.NODE_ENV = 'development';

      let capturedOutput = '';
      vi.spyOn(console, 'log').mockImplementation((output: string) => {
        capturedOutput = output;
      });

      const logger = getLogger();
      logger.info('test message');

      // Non-production mode should output pretty JSON (with newlines)
      expect(capturedOutput).toContain('\n');
    });

    it('should set pretty mode to true when NODE_ENV is undefined', () => {
      delete process.env.NODE_ENV;

      let capturedOutput = '';
      vi.spyOn(console, 'log').mockImplementation((output: string) => {
        capturedOutput = output;
      });

      const logger = getLogger();
      logger.info('test message');

      // Undefined NODE_ENV should default to pretty mode
      expect(capturedOutput).toContain('\n');
    });
  });

  describe('getLogger() singleton behavior', () => {
    it('should return the same logger instance on subsequent calls', () => {
      const logger1 = getLogger();
      const logger2 = getLogger();

      expect(logger1).toBe(logger2);
    });

    it('should create new logger after resetLogger()', () => {
      const logger1 = getLogger();
      resetLogger();
      const logger2 = getLogger();

      expect(logger1).not.toBe(logger2);
    });
  });

  describe('resetLogger()', () => {
    it('should allow environment variables to be re-read after reset', () => {
      // First logger with default settings (triggers caching)
      delete process.env.LOG_LEVEL;
      const _logger1 = getLogger();

      // Reset and change env
      resetLogger();
      process.env.LOG_LEVEL = 'debug';

      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const logger2 = getLogger();

      // New logger should respect updated env
      logger2.debug('debug message');
      expect(consoleSpy).toHaveBeenCalled();
    });
  });
});
