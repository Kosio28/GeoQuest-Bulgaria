import { inBulgaria, type Coordinates } from './boundary.ts';
import { environments, type Environment } from './location-catalog.ts';
import { locationSeeds } from './locations.ts';
import { distanceMeters } from './game.ts';

export const catalogStatuses = ['draft', 'verified', 'published'] as const;
export type CatalogStatus = typeof catalogStatuses[number];

export interface CatalogRow {
  id: string;
  name: string;
  longitude: number;
  latitude: number;
  environment: typeof environments[number];
  status: CatalogStatus;
  admin_revision: number;
}

/** Pasted Google Maps coordinates use latitude first; stored coordinates use longitude first. */
export function parseCatalogCoordinates(value: string): Coordinates | undefined {
  const pair = value.trim().match(/^(-?\d+(?:\.\d+)?)[,;\s]+(-?\d+(?:\.\d+)?)$/)
    ?? value.trim().match(/^(-?\d+,\d+)\s*[;\s]\s*(-?\d+,\d+)$/);
  if (!pair) return;
  const [latitude, longitude] = pair.slice(1).map(part => Number(Number(part.replace(',', '.')).toFixed(5)));
  const coordinates: Coordinates = [longitude, latitude];
  if (Number.isFinite(longitude) && Number.isFinite(latitude) && inBulgaria(coordinates)) return coordinates;
}

export function catalogDraft(name: string, longitude: string, latitude: string, environment: string) {
  const pattern = /^-?\d+(?:\.\d{1,5})?$/;
  name = name.trim();
  longitude = longitude.trim().replace(',', '.');
  latitude = latitude.trim().replace(',', '.');
  const coordinates: Coordinates = [Number(longitude), Number(latitude)];
  if (!name || name.length > 80) return { error: 'name' } as const;
  if (!pattern.test(longitude) || !pattern.test(latitude) || !inBulgaria(coordinates)) return { error: 'coordinates' } as const;
  const validEnvironment = environments.find(value => value === environment);
  if (!validEnvironment) return { error: 'environment' } as const;
  return { row: { name, longitude: coordinates[0], latitude: coordinates[1], environment: validEnvironment } } as const;
}

/** Suggest the environment only near an existing classified gameplay location. */
export function suggestEnvironment(point: Coordinates): Environment {
  const nearby = new Set(locationSeeds
    .filter(seed => seed.environment !== 'unknown' && distanceMeters(seed.point, point) <= 150)
    .map(seed => seed.environment));
  return nearby.size === 1 ? [...nearby][0] : 'unknown';
}
