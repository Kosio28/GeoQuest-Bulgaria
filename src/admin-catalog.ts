import { inBulgaria, type Coordinates } from './boundary.ts';
import { environments } from './location-catalog.ts';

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
