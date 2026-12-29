import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Browser Supabase client (DISCONNECTED).
 *
 * Frontend-only mode: returns null so no browser requests are sent to the
 * previous Supabase project. Server-side code and database records are untouched.
 */
export function getSupabaseClient(): SupabaseClient | null {
  return null;
}
