import type { Coordinates } from './boundary.ts';

export const environments = ['urban', 'rural', 'unknown'] as const;
export type Environment = typeof environments[number];

// Geographic strata, deliberately not represented as administrative boundaries.
export function regionOf([lng, lat]: Coordinates) {
  return (lat >= 42.8 ? 'North' : 'South') + (lng < 24.2 ? 'west' : lng < 26.2 ? ' Central' : 'east');
}

export function separation(entry: { environment: Environment }) {
  return entry.environment === 'urban' ? 1500 : 3000;
}
