import test from 'node:test';
import assert from 'node:assert/strict';
import { Governor, type Level } from './quality.ts';

const feed = (g:Governor, ms:number, from:number, to:number) => { const out:(Level|null)[] = []; for (let t=from; t<to; t+=ms) out.push(g.sample(ms, t)); return out.filter(x=>x!==null); };
test('流畅时不降级', () => { const g = new Governor(); assert.deepEqual(feed(g, 16, 0, 10000), []); assert.equal(g.level, 0); });
test('持续卡顿每 2 秒降一级，最多到 4', () => { const g = new Governor(); assert.deepEqual(feed(g, 50, 0, 20000), [1,2,3,4]); });
test('只降不升', () => { const g = new Governor(); feed(g, 50, 0, 2100); assert.equal(g.level, 1); feed(g, 8, 2100, 20000); assert.equal(g.level, 1); });
test('短暂卡顿不降级', () => { const g = new Governor(); feed(g, 16, 0, 1500); feed(g, 120, 1500, 1700); feed(g, 16, 1700, 6000); assert.equal(g.level, 0); });
