// Run: node --experimental-strip-types scripts/test-dispatch.mjs
import assert from 'node:assert/strict';
import { distanceKm, nearest } from '../src/lib/dispatch.ts';

const here = { lat: 19.2, lng: 72.97 };
assert.equal(distanceKm(here, here), 0);
assert.ok(Math.abs(distanceKm({ lat: 0, lng: 0 }, { lat: 1, lng: 0 }) - 111.19) < 0.1);
assert.equal(nearest(here, [{ id: 'far', lat: 19.1, lng: 72.9 }, { id: 'bad' }, { id: 'near', lat: 19.21, lng: 72.97 }]).id, 'near');
assert.equal(nearest(here, []), undefined);
console.log('dispatch checks passed');
