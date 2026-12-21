import { distanceMeters } from './game.ts';
import { inBulgaria, type Coordinates } from './boundary.ts';
import { separation, type Environment } from './location-catalog.ts';
import type { LocationSeed } from './locations.ts';

export const LOCATION_HISTORY_KEY = 'geoquest-google-location-history-v1';
const LEGACY_HISTORY_KEY = 'geoquest-location-history-v1';
export interface HistoryStorage { getItem(key: string): string | null; setItem(key: string, value: string): void }
interface Visit { id: string; point: Coordinates; region: string; environment: Environment }
interface History { queue: string[]; recent: Visit[]; cycle: string[] }
const nearby = (a: Visit, b: Visit, meters = 0) => a.id === b.id || distanceMeters(a.point, b.point) <
  Math.max(meters, separation(a), separation(b));
const visit = (location: LocationSeed): Visit => ({ ...location, point: [...location.point] as Coordinates });

export class GeographicPicker {
  private history: History = { queue: [], recent: [], cycle: [] };
  private game: Visit[] = [];
  private readonly storage?: HistoryStorage;
  private readonly random: () => number;
  constructor(storage?: HistoryStorage, random = Math.random) {
    this.storage = storage;
    this.random = random;
    try {
      const current = storage?.getItem(LOCATION_HISTORY_KEY);
      const value = JSON.parse(current ?? storage?.getItem(LEGACY_HISTORY_KEY) ?? 'null');
      if (value && Array.isArray(value.queue) && Array.isArray(value.cycle) && Array.isArray(value.recent)) {
        this.history = {
          queue: !current ? [] : value.queue.filter((id: unknown) => typeof id === 'string').slice(0, 10000),
          cycle: !current ? [] : value.cycle.filter((id: unknown) => typeof id === 'string').slice(0, 10000),
          recent: value.recent.filter((v: Visit) => v && typeof v.id === 'string' && Array.isArray(v.point) &&
            v.point.length === 2 && inBulgaria(v.point) && typeof v.region === 'string' &&
            ['urban', 'rural', 'unknown'].includes(v.environment)).slice(-300),
        };
      }
    } catch { /* Optional storage. */ }
  }
  beginGame() { this.game = []; }
  private save() { try { this.storage?.setItem(LOCATION_HISTORY_KEY, JSON.stringify(this.history)); } catch { /* Memory fallback. */ } }
  private shuffle(ids: string[]) {
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(this.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    return ids;
  }
  canPlay(location: LocationSeed) { const candidate = visit(location); return inBulgaria(candidate.point) && !this.game.some(other => nearby(candidate, other)); }
  recordPlayed(location: LocationSeed, seed = location) {
    if (!this.canPlay(location)) return false;
    const selected = visit(location); this.game.push(selected); this.history.recent.push(visit(seed));
    this.history.recent = this.history.recent.slice(-300); this.save(); return true;
  }
  next(pool: LocationSeed[], excluded: ReadonlySet<string> = new Set()): LocationSeed | undefined {
    const valid = pool.filter(location => inBulgaria(location.point));
    const ids = new Set(valid.map(location => location.id));
    this.history.queue = this.history.queue.filter(id => ids.has(id));
    this.history.cycle = this.history.cycle.filter(id => ids.has(id));
    const known = new Set([...this.history.queue, ...this.history.cycle]);
    this.history.queue.push(...this.shuffle([...ids].filter(id => !known.has(id))));
    const eligible = valid.filter(location => !excluded.has(location.id) && this.canPlay(location));
    if (!eligible.length) return;
    let queued = eligible.filter(location => this.history.queue.includes(location.id));
    if (!queued.length) { this.history.cycle = []; this.history.queue = this.shuffle([...ids]); queued = eligible; }
    const recent = this.history.recent.slice(-Math.min(100, Math.floor(ids.size * .4)));
    const fresh = queued.filter(location => !recent.some(other => nearby(visit(location), other)));
    if (fresh.length) queued = fresh;
    for (const meters of [50000, 20000, 10000, 5000, 0]) {
      const separated = queued.filter(location => ![...this.game, ...this.history.recent.slice(-5)].some(other => nearby(visit(location), other, meters)));
      if (separated.length) { queued = separated; break; }
    }
    const visits = [...this.history.recent.slice(-30), ...this.game];
    const score = (location: LocationSeed) => visits.filter(other => other.region === location.region).length +
      (location.environment === 'urban' && this.game.filter(other => other.environment === 'urban').length >= 2 ? 10 : 0);
    const lowest = Math.min(...queued.map(score));
    const preferred = queued.filter(location => score(location) === lowest);
    preferred.sort((a, b) => this.history.queue.indexOf(a.id) - this.history.queue.indexOf(b.id));
    const chosen = preferred[0];
    this.history.queue = this.history.queue.filter(id => id !== chosen.id);
    this.history.cycle.push(chosen.id); this.save(); return chosen;
  }
}
