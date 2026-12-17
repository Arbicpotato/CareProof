// Run: node --experimental-strip-types scripts/test-escrow.mjs
import assert from 'node:assert/strict';
import { trancheAmount } from '../src/lib/escrow.ts';

assert.equal(trancheAmount(1000, 0, 1), 300);
assert.equal(trancheAmount(1000, 300, 2), 400);
assert.equal(trancheAmount(1000, 700, 3), 300);
assert.equal(trancheAmount(999, 0, 1) + trancheAmount(999, 299, 2) + trancheAmount(999, 699, 3), 999);
assert.equal(trancheAmount(0, 0, 1), 0);
console.log('escrow checks passed');
