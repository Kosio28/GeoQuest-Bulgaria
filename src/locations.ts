import seeds from './data/google-location-seeds.json' with { type: 'json' };
import { inBulgaria, type Coordinates } from './boundary.ts';
import { environments, regionOf, type Environment } from './location-catalog.ts';

export interface LocationSeed {
  id: string;
  point: Coordinates;
  region: string;
  environment: Environment;
}

interface CoordinateHint {
  coordinates: Coordinates;
  region: string;
  environment: Environment;
}

export function toLocationSeed({ coordinates, region, environment }: CoordinateHint): LocationSeed {
  return { id: coordinates.map(value => value.toFixed(5)).join(','), point: coordinates, region, environment };
}

export const locationSeeds = (seeds as CoordinateHint[])
  .filter(hint => inBulgaria(hint.coordinates))
  .map(toLocationSeed);

export function mergePublishedLocations(rows: unknown): LocationSeed[] {
  if (!Array.isArray(rows) || !rows.length) return locationSeeds;
  const pool = new Map(locationSeeds.map(seed => [seed.id, seed]));
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const coordinates: Coordinates = [row.longitude, row.latitude];
    const environment = environments.find(value => value === row.environment);
    if (!environment || !inBulgaria(coordinates)) continue;
    const seed = toLocationSeed({ coordinates, region: regionOf(coordinates), environment });
    pool.set(seed.id, seed);
  }
  return [...pool.values()];
}

export function resolvedLocation(seed: LocationSeed, point: Coordinates): LocationSeed {
  return { ...seed, point: [...point] as Coordinates };
}
