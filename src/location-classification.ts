import classifications from './data/location-classifications.json' with { type: 'json' };
import { distinctEntries, type CatalogEntry } from './location-catalog.ts';

const evidence: Readonly<Record<string, { coordinates: readonly number[]; environment: string }>> = classifications;

export function classifyLocation(entry: CatalogEntry, override?: unknown): CatalogEntry {
  if (override === 'urban' || override === 'mountain' || override === 'unknown') {
    return { ...entry, environment: override };
  }
  const classification = evidence[entry.id];
  const [lng, lat] = entry.coordinates;
  if (classification?.coordinates[0] === lng && classification.coordinates[1] === lat &&
      (classification.environment === 'urban' || classification.environment === 'mountain')) {
    return { ...entry, environment: classification.environment };
  }
  return { ...entry, environment: 'unknown' };
}

export function eligibleLocations(entries: CatalogEntry[]) {
  return distinctEntries(entries.filter(entry => entry.environment === 'urban' || entry.environment === 'mountain'));
}
