import { supabaseKey, supabaseUrl } from './account-entry.ts';
import { locationSeeds, mergePublishedLocations, type LocationSeed } from './locations.ts';

/** Read editorial seeds once per game. Fall back to the bundled pool during outages. */
export async function loadLocationCatalog(): Promise<LocationSeed[]> {
  if (!supabaseUrl || !supabaseKey?.startsWith('sb_publishable_')) return locationSeeds;
  try {
    const endpoint = supabaseUrl.replace(/\/$/, '') + '/rest/v1/google_location_catalog';
    const query = 'select=longitude,latitude,environment&status=eq.published&order=id&limit=1000';
    const response = await fetch(endpoint + '?' + query, {
      headers: { apikey: supabaseKey }, cache: 'no-store', signal: AbortSignal.timeout(4000),
    });
    if (response.ok) return mergePublishedLocations(await response.json());
  } catch { /* Bundled seeds keep gameplay available during outages. */ }
  return locationSeeds;
}
