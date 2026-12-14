import seeds from './data/google-location-seeds.json' with { type: 'json' };
import { inBulgaria, type Coordinates } from './boundary.ts';
import type { CatalogEntry } from './location-catalog.ts';

export type Environment = 'urban' | 'rural' | 'unknown';
export interface LocationSeed {
  id: string;
  point: Coordinates;
  region: string;
  environment: Environment;
}

type CoordinateHint = Pick<CatalogEntry, 'coordinates' | 'region' | 'environment'>;

export function toLocationSeed({ coordinates, region, environment }: CoordinateHint): LocationSeed {
  return { id: coordinates.map(value => value.toFixed(5)).join(','), point: coordinates, region, environment };
}

export const locationSeeds = (seeds as CoordinateHint[])
  .filter(hint => inBulgaria(hint.coordinates))
  .map(toLocationSeed);

export function resolvedLocation(seed: LocationSeed, point: Coordinates): LocationSeed {
  return { ...seed, point: [...point] as Coordinates };
}
