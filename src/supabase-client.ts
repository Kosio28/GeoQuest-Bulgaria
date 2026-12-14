import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AUTH_STORAGE_KEY, supabaseKey, supabaseUrl } from './account-entry.ts';

let client: SupabaseClient | undefined;
export function getSupabaseClient() {
  if (!supabaseUrl || !supabaseKey?.startsWith('sb_publishable_')) return;
  return client ??= createClient(supabaseUrl, supabaseKey, { auth: { storageKey: AUTH_STORAGE_KEY } });
}
