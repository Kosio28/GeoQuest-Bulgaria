import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { catalogDraft, parseCatalogCoordinates, suggestEnvironment } from '../src/admin-catalog.ts';

test('pasted coordinate pairs accept Google Maps precision and Bulgarian decimal commas', () => {
  assert.deepEqual(parseCatalogCoordinates('42.6977123, 23.3219876'), [23.32199, 42.69771]);
  assert.deepEqual(parseCatalogCoordinates('42,70; 23,32'), [23.32, 42.7]);
  for (const invalid of ['', '42.7', '42.7, 23.32, 0', '23.32, 42.7', '0x2a, 23.32']) {
    assert.equal(parseCatalogCoordinates(invalid), undefined);
  }
});

test('admin draft includes only editorial data and accepts Bulgarian decimal commas', () => {
  const submitted = catalogDraft('  София  ', '23,32', '42,70', 'urban');
  assert.deepEqual(submitted.row, { name: 'София', longitude: 23.32, latitude: 42.7, environment: 'urban' });
});

test('admin draft validates names and environment', () => {
  assert.equal(catalogDraft(' ', '23.32', '42.70', 'urban').error, 'name');
  assert.equal(catalogDraft('a'.repeat(81), '23.32', '42.70', 'urban').error, 'name');
  assert.equal(catalogDraft('Sofia', '23.32', '42.70', 'invalid').error, 'environment');
});

test('admin coordinates must be decimal and inside Bulgaria at the stored precision', () => {
  for (const [longitude, latitude] of [['', '42.70'], ['0x17', '42.70'], ['27.9','44.5'], ['23.32', '120'], ['42.70','23.32'], ['23.321234', '42.70']]) {
    assert.equal(catalogDraft('Draft', longitude, latitude, 'urban').error, 'coordinates');
  }
});

test('environment suggestions use nearby classified locations only', () => {
  assert.equal(suggestEnvironment([22.58970, 42.87970]), 'rural');
  assert.equal(suggestEnvironment([23.32, 42.70]), 'unknown');
});
