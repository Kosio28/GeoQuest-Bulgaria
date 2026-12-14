import seeds from './data/google-location-seeds.json' with { type: 'json' };
import { inBulgaria, type Coordinates } from './boundary.ts';

export type Environment = 'urban' | 'rural' | 'unknown';
export interface LocationSeed {
  id: string;
  point: Coordinates;
  region: string;
  environment: Environment;
}

export const locationSeeds: LocationSeed[] = (seeds as Array<{
  coordinates: Coordinates; region: string; environment: Environment;
}>).flatMap(({ coordinates, region, environment }) => {
  if (!inBulgaria(coordinates)) return [];
  return [{ id: coordinates.map(value => value.toFixed(5)).join(','), point: coordinates, region, environment }];
});

export function resolvedLocation(seed: LocationSeed, point: Coordinates): LocationSeed {
  return { ...seed, point: [...point] as Coordinates };
}
