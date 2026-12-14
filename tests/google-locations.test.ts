import test from 'node:test';
import assert from 'node:assert/strict';
import { GeographicPicker, LOCATION_HISTORY_KEY } from '../src/location-picker.ts';
import { locationSeeds, mergePublishedLocations, resolvedLocation } from '../src/locations.ts';
import { distanceMeters } from '../src/game.ts';

function storage() {
  const data = new Map<string, string>();
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } };
}
function seeded(seed = 42) { return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; }; }

test('the seed pool contains distinct Bulgarian coordinate hints without provider IDs', () => {
  assert.ok(locationSeeds.length >= 100);
  assert.equal(new Set(locationSeeds.map(seed => seed.id)).size, locationSeeds.length);
  assert.ok(locationSeeds.every(seed => seed.region && ['urban', 'rural', 'unknown'].includes(seed.environment)));
});

test('five rounds avoid nearby actual Street View positions across a game', () => {
  const picker = new GeographicPicker(storage(), seeded());
  picker.beginGame();
  const played: ReturnType<typeof resolvedLocation>[] = [];
  for (let round = 0; round < 5; round++) {
    const seed = picker.next(locationSeeds);
    assert.ok(seed);
    const actual = resolvedLocation(seed, seed.point);
    assert.ok(picker.canPlay(actual));
    assert.ok(picker.recordPlayed(actual));
    for (const previous of played) assert.ok(distanceMeters(previous.point, actual.point) >= 1_500);
    played.push(actual);
  }
  assert.equal(played.length, 5);
});

test('unsuccessful Google lookups stay excluded only for that attempt and are not played', () => {
  const memory = storage(), picker = new GeographicPicker(memory, seeded());
  const first = picker.next(locationSeeds);
  assert.ok(first);
  const stateBeforePlay = JSON.parse(memory.getItem(LOCATION_HISTORY_KEY)!);
  assert.equal(stateBeforePlay.recent.length, 0);
  const second = picker.next(locationSeeds, new Set([first.id]));
  assert.ok(second);
  assert.notEqual(second.id, first.id);
});

test('location rotation survives a refresh and respects temporary exclusions', () => {
  const memory = storage();
  const firstPicker = new GeographicPicker(memory, seeded());
  const first = firstPicker.next(locationSeeds)!;
  assert.ok(firstPicker.recordPlayed(first));
  const refreshed = new GeographicPicker(memory, seeded());
  const excluded = new Set([first.id]);
  const next = refreshed.next(locationSeeds, excluded)!;
  assert.ok(!excluded.has(next.id));
  assert.ok(next);
});

test('played history stores the original seed while the active game excludes the resolved Street View position', () => {
  const memory = storage(), picker = new GeographicPicker(memory, seeded());
  const seed = { id: 'seed', point: [23.32, 42.7] as [number, number], region: 'west', environment: 'urban' as const };
  const actual = resolvedLocation(seed, [23.321, 42.7]);
  const nearbyActual = { ...seed, point: [23.3385, 42.7] as [number, number], id: 'nearby' };
  assert.ok(picker.recordPlayed(actual, seed));
  assert.deepEqual(JSON.parse(memory.getItem(LOCATION_HISTORY_KEY)!).recent[0].point, seed.point);
  assert.ok(distanceMeters(seed.point, nearbyActual.point) > 1500);
  assert.equal(picker.canPlay(nearbyActual), false);
});

test('provider migration keeps recent geography and starts a fresh coordinate-based queue', () => {
  const memory = storage();
  const recent = locationSeeds[0];
  const distant = locationSeeds.find(seed => seed.region === recent.region && seed.environment === recent.environment &&
    distanceMeters(seed.point, recent.point) > 50000)!;
  assert.ok(distant);
  memory.setItem('geoquest-location-history-v1', JSON.stringify({
    queue: ['old-id'], cycle: ['played-id'], recent: [{ ...recent, id: 'played-id' }],
  }));
  const picker = new GeographicPicker(memory, seeded());
  assert.equal(picker.next([recent, distant])?.id, distant.id);
  const history = JSON.parse(memory.getItem(LOCATION_HISTORY_KEY)!);
  assert.deepEqual(history.queue, [recent.id]);
  assert.deepEqual(history.cycle, [distant.id]);
  assert.equal(history.recent.length, 1);
});

test('published editorial seeds supplement the bundled pool and invalid rows are ignored', () => {
  const bundled = locationSeeds[0];
  const [longitude, latitude] = bundled.point;
  const pool = mergePublishedLocations([
    null,
    { longitude: 4, latitude: 42, environment: 'urban' },
    { longitude: 23.31, latitude: 42.7, environment: 'invalid' },
    { longitude, latitude, environment: 'unknown' },
    { longitude: 23.31, latitude: 42.7, environment: 'urban' },
  ]);
  assert.equal(pool.length, locationSeeds.length + 1);
  assert.equal(pool.find(seed => seed.id === bundled.id)?.environment, 'unknown');
  assert.deepEqual(pool.find(seed => seed.id === '23.31000,42.70000'), {
    id: '23.31000,42.70000', point: [23.31, 42.7], region: 'Southwest', environment: 'urban',
  });
  assert.equal(mergePublishedLocations([]), locationSeeds);
});
