import assert from 'node:assert/strict';
import test from 'node:test';
import catalog from '../src/data/location-catalog.json' with { type: 'json' };
import { classifyLocation, eligibleLocations } from '../src/location-classification.ts';
import { validEntry } from '../src/location-catalog.ts';

test('classified starts have enough separated, verified catalog records in both environments', () => {
  const entries = eligibleLocations(catalog.filter(validEntry).map(entry => classifyLocation(entry)));
  const urban = entries.filter(entry => entry.environment === 'urban');
  const mountain = entries.filter(entry => entry.environment === 'mountain');
  assert.equal(urban.length, 27);
  assert.equal(mountain.length, 42);
  assert.ok(new Set(urban.map(entry => entry.region)).size >= 4);
  assert.ok(new Set(mountain.map(entry => entry.region)).size >= 4);
});

test('manual classifications take priority and changed coordinates invalidate evidence', () => {
  const entries = catalog.filter(validEntry);
  const urban = entries.find(entry => classifyLocation(entry).environment === 'urban')!;
  const rural = entries.find(entry => entry.environment === 'rural' && classifyLocation(entry).environment === 'unknown')!;
  assert.equal(classifyLocation(urban, 'mountain').environment, 'mountain');
  assert.equal(classifyLocation(urban, 'unknown').environment, 'unknown');
  assert.equal(classifyLocation(rural).environment, 'unknown');
  assert.equal(classifyLocation({ ...urban, coordinates: [urban.coordinates[0] + .1, urban.coordinates[1]] }).environment, 'unknown');
});
