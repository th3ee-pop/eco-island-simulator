import test from 'node:test';
import assert from 'node:assert/strict';
import { flora } from './flora.ts';

test('草越多越茂盛', () => {
  let last = flora(0, 'sun');
  for (let g = .05; g <= 1.0001; g += .05) { const f = flora(Math.min(g,1), 'sun');
    assert.ok(f.tuft >= last.tuft && f.density >= last.density && f.dry <= last.dry && f.shrub <= last.shrub && f.soil <= last.soil); last = f; }
});
test('两端', () => {
  assert.deepEqual(flora(1,'sun'), {tuft:1, density:1, dry:0, shrub:0, flowers:4, soil:0});
  assert.equal(flora(0,'sun').shrub, 3); assert.equal(flora(0,'sun').soil, 1);
});
test('旱季更黄', () => { assert.ok(flora(.7,'drought').dry > flora(.7,'sun').dry); });
