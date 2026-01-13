import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { getConfig } from '../lib/config.js';
import { getLogger } from '../lib/logger.js';

/**
 * Supabase client singleton instance.
 * Initialized lazily on first access.
 */
let supabaseClient: SupabaseClient | null = null;

/**
 * Gets the Supabase client instance, creating it if necessary.
 * Uses service role key for full database access (server-side only).
 *
 * @returns Supabase client instance
 */
export function getSupabaseClient(): SupabaseClient {
  if (!supabaseClient) {
    const config = getConfig();
    const logger = getLogger();

    supabaseClient = createClient(
      config.supabase.url,
      config.supabase.serviceRoleKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    logger.debug('Supabase client initialized', {
      url: config.supabase.url,
    });
  }

  return supabaseClient;
}

/**
 * Resets the Supabase client singleton.
 * Useful for testing to force re-initialization.
 */
export function resetSupabaseClient(): void {
  supabaseClient = null;
}
