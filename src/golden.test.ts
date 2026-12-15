import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {simulate} from './simulation.ts';
import {CASES, fingerprint} from '../scripts/golden.ts';
test('模型结果与基准逐轮一致', () => {
  const golden = JSON.parse(readFileSync(new URL('./golden.json', import.meta.url), 'utf8'));
  for (const [name, [seed, sc, acts]] of Object.entries(CASES))
    assert.deepEqual(simulate(seed, sc, [...acts]).map(fingerprint), golden[name], name);
});
