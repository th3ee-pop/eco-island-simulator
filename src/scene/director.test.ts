import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, createWorld, distance, simulate } from '../simulation.ts';
import type { Scenario, Snapshot } from '../simulation.ts';
import { animalSpot } from './layout.ts';
import { directRound, grassAt, juvenileScale, schedule, shouldAnimate, stillFrame, tagText, weatherWindow } from './director.ts';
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
test('上一轮的扑食没演完：狼本轮的移动后挪，捕猎仍与猎物同步', () => {
  const o = {speed:1 as Speed, reduced:false, sources:[] as number[]}; let checked = 0;
  for (const seed of [731, 10, 11, 12, 13, 14]) { const h = simulate(seed, 'drought');
    for (let r = 1; r < h.length - 1; r++) for (const k of h[r].log.hunts.filter(x => x.success)) {
      const busy = new Map<number,number>();
      schedule(directRound(h[r-1], h[r], o), 0, busy);
      const until = busy.get(k.wolf)!; assert.ok(until > 1500);
      const next = schedule(directRound(h[r], h[r+1], o), 1500, busy);
      assert.ok(next.filter(b => b.id === k.wolf).every(b => b.start >= until - 1e-6));
      for (const b of next.filter(b => b.act !== 'move')) assert.equal(b.start, 1500 + b.t0 * 1500);
      for (const x of h[r+1].log.hunts.filter(x => x.success)) {
        const strike = next.find(b => b.id === x.wolf && b.act === 'strike')!, fall = next.find(b => b.id === x.deer && b.act === 'collapse')!;
        assert.ok(fall.start >= strike.start);
      }
      checked++;
    } }
  assert.ok(checked > 0);
});
test('不忙的动物按原时间开始', () => {
  const h = simulate(731,'drought'), sc = directRound(h[2], h[3], {speed:2, reduced:false, sources:[]});
  for (const b of schedule(sc, 1000, new Map())) { assert.equal(b.start, 1000 + b.t0 * 750); assert.equal(b.end, 1000 + b.t1 * 750); }
});
test('草量过渡：先被吃再长回，两端对得上', () => {
  const g = {cell:0, before:.5, regrown:.6, after:.45};
  assert.equal(grassAt(g, 0, false), .5); assert.ok(Math.abs(grassAt(g, .7, false) - .35) < 1e-9);
  assert.equal(grassAt(g, 1, false), .45); assert.equal(grassAt(g, .5, true), .5); assert.equal(grassAt(g, 1, true), .45);
  assert.equal(grassAt({cell:0, before:.05, regrown:.3, after:.1}, .7, false), 0);
});
test('成功的扑击不会让狼离猎物更远（贴身时原地扑）', () => {
  let near = 0, checked = 0;
  for (const seed of [731, 10, 11, 12, 13, 14]) for (const scn of ['drought','crowding'] as Scenario[]) run(simulate(seed, scn)).forEach(sc => {
    for (const b of sc.beats.filter(b => b.act === 'lunge')) {
      if (!sc.beats.some(s => s.id === b.id && s.act === 'strike')) continue;
      const start = distance(b.from!, b.face!), end = distance(b.to!, b.face!);
      if (start < .6) { near++; assert.deepEqual([b.to!.x, b.to!.z], [b.from!.x, b.from!.z]); }
      assert.ok(end <= start + 1e-9); checked++;
    }
  });
  assert.ok(checked > 0); assert.ok(near > 0);
});

test('纸签文字：同类多于 1 个写成「×N」，1 个只写类别', () => {
  assert.equal(tagText({kind:'starve', count:3}), '饿死 ×3');
  assert.equal(tagText({kind:'kill', count:2}), '捕食 ×2');
  assert.equal(tagText({kind:'birth', count:1}), '出生');
  assert.equal(tagText({kind:'starve', count:1}), '饿死');
});

test('天气只在变化（或上一段过渡没走完）时于一轮的 .85–1 段过渡', () => {
  const played = {start:1000, durationMs:4000};
  assert.equal(weatherWindow(played, 'sun', 'sun', 0), null);          // 天气没变：不过渡
  assert.equal(weatherWindow(played, 'rain', 'rain', 1000), null);     // 上一段恰好在这一轮开演时走完
  assert.deepEqual(weatherWindow(played, 'sun', 'drought', 0), [4400, 5000]);
  assert.deepEqual(weatherWindow(played, 'drought', 'drought', 1200), [4400, 5000]); // 上一段没走完：从当前画面接着过渡
  assert.equal(weatherWindow(null, 'sun', 'rain', 0), null);           // 切镜：直接到位
});

test('生了幼崽的父母不去喝水（幼崽出现在父母身边）', () => {
  const sources = [10, 20, 31]; let checked = 0;
  for (const seed of [731, 10, 11, 12, 13, 14]) for (const scn of ['drought','crowding'] as Scenario[]) {
    const h = simulate(seed, scn, [{tool:'water',cell:20}]);
    run(h, {speed:1, reduced:false, sources}).forEach((sc, i) => { const s = h[i+1];
      for (const b of s.log.births) {
        const parent = s.animals.find(a => a.id === b.parent);
        if (parent?.species === 'deer' && sources.some(src => distance(s.cells[parent.cell], s.cells[src]) <= 1.05)) checked++;
        assert.ok(!sc.beats.some(x => x.id === b.parent && x.act === 'drink'));
      }
    });
  }
  assert.ok(checked > 0);
});
test('饿死的动物慢慢走（walk、减速），走完再倒下', () => {
  let checked = 0;
  for (const seed of [731, 10, 11, 12, 13, 14]) for (const scn of ['drought','crowding'] as Scenario[]) { const h = simulate(seed, scn);
    for (const o of [{speed:1 as Speed, reduced:false}, {speed:2 as Speed, reduced:false}, {speed:4 as Speed, reduced:false}, {speed:1 as Speed, reduced:true}])
      run(h, {...o, sources:[]}).forEach((sc, i) => { for (const id of h[i+1].log.starved) {
        const move = sc.beats.find(b => b.id === id && b.act === 'move'), fall = sc.beats.find(b => b.id === id && b.act === 'collapse')!;
        if (!move) continue;
        assert.ok(move.t1 <= fall.t0, `${seed} ${scn} ${JSON.stringify(o)} #${id}`); assert.equal(move.gait, 'walk');
        if (!o.reduced) { assert.equal(move.ease, 'out'); assert.ok(move.t1 <= fall.t0 - .05 + 1e-9); }
        if (o.speed !== 4 && !o.reduced) assert.ok(fall.t0 >= .62); // 倒下仍按原规则：不早于 .62，演完自己最后一个动作之后
        checked++;
      } });
  }
  assert.ok(checked > 0);
});
