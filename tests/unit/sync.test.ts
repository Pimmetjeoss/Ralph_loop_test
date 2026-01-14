/**
 * Unit tests for the CLI sync module.
 *
 * Tests command-line argument parsing and shutdown handling functionality.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Import the functions we're testing
import {
  parseArgs,
  isShutdownRequested,
  resetShutdownState,
  setupShutdownHandlers,
  SyncOptions,
} from '../../src/cli/sync.js';
import { Logger } from '../../src/lib/logger.js';

describe('sync module', () => {
  describe('parseArgs()', () => {
    it('should return default options for empty args', () => {
      const options = parseArgs([]);

      expect(options).toEqual({
        verbose: false,
        help: false,
        ordersOnly: false,
        offersOnly: false,
      });
    });

    it('should parse --verbose flag', () => {
      const options = parseArgs(['--verbose']);

      expect(options.verbose).toBe(true);
      expect(options.help).toBe(false);
      expect(options.ordersOnly).toBe(false);
      expect(options.offersOnly).toBe(false);
    });

    it('should parse -v flag as verbose', () => {
      const options = parseArgs(['-v']);

      expect(options.verbose).toBe(true);
    });

    it('should parse --help flag', () => {
      const options = parseArgs(['--help']);

      expect(options.help).toBe(true);
      expect(options.verbose).toBe(false);
      expect(options.ordersOnly).toBe(false);
      expect(options.offersOnly).toBe(false);
    });

    it('should parse -h flag as help', () => {
      const options = parseArgs(['-h']);

      expect(options.help).toBe(true);
    });

    it('should parse --orders-only flag', () => {
      const options = parseArgs(['--orders-only']);

      expect(options.ordersOnly).toBe(true);
      expect(options.offersOnly).toBe(false);
      expect(options.verbose).toBe(false);
      expect(options.help).toBe(false);
    });

    it('should parse --offers-only flag', () => {
      const options = parseArgs(['--offers-only']);

      expect(options.offersOnly).toBe(true);
      expect(options.ordersOnly).toBe(false);
      expect(options.verbose).toBe(false);
      expect(options.help).toBe(false);
    });

    it('should ignore unknown arguments', () => {
      const options = parseArgs(['--unknown', '-x', 'some-value', '--another-unknown']);

      expect(options).toEqual({
        verbose: false,
        help: false,
        ordersOnly: false,
        offersOnly: false,
      });
    });

    it('should parse multiple flags together', () => {
      const options = parseArgs(['--verbose', '--orders-only']);

      expect(options.verbose).toBe(true);
      expect(options.ordersOnly).toBe(true);
      expect(options.help).toBe(false);
      expect(options.offersOnly).toBe(false);
    });

    it('should parse mixed short and long flags', () => {
      const options = parseArgs(['-v', '--help', '--offers-only']);

      expect(options.verbose).toBe(true);
      expect(options.help).toBe(true);
      expect(options.offersOnly).toBe(true);
      expect(options.ordersOnly).toBe(false);
    });

    it('should handle flags in any order', () => {
      const options1 = parseArgs(['--verbose', '--help']);
      const options2 = parseArgs(['--help', '--verbose']);

      expect(options1.verbose).toBe(true);
      expect(options1.help).toBe(true);
      expect(options2.verbose).toBe(true);
      expect(options2.help).toBe(true);
    });

    it('should ignore unknown arguments mixed with known flags', () => {
      const options = parseArgs(['--unknown', '-v', 'positional', '--orders-only', '--foo=bar']);

      expect(options.verbose).toBe(true);
      expect(options.ordersOnly).toBe(true);
      expect(options.help).toBe(false);
      expect(options.offersOnly).toBe(false);
    });
  });

  describe('shutdown state management', () => {
    beforeEach(() => {
      // Reset shutdown state before each test
      resetShutdownState();
    });

    afterEach(() => {
      // Clean up shutdown state after each test
      resetShutdownState();
    });

    it('should return false for isShutdownRequested() initially', () => {
      expect(isShutdownRequested()).toBe(false);
    });

    it('should return false after resetShutdownState()', () => {
      // We can't directly set shutdownRequested, but we can verify reset works
      resetShutdownState();
      expect(isShutdownRequested()).toBe(false);
    });

    it('should clear shutdown flag with resetShutdownState()', () => {
      // Reset and verify it's false
      resetShutdownState();
      const initialState = isShutdownRequested();

      // Reset again (should still be false)
      resetShutdownState();
      const stateAfterReset = isShutdownRequested();

      expect(initialState).toBe(false);
      expect(stateAfterReset).toBe(false);
    });
  });

  describe('setupShutdownHandlers()', () => {
    let mockLogger: Logger;
    let sigintListeners: Array<() => void>;
    let sigtermListeners: Array<() => void>;
    let _originalProcessOn: typeof process.on;

    beforeEach(() => {
      // Reset shutdown state
      resetShutdownState();

      // Create mock logger
      mockLogger = {
        debug: vi.fn(),
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
      } as unknown as Logger;

      // Track signal listeners
      sigintListeners = [];
      sigtermListeners = [];

      // Mock process.on to capture listeners
      _originalProcessOn = process.on;
      vi.spyOn(process, 'on').mockImplementation((event: string, listener: () => void) => {
        if (event === 'SIGINT') {
          sigintListeners.push(listener);
        } else if (event === 'SIGTERM') {
          sigtermListeners.push(listener);
        }
        return process;
      });
    });

    afterEach(() => {
      // Restore original process.on
      vi.restoreAllMocks();
      resetShutdownState();
    });

    it('should register SIGINT handler', () => {
      setupShutdownHandlers(mockLogger);

      expect(sigintListeners.length).toBeGreaterThan(0);
    });

    it('should register SIGTERM handler', () => {
      setupShutdownHandlers(mockLogger);

      expect(sigtermListeners.length).toBeGreaterThan(0);
    });

    it('should set shutdownRequested on SIGINT', () => {
      setupShutdownHandlers(mockLogger);

      // Verify shutdown not requested initially
      expect(isShutdownRequested()).toBe(false);

      // Trigger SIGINT handler
      if (sigintListeners.length > 0) {
        sigintListeners[0]();
      }

      // Verify shutdown is now requested
      expect(isShutdownRequested()).toBe(true);
    });

    it('should set shutdownRequested on SIGTERM', () => {
      setupShutdownHandlers(mockLogger);

      // Verify shutdown not requested initially
      expect(isShutdownRequested()).toBe(false);

      // Trigger SIGTERM handler
      if (sigtermListeners.length > 0) {
        sigtermListeners[0]();
      }

      // Verify shutdown is now requested
      expect(isShutdownRequested()).toBe(true);
    });

    it('should log info message on first SIGINT', () => {
      setupShutdownHandlers(mockLogger);

      // Trigger SIGINT handler
      if (sigintListeners.length > 0) {
        sigintListeners[0]();
      }

      expect(mockLogger.info).toHaveBeenCalledWith(
        expect.stringContaining('SIGINT')
      );
    });

    it('should log info message on first SIGTERM', () => {
      setupShutdownHandlers(mockLogger);

      // Trigger SIGTERM handler
      if (sigtermListeners.length > 0) {
        sigtermListeners[0]();
      }

      expect(mockLogger.info).toHaveBeenCalledWith(
        expect.stringContaining('SIGTERM')
      );
    });

    it('should log warning on second signal', () => {
      setupShutdownHandlers(mockLogger);

      // Trigger SIGINT handler twice
      if (sigintListeners.length > 0) {
        sigintListeners[0](); // First signal
        sigintListeners[0](); // Second signal
      }

      // Should have warned about pressing Ctrl+C again
      expect(mockLogger.warn).toHaveBeenCalled();
    });
  });

  describe('SyncOptions interface', () => {
    it('should allow creating valid SyncOptions object', () => {
      const options: SyncOptions = {
        verbose: true,
        help: false,
        ordersOnly: true,
        offersOnly: false,
      };

      expect(options.verbose).toBe(true);
      expect(options.help).toBe(false);
      expect(options.ordersOnly).toBe(true);
      expect(options.offersOnly).toBe(false);
    });

    it('should have all required properties', () => {
      const options = parseArgs([]);

      expect(options).toHaveProperty('verbose');
      expect(options).toHaveProperty('help');
      expect(options).toHaveProperty('ordersOnly');
      expect(options).toHaveProperty('offersOnly');
    });
  });
});
