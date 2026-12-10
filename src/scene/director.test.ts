import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, createWorld, distance, simulate } from '../simulation.ts';
import type { Scenario, Snapshot } from '../simulation.ts';
import { animalSpot } from './layout.ts';
import { directRound, juvenileScale, shouldAnimate, stillFrame } from './director.ts';
import type { Act, Speed, TagKind } from './director.ts';

const run = (h: Snapshot[], o = {speed:1 as Speed, reduced:false, sources:[] as number[]}) => h.slice(1).map((s,i) => directRound(h[i], s, o));

test('每件事都有动作', () => {
  const h = simulate(731,'drought');
  run(h).forEach((sc, i) => {
    const log = h[i+1].log, has = (id:number, acts:Act[]) => sc.beats.some(b => b.id===id && acts.includes(b.act));
    for (const g of log.grazed) assert.ok(has(g.deer, ['graze','browse']));
    for (const x of log.hunts.filter(x=>x.success)) { assert.ok(has(x.wolf, ['strike'])); assert.ok(sc.deaths.some(d=>d.id===x.deer && d.cause==='hunt')); }
    for (const id of log.starved) assert.ok(sc.deaths.some(d=>d.id===id && d.cause==='starve'));
    for (const b of log.births) assert.ok(has(b.child, ['appear']));
    const sum = (k:TagKind) => sc.tags.filter(t=>t.kind===k).reduce((n,t)=>n+t.count,0);
    assert.equal(sum('kill'), log.hunts.filter(x=>x.success).length);
    assert.equal(sum('starve'), log.starved.length);
    assert.equal(sum('birth'), log.births.length);
    for (const b of sc.beats) assert.ok(0 <= b.t0 && b.t0 <= b.t1 && b.t1 <= 1.5);
  });
});
test('死去的鹿本轮也演吃草', () => {
  const h = simulate(731,'drought'); let checked = 0;
  run(h).forEach((sc, i) => { for (const d of sc.deaths.filter(d=>d.species==='deer')) {
    const g = sc.beats.find(b => b.id===d.id && (b.act==='graze'||b.act==='browse'))!;
    const c = sc.beats.find(b => b.id===d.id && b.act==='collapse')!;
    assert.ok(g && c && g.t1 <= c.t0); checked++; } });
  assert.ok(checked > 0);
});
test('跨地块扑向真正的目标', () => {
  let checked = 0;
  for (const seed of [731, 10, 11, 12, 13, 14]) for (const scn of ['drought','crowding'] as Scenario[]) { const h = simulate(seed, scn);
  run(h).forEach((sc, i) => { const s = h[i+1]; for (const x of s.log.hunts.filter(x=>x.wolfCell!==x.deerCell)) {
    const lunge = sc.beats.find(b => b.id===x.wolf && b.act==='lunge')!, prey = animalSpot(s.seed, x.deer, s.cells[x.deerCell]);
    const reach = x.success ? .9 : distance(prey, lunge.from!) ;
    assert.ok(distance(lunge.to!, prey) <= reach + 1e-9); checked++; } }); }
  assert.ok(checked > 0);
});
test('只有同一条历史前进一格才演', () => {
  const base = simulate(731,'drought'), trial = simulate(731,'drought',[{tool:'water',cell:20}]);
  assert.equal(shouldAnimate(base[5], base[5], base[6]), true);
  assert.equal(shouldAnimate(trial[5], base[5], base[6]), false);
  assert.equal(shouldAnimate(base[5], base[6], base[7]), false);
  assert.equal(shouldAnimate(base[7], base[6], base[7]), false);
  assert.equal(shouldAnimate(null, null, base[0]), false);
});
test('大批饿死时纸签合并且总数不变', () => {
  const h = simulate(731,'crowding'), sc = directRound(h[8], h[9], {speed:1, reduced:false, sources:[]});
  assert.equal(h[9].log.starved.length, 9);
  const starve = sc.tags.filter(t=>t.kind==='starve');
  assert.equal(starve.reduce((n,t)=>n+t.count,0), 9);
  assert.equal(new Set(starve.map(t=>t.cell)).size, starve.length);
});
test('没有动物时只演植被', () => {
  const s = createWorld(); s.animals = []; const sc = directRound(s, advance(s), {speed:1, reduced:false, sources:[]});
  assert.deepEqual([sc.beats, sc.tags, sc.deaths], [[], [], []]);
  assert.equal(sc.grass.length, 45);
});
test('草量过渡与模型一致', () => {
  const h = simulate(731,'drought'), sc = directRound(h[3], h[4], {speed:1, reduced:false, sources:[]});
  for (const g of sc.grass) {
    assert.equal(g.before, h[3].cells[g.cell].grass); assert.equal(g.after, h[4].cells[g.cell].grass);
    const ate = h[4].log.grazed.filter(x=>x.cell===g.cell).reduce((n,x)=>n+x.amount,0);
    assert.ok(Math.abs(g.regrown - g.after - ate) < 1e-9);
  }
});
test('4 倍速与减少动效只演移动和结果', () => {
  const h = simulate(731,'drought'), quiet:Act[] = ['graze','browse','drink','lunge','strike','feed','return','startle'];
  for (const o of [{speed:4 as Speed, reduced:false}, {speed:1 as Speed, reduced:true}]) run(h, {...o, sources:[]}).forEach((sc, i) => {
    assert.ok(sc.beats.every(b => !quiet.includes(b.act)));
    assert.equal(sc.deaths.length, h[i+1].log.starved.length + h[i+1].log.hunts.filter(x=>x.success).length);
    if (o.reduced) assert.ok(sc.beats.filter(b=>b.act==='move').every(b => b.t0===b.t1));
  });
});
test('喝水：每个池塘每轮最多 3 只，只在 1 倍速', () => {
  const h = simulate(731,'drought',[{tool:'water',cell:20}]);
  run(h, {speed:1, reduced:false, sources:[20]}).forEach((sc, i) => {
    const drinkers = sc.beats.filter(b=>b.act==='drink');
    assert.ok(drinkers.length <= 3);
    for (const b of drinkers) { assert.ok(h[i+1].animals.some(a=>a.id===b.id)); assert.ok(!h[i+1].log.hunts.some(x=>x.deer===b.id)); assert.ok(!h[i+1].log.births.some(x=>x.child===b.id)); assert.equal(sc.activity[b.id], 'drink'); }
  });
  assert.ok(run(h, {speed:1, reduced:false, sources:[20]}).some(sc => sc.beats.some(b=>b.act==='drink')));
  assert.ok(run(h, {speed:2, reduced:false, sources:[20]}).every(sc => sc.beats.every(b=>b.act!=='drink')));
});
test('结果确定；静止画面带纸签和尸体', () => {
  const h = simulate(731,'drought'), o = {speed:1 as Speed, reduced:false, sources:[]};
  assert.deepEqual(directRound(h[10], h[11], o), directRound(h[10], h[11], o));
  const still = stillFrame(h[10], h[11], o), full = directRound(h[10], h[11], o);
  assert.deepEqual([still.beats, still.tags, still.deaths], [[], full.tags, full.deaths]);
  assert.deepEqual(stillFrame(null, h[0], o).tags, []);
  for (const a of h[11].animals) assert.ok(full.activity[a.id]);
});
test('只有岛上出生的才是幼崽', () => {
  assert.equal(juvenileScale(undefined, 9), 1);
  assert.equal(juvenileScale(4, 4), .5);
  assert.equal(juvenileScale(4, 9), 1);
});
