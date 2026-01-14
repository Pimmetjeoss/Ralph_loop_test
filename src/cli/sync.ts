#!/usr/bin/env node

/**
 * CLI Sync Orchestrator
 *
 * Main entry point for the Bol.com to Supabase sync process.
 * Orchestrates authentication, orders sync, and offers sync.
 */

import { loadConfig, ConfigError } from '../lib/config.js';
import { getLogger, Logger } from '../lib/logger.js';
import { getToken, clearTokenCache } from '../services/auth.js';
import { fetchAndStoreOrders, fetchAndStoreOffers, FetchAndStoreOrdersResult, FetchAndStoreOffersResult } from '../services/bolApi.js';

/**
 * Tracks whether a shutdown has been requested via SIGINT/SIGTERM.
 * Used to allow in-progress operations to complete gracefully before exiting.
 */
let shutdownRequested = false;

/**
 * Returns whether a graceful shutdown has been requested.
 * @returns true if SIGINT or SIGTERM has been received
 */
export function isShutdownRequested(): boolean {
  return shutdownRequested;
}

/**
 * Resets the shutdown state (primarily for testing purposes).
 */
export function resetShutdownState(): void {
  shutdownRequested = false;
}

/**
 * Sets up graceful shutdown handlers for SIGINT and SIGTERM.
 * When a signal is received:
 * 1. Sets the shutdownRequested flag
 * 2. Logs the shutdown request
 * 3. If called twice, forces immediate exit
 *
 * @param logger - Logger instance for output
 */
export function setupShutdownHandlers(logger: Logger): void {
  let forceExitOnSecondSignal = false;

  const handleShutdown = (signal: string): void => {
    if (shutdownRequested) {
      // Second signal - force exit immediately
      if (forceExitOnSecondSignal) {
        logger.warn(`Received ${signal} again, forcing immediate exit`);
        process.exit(130); // 128 + 2 (SIGINT) standard exit code
      }
      forceExitOnSecondSignal = true;
      logger.warn(`Received ${signal}, press Ctrl+C again to force exit`);
      return;
    }

    shutdownRequested = true;
    logger.info(`Received ${signal}, initiating graceful shutdown...`);
    logger.info('Waiting for current operation to complete. Press Ctrl+C again to force exit.');
  };

  // Handle SIGINT (Ctrl+C)
  process.on('SIGINT', () => handleShutdown('SIGINT'));

  // Handle SIGTERM (kill command, container orchestration)
  process.on('SIGTERM', () => handleShutdown('SIGTERM'));
}

/**
 * Command-line arguments parsed from process.argv.
 */
export interface SyncOptions {
  /** Run in verbose/debug mode */
  verbose: boolean;
  /** Show help message */
  help: boolean;
  /** Sync only orders (skip offers) */
  ordersOnly: boolean;
  /** Sync only offers (skip orders) */
  offersOnly: boolean;
}

/**
 * Parses command-line arguments into SyncOptions.
 *
 * Supported flags:
 * - --verbose, -v: Enable debug logging
 * - --help, -h: Show help message
 * - --orders-only: Sync only orders
 * - --offers-only: Sync only offers
 *
 * @param args - Command-line arguments (typically process.argv.slice(2))
 * @returns Parsed options
 */
export function parseArgs(args: string[]): SyncOptions {
  const options: SyncOptions = {
    verbose: false,
    help: false,
    ordersOnly: false,
    offersOnly: false,
  };

  for (const arg of args) {
    switch (arg) {
      case '--verbose':
      case '-v':
        options.verbose = true;
        break;
      case '--help':
      case '-h':
        options.help = true;
        break;
      case '--orders-only':
        options.ordersOnly = true;
        break;
      case '--offers-only':
        options.offersOnly = true;
        break;
      default:
        // Ignore unknown arguments for forward compatibility
        break;
    }
  }

  return options;
}

/**
 * Displays help message with usage information.
 */
export function showHelp(): void {
  console.log(`
Bol.com to Supabase Sync

Usage: npm run sync [options]

Options:
  --verbose, -v    Enable verbose/debug logging
  --help, -h       Show this help message
  --orders-only    Sync only orders (skip offers)
  --offers-only    Sync only offers (skip orders)

Environment Variables (required):
  BOL_CLIENT_ID            Bol.com API client ID
  BOL_CLIENT_SECRET        Bol.com API client secret
  SUPABASE_URL             Supabase project URL
  SUPABASE_SERVICE_ROLE_KEY Supabase service role key

Examples:
  npm run sync                  # Full sync (orders and offers)
  npm run sync -- --verbose     # Full sync with debug logging
  npm run sync -- --orders-only # Sync only orders
`);
}

/**
 * Result of the sync operation.
 */
export interface SyncResult {
  /** Whether the sync completed successfully (no fatal errors) */
  success: boolean;
  /** Orders sync result (null if skipped) */
  orders: FetchAndStoreOrdersResult | null;
  /** Offers sync result (null if skipped) */
  offers: FetchAndStoreOffersResult | null;
  /** Any errors that occurred during sync */
  errors: string[];
}

/**
 * Initializes the CLI application.
 * Loads configuration, initializes logger, and validates environment.
 *
 * @param options - Parsed command-line options
 * @returns Logger instance for the sync process
 * @throws {ConfigError} If required environment variables are missing
 */
export function initialize(options: SyncOptions): Logger {
  // Load and validate environment configuration
  // This will throw ConfigError if required vars are missing
  loadConfig();

  // Get logger (respects LOG_LEVEL env var, verbose flag overrides)
  if (options.verbose) {
    process.env.LOG_LEVEL = 'debug';
  }

  const logger = getLogger();

  logger.info('Bol.com to Supabase sync initialized', {
    verbose: options.verbose,
    ordersOnly: options.ordersOnly,
    offersOnly: options.offersOnly,
  });

  return logger;
}

/**
 * Runs the main sync flow.
 *
 * Orchestrates the sync process:
 * 1. Authenticate with Bol.com (validates credentials, caches token)
 * 2. Fetch and store orders (unless offersOnly)
 * 3. Fetch and store offers (unless ordersOnly)
 *
 * Handles token expiration mid-sync by clearing the cache and letting
 * the auth service automatically re-authenticate on the next API call.
 *
 * @param options - Sync options controlling which data to sync
 * @param logger - Logger instance for output
 * @returns SyncResult with operation results and any errors
 */
export async function runSync(options: SyncOptions, logger: Logger): Promise<SyncResult> {
  const result: SyncResult = {
    success: true,
    orders: null,
    offers: null,
    errors: [],
  };

  // Step 1: Authenticate with Bol.com
  // This validates credentials and caches the token for subsequent API calls
  logger.info('Step 1: Authenticating with Bol.com...');
  try {
    const token = await getToken();
    logger.info('Authentication successful', {
      expiresAt: new Date(token.expiresAt).toISOString(),
    });
  } catch (error) {
    const errorMessage = `Authentication failed: ${error instanceof Error ? error.message : String(error)}`;
    logger.error(errorMessage);
    result.errors.push(errorMessage);
    result.success = false;
    // Cannot proceed without authentication
    return result;
  }

  // Check for shutdown before starting orders sync
  if (shutdownRequested) {
    logger.info('Shutdown requested, skipping orders sync');
    result.errors.push('Sync interrupted by shutdown signal');
    return result;
  }

  // Step 2: Fetch and store orders (unless offersOnly)
  if (!options.offersOnly) {
    logger.info('Step 2: Syncing orders...');
    try {
      result.orders = await fetchAndStoreOrders();
      logger.info('Orders sync completed', {
        successCount: result.orders.successCount,
        failureCount: result.orders.failureCount,
        notFoundCount: result.orders.notFoundCount,
      });

      // Log any order failures as errors
      for (const failure of result.orders.failures) {
        result.errors.push(`Order ${failure.orderId}: ${failure.error}`);
      }
    } catch (error) {
      const errorMessage = `Orders sync failed: ${error instanceof Error ? error.message : String(error)}`;
      logger.error(errorMessage);
      result.errors.push(errorMessage);

      // Check if this is a token expiration issue and clear cache for next attempt
      if (error instanceof Error && error.message.includes('401')) {
        logger.warn('Token may have expired mid-sync, clearing cache for offers sync');
        clearTokenCache();
      }
    }
  } else {
    logger.info('Step 2: Skipping orders sync (--offers-only flag)');
  }

  // Check for shutdown before starting offers sync
  if (shutdownRequested) {
    logger.info('Shutdown requested, skipping offers sync');
    result.errors.push('Sync interrupted by shutdown signal');
    return result;
  }

  // Step 3: Fetch and store offers (unless ordersOnly)
  if (!options.ordersOnly) {
    logger.info('Step 3: Syncing offers...');
    try {
      result.offers = await fetchAndStoreOffers();
      logger.info('Offers sync completed', {
        successCount: result.offers.successCount,
        failureCount: result.offers.failureCount,
        notFoundCount: result.offers.notFoundCount,
      });

      // Log any offer failures as errors
      for (const failure of result.offers.failures) {
        result.errors.push(`Offer ${failure.offerId}: ${failure.error}`);
      }
    } catch (error) {
      const errorMessage = `Offers sync failed: ${error instanceof Error ? error.message : String(error)}`;
      logger.error(errorMessage);
      result.errors.push(errorMessage);
    }
  } else {
    logger.info('Step 3: Skipping offers sync (--orders-only flag)');
  }

  // Determine overall success based on whether any fatal errors occurred
  // Note: Individual item failures don't mark the sync as failed,
  // only fatal errors that prevent the sync from completing
  if (result.orders && result.orders.failureCount > 0) {
    result.success = false;
  }
  if (result.offers && result.offers.failureCount > 0) {
    result.success = false;
  }

  return result;
}

/**
 * Main entry point for the sync CLI.
 * This function is called when the script is run directly.
 */
export async function main(): Promise<void> {
  // Parse command-line arguments
  const args = process.argv.slice(2);
  const options = parseArgs(args);

  // Show help and exit if requested
  if (options.help) {
    showHelp();
    process.exit(0);
  }

  try {
    // Initialize configuration and logger
    const logger = initialize(options);

    // Set up graceful shutdown handlers
    setupShutdownHandlers(logger);

    logger.info('Starting sync process');

    // Run the main sync flow
    const result = await runSync(options, logger);

    // Log final summary
    logger.info('=== Sync Summary ===');
    if (result.orders) {
      logger.info(`Orders: ${result.orders.successCount} synced, ${result.orders.failureCount} failed, ${result.orders.notFoundCount} not found`);
    }
    if (result.offers) {
      logger.info(`Offers: ${result.offers.successCount} synced, ${result.offers.failureCount} failed, ${result.offers.notFoundCount} not found`);
    }

    if (result.errors.length > 0) {
      logger.warn(`Total errors: ${result.errors.length}`);
    }

    if (shutdownRequested) {
      logger.info('Sync interrupted by shutdown signal');
      process.exit(130); // 128 + 2 (SIGINT) standard exit code for interrupted
    } else {
      logger.info(`Sync ${result.success ? 'completed successfully' : 'completed with errors'}`);
    }

    // Exit with appropriate code
    process.exit(result.success ? 0 : 1);
  } catch (error) {
    // Handle configuration errors
    if (error instanceof ConfigError) {
      console.error(`Configuration error: ${error.message}`);
      if (error.missingVars.length > 0) {
        console.error(`Missing variables: ${error.missingVars.join(', ')}`);
      }
      process.exit(1);
    }

    // Handle other unexpected errors
    console.error('Unexpected error during initialization:', error);
    process.exit(1);
  }
}

// Run main when this module is executed directly
void main();
