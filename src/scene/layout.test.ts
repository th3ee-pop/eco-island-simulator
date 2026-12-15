import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPlan, createWorld } from '../simulation.ts';
import { ISLETS, ISLET_MEADOW, ISLET_SAND_TOP, ISLET_TOP, isletOutline } from './layout.ts';
import { CAMP, animalSpot, cellCenter, standSpot, groundHeight, inside, landOutline, scatter, shoreDistanceField, toolFootprint } from './layout.ts';

const cells = createWorld().cells;
const centers = cells.map(cellCenter);
test('45 个地块都在陆地上，离海岸至少 2.4', () => {
  const coast = landOutline();
  for (const p of centers) {
    assert.ok(inside(p, coast));
    assert.ok(Math.min(...coast.map(q => Math.hypot(p.x-q.x, p.z-q.z))) >= 2.4);
  }
});
test('地块之间间距至少 3.2，岛直径约 41', () => {
  for (let i=0;i<45;i++) for (let j=i+1;j<45;j++)
    assert.ok(Math.hypot(centers[i].x-centers[j].x, centers[i].z-centers[j].z) >= 3.2);
  const xs = landOutline().map(p=>p.x);
  assert.ok(Math.max(...xs)-Math.min(...xs) > 36 && Math.max(...xs)-Math.min(...xs) < 48);
});
test('布景不压地块、不压营地，结果确定', () => {
  const props = scatter();
  assert.deepEqual(props, scatter());
  for (const pr of props) {
    assert.ok(centers.every(c => Math.hypot(c.x-pr.p.x, c.z-pr.p.z) >= 1.9));
    assert.ok(Math.hypot(CAMP.tent.x-pr.p.x, CAMP.tent.z-pr.p.z) >= 3);
    assert.ok(groundHeight(pr.p) > 0);
  }
});
test('布景数量在范围内，棕榈和白桦靠近海岸', () => {
  const props = scatter(), coast = landOutline();
  const n = (...k: string[]) => props.filter(p => k.includes(p.kind)).length;
  const trees = n('pine','oak','birch','palm'), rocks = n('rock','rockSmall'), misc = n('mushroom','log','stump');
  assert.ok(trees >= 60 && trees <= 80, `trees ${trees}`);
  assert.ok(rocks >= 15 && rocks <= 25, `rocks ${rocks}`);
  assert.ok(misc >= 10 && misc <= 15, `misc ${misc}`);
  for (const p of props.filter(p => p.kind === 'palm' || p.kind === 'birch'))
    assert.ok(Math.min(...coast.map(q => Math.hypot(p.p.x-q.x, p.p.z-q.z))) <= 3);
});
test('地面高度：海上为 0，山顶最高', () => {
  assert.equal(groundHeight({x:60,z:0}), 0);
  assert.equal(groundHeight({x:-8,z:-7}), 2.2);
});
test('海岸距离场：陆地为 0，远海为正', () => {
  const f = shoreDistanceField(64, 60), at = (x:number,z:number) => f[Math.floor((z+60)/120*64)*64 + Math.floor((x+60)/120*64)];
  assert.equal(at(centers[22].x, centers[22].z), 0);
  assert.ok(at(55, 0) > 20);
});
test('动物落脚点在地块内且确定', () => {
  for (const c of cells) for (let id=0; id<20; id++) {
    const p = animalSpot(731, id, c), o = cellCenter(c);
    assert.ok(Math.hypot(p.x-o.x, p.z-o.z) <= 1.3);
    assert.deepEqual(p, animalSpot(731, id, c));
  }
});
test('工具影响范围与模型一致', () => {
  const s = applyPlan(createWorld(), [{tool:'water', cell:20}]);
  assert.deepEqual(toolFootprint(cells, 20, 'water'), s.cells.filter(c=>c.water).map(c=>c.id));
  assert.deepEqual(toolFootprint(cells, 20, 'deer'), [20]);
});
test('水源点地块上的落脚点在池塘外圈，其他地块与 animalSpot 相同', () => {
  for (const seed of [731, 10]) for (const src of [0, 22, 44]) for (let id = 0; id < 60; id++) {
    const c = cells[src], o = cellCenter(c), p = standSpot(seed, id, c, [src, 5]), d = Math.hypot(p.x - o.x, p.z - o.z);
    assert.ok(d >= 1.95 && d <= 2.35, `${seed}/${src}/${id}: ${d}`);
    const other = cells[(src + 7) % 45];
    if (other.id !== 5) assert.deepEqual(standSpot(seed, id, other, [src, 5]), animalSpot(seed, id, other));
  }
});
test('小岛地面高度与纸板一致：中间草地顶面、外圈沙滩顶面', () => {
  assert.equal(ISLET_TOP, .6); assert.equal(ISLET_SAND_TOP, .35);
  ISLETS.forEach((s, i) => {
    assert.equal(groundHeight(s.center), ISLET_TOP);
    const ring = { x: s.center.x + s.r * (ISLET_MEADOW + 1) / 2, z: s.center.z };
    assert.ok(inside(ring, isletOutline(i)) && !inside(ring, isletOutline(i, ISLET_MEADOW)));
    assert.equal(groundHeight(ring), ISLET_SAND_TOP);
  });
});
