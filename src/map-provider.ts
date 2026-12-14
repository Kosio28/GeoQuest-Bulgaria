import type { Coordinates } from './boundary.ts';
import type { RoundResult } from './game.ts';

export interface GameMap {
  reset(): void;
  reveal(rounds: readonly RoundResult[]): void;
  destroy(): void;
}

export type ChoosePoint = (point: Coordinates) => boolean;
export const mapCenter: Coordinates = [25.3, 42.72];
export const initialMapZoom = 5.1;

export async function createGameMap(
  container: HTMLElement, choose: ChoosePoint, warn: (message: string) => void, signal: AbortSignal,
): Promise<GameMap> {
  const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim();
  if (key && key !== 'your_restricted_browser_key_here') {
    try {
      const { GoogleGuessMap } = await import('./google-guess-map.ts');
      return await GoogleGuessMap.create(container, choose, key, signal);
    } catch {
      signal.throwIfAborted();
      warn('Google Maps could not load. Using OpenStreetMap.');
    }
  }

  const { GuessMap } = await import('./guess-map.ts');
  signal.throwIfAborted();
  return new GuessMap(container, choose, () => warn('Some map data could not load. Check your connection.'));
}
