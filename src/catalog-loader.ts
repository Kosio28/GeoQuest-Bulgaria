import { supabaseKey, supabaseUrl } from './account-entry.ts';
import { distinctEntries, validEntry } from './location-catalog.ts';
import { locationSeeds, toLocationSeed, type LocationSeed } from './locations.ts';

const CACHE_KEY = 'geoquest-google-location-catalog-v1';

function cachedSeeds(): LocationSeed[] {
  try {
    const cached: unknown = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
    if (Array.isArray(cached)) return cached.filter(validEntry).map(toLocationSeed);
  } catch { /* Optional cache. */ }
  return locationSeeds;
}

/** Verified catalog entries are hints. Street View still resolves the starting image. */
export async function loadLocationCatalog(): Promise<LocationSeed[]> {
  if (!supabaseUrl || !supabaseKey?.startsWith('sb_publishable_')) return locationSeeds;
  try {
    const endpoint = supabaseUrl.replace(/\/$/, '') + '/rest/v1/location_catalog';
    const query = 'select=metadata&verification_status=eq.verified&order=panorama_id&limit=1000';
    const response = await fetch(endpoint + '?' + query, {
      headers: { apikey: supabaseKey }, cache: 'no-store', signal: AbortSignal.timeout(4000),
    });
    if (response.ok) {
      const rows: unknown = await response.json();
      if (Array.isArray(rows)) {
        const entries = distinctEntries(rows.map(row => row?.metadata));
        try { localStorage.setItem(CACHE_KEY, JSON.stringify(entries)); } catch { /* Optional cache. */ }
        return entries.map(toLocationSeed);
      }
    }
  } catch { /* Cached or bundled seeds keep gameplay available during outages. */ }
  return cachedSeeds();
}
