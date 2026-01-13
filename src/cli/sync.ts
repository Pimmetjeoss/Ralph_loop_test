#!/usr/bin/env node

/**
 * CLI Sync Orchestrator
 *
 * Main entry point for the Bol.com to Supabase sync process.
 * Orchestrates authentication, orders sync, and offers sync.
 */

import { loadConfig, ConfigError } from '../lib/config.js';
import { getLogger, Logger } from '../lib/logger.js';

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

    logger.info('Starting sync process');

    // TODO: T026 will implement the main sync flow here
    // - Step 1: Authenticate with Bol.com
    // - Step 2: Fetch and store orders (unless offersOnly)
    // - Step 3: Fetch and store offers (unless ordersOnly)

    logger.info('Sync process setup complete - awaiting T026 implementation');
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
main();
