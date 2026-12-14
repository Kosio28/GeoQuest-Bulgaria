import { inBulgaria, type Coordinates } from './boundary.ts';
import { regionOf, type CatalogEntry } from './location-catalog.ts';

export const catalogStatuses = ['verified', 'pending', 'unavailable'] as const;
export type CatalogStatus = typeof catalogStatuses[number];
export type DraftStatus = Exclude<CatalogStatus, 'verified'>;
export type Environment = CatalogEntry['environment'];
export const environments = ['urban', 'rural', 'unknown'] as const;
export interface CatalogRow {
  panorama_id: string;
  metadata: { coordinates: Coordinates; region: string; environment: Environment };
  verification_status: CatalogStatus;
  admin_revision: number;
}
export function catalogDraft(id: string, longitude: string, latitude: string, environment: string, status: string) {
  const pattern = /^-?\d+(?:\.\d+)?$/;
  id = id.trim(); longitude = longitude.trim().replace(',', '.'); latitude = latitude.trim().replace(',', '.');
  const coordinates: Coordinates = [Number(longitude), Number(latitude)];
  if (!/^\d{1,24}$/.test(id)) return { error: 'id' } as const;
  if (!pattern.test(longitude) || !pattern.test(latitude) || !inBulgaria(coordinates)) return { error: 'coordinates' } as const;
  if (!environments.includes(environment as Environment) || (status !== 'pending' && status !== 'unavailable')) return { error: 'status' } as const;
  return { row: { panorama_id: id, metadata: { id, coordinates, region: regionOf(coordinates),
    environment: environment as Environment, cameraType: 'spherical', verification: 'metadata' },
    verification_status: status, verified_at: null } } as const;
}
