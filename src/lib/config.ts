import { config as loadEnv } from 'dotenv';

/**
 * Application configuration loaded from environment variables.
 */
export interface Config {
  bol: {
    clientId: string;
    clientSecret: string;
  };
  supabase: {
    url: string;
    serviceRoleKey: string;
  };
}

/**
 * Configuration validation error thrown when required environment
 * variables are missing or invalid.
 */
export class ConfigError extends Error {
  constructor(
    message: string,
    public readonly missingVars: string[] = []
  ) {
    super(message);
    this.name = 'ConfigError';
  }
}

/**
 * Loads and validates environment configuration.
 * Reads from .env file and process.env, validates all required
 * variables are present, and returns a typed config object.
 *
 * @throws {ConfigError} If required environment variables are missing
 * @returns Validated configuration object
 */
export function loadConfig(): Config {
  // Load .env file (does not override existing env vars)
  loadEnv();

  const requiredVars = [
    'BOL_CLIENT_ID',
    'BOL_CLIENT_SECRET',
    'SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
  ] as const;

  const missingVars: string[] = [];

  for (const varName of requiredVars) {
    const value = process.env[varName];
    if (!value || value.trim() === '') {
      missingVars.push(varName);
    }
  }

  if (missingVars.length > 0) {
    throw new ConfigError(
      `Missing required environment variables: ${missingVars.join(', ')}. ` +
        'See .env.example for required configuration.',
      missingVars
    );
  }

  // Validate Supabase URL format
  const supabaseUrl = process.env.SUPABASE_URL!;
  try {
    new URL(supabaseUrl);
  } catch {
    throw new ConfigError(
      `Invalid SUPABASE_URL: "${supabaseUrl}" is not a valid URL.`
    );
  }

  return {
    bol: {
      clientId: process.env.BOL_CLIENT_ID!,
      clientSecret: process.env.BOL_CLIENT_SECRET!,
    },
    supabase: {
      url: supabaseUrl,
      serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY!,
    },
  };
}

// Singleton instance for lazy loading
let cachedConfig: Config | null = null;

/**
 * Gets the application configuration, loading it on first call.
 * Subsequent calls return the cached configuration.
 *
 * @throws {ConfigError} If required environment variables are missing
 * @returns Validated configuration object
 */
export function getConfig(): Config {
  if (!cachedConfig) {
    cachedConfig = loadConfig();
  }
  return cachedConfig;
}

/**
 * Resets the cached configuration. Useful for testing.
 */
export function resetConfig(): void {
  cachedConfig = null;
}
