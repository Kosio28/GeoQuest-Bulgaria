import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { catalogDraft } from '../src/admin-catalog.ts';

test('admin draft preserves panorama IDs as strings, including 64-bit IDs', () => {
  const submitted = catalogDraft(' 1234567890123456789 ', '23,32', '42,70', 'urban', 'pending');
  assert.equal(submitted.row?.panorama_id, '1234567890123456789');
  assert.deepEqual(submitted.row?.metadata.coordinates, [23.32, 42.7]);
  assert.equal(submitted.row?.metadata.region, 'Southwest');
  assert.equal(submitted.row?.verified_at, null);
});
test('admin cannot declare verified metadata using the editor', () => {
  assert.equal(catalogDraft('123', '23.32', '42.70', 'urban', 'verified').error, 'status');
});
test('admin form rejects non-numeric and too-long IDs', () => {
  assert.equal(catalogDraft('123%', '23.32', '42.70', 'urban', 'pending').error, 'id');
  assert.equal(catalogDraft('1'.repeat(25), '23.32', '42.70', 'urban', 'pending').error, 'id');
});
test('admin coordinates must be decimal and inside Bulgaria', () => {
  for (const [longitude, latitude] of [['', '42.70'], ['0x17', '42.70'], ['27.9','44.5'], ['23.32', '120'], ['42.70','23.32']]) {
    assert.equal(catalogDraft('123', longitude, latitude, 'urban', 'pending').error, 'coordinates');
  }
});
test('admin can record a catalog draft as unavailable', () => {
  const { row } = catalogDraft('123', '23.32', '42.70', 'unknown', 'unavailable');
  assert.equal(row?.verification_status, 'unavailable');
  assert.equal(row?.verified_at, null);
});
