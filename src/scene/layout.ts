// 纯计算的新岛布局：不依赖 three，也不访问 DOM。坐标为世界坐标 x/z，海平面 y = 0。
import { distance, random } from '../simulation.ts';
import type { Cell, Tool } from '../simulation.ts';

export interface Point { x: number; z: number }
export const CELL_SPACING = 4.2;
const TAU = Math.PI * 2;

function warp(x: number, z: number): Point {
  return {
    x: x + 1.3 * Math.sin(z * .16 + .6) + .8 * Math.sin(x * .11 + z * .07 + 2.0),
    z: z + 1.3 * Math.sin(x * .14 + 1.9) + .8 * Math.cos(z * .12 - x * .05),
  };
}

export function cellCenter(c: Pick<Cell, 'x' | 'z'>): Point {
  return warp(c.x * CELL_SPACING, c.z * CELL_SPACING);
}

export function landOutline(k = 1): Point[] {
  const n = 240, pts: Point[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / n * TAU;
    const r = 20.5 * k * (1 + .06 * Math.sin(2 * t + .7) + .05 * Math.sin(3 * t + 1.1) + .035 * Math.sin(5 * t + 2.5) + .02 * Math.sin(8 * t));
    pts.push(warp(r * Math.cos(t), r * Math.sin(t)));
  }
  return pts;
}

export function inside(p: Point, poly: Point[]): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.z > p.z) !== (b.z > p.z) && p.x < (b.x - a.x) * (p.z - a.z) / (b.z - a.z) + a.x) c = !c;
  }
  return c;
}

// 带起伏的圆（山丘、高地、小岛的轮廓），与示意图一致
function blob(cx: number, cz: number, r: number, ph: number, n = 40): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / n * TAU;
    const rr = r * (1 + .12 * Math.sin(3 * t + ph) + .08 * Math.sin(5 * t + ph * 2));
    pts.push({ x: cx + rr * Math.cos(t), z: cz + rr * Math.sin(t) });
  }
  return pts;
}

export type LayerName = 'sand' | 'meadow' | 'hill1' | 'hill2' | 'hill3' | 'highland';
export interface Layer { name: LayerName; outline: Point[]; top: number }

let layerCache: Layer[] | undefined;
export function terrainLayers(): Layer[] {
  layerCache ??= [
    { name: 'sand', outline: landOutline(1.03), top: .35 },
    { name: 'meadow', outline: landOutline(.92), top: .7 },
    { name: 'hill1', outline: blob(-8, -7, 7.2, 1), top: 1.2 },
    { name: 'highland', outline: blob(9, 6.5, 4.2, 4), top: 1.15 },
    { name: 'hill2', outline: blob(-8, -7, 4.6, 2), top: 1.7 },
    { name: 'hill3', outline: blob(-8, -7, 2.3, 3), top: 2.2 },
  ];
  return layerCache;
}

export const ISLETS: { center: Point; r: number }[] = [
  { center: { x: 26, z: -17 }, r: 3.2 },
  { center: { x: -27, z: 12 }, r: 2.6 },
  { center: { x: 8, z: 27 }, r: 2.2 },
];
const ISLET_PHASE = [1, 2, 3];
// 小岛两层纸板（terrain.ts 按这里的数值搭）：整个轮廓是沙滩，顶面 .35；中间缩到 .62 的一圈是草地，顶面 .6
export const ISLET_SAND_TOP = .35, ISLET_TOP = .6, ISLET_MEADOW = .62;
export function isletOutline(i: number, scale = 1): Point[] {
  const s = ISLETS[i];
  return blob(s.center.x, s.center.z, s.r * scale, ISLET_PHASE[i]);
}
let isletCache: Point[][] | undefined;
const isletOutlines = () => (isletCache ??= ISLETS.map((_, i) => isletOutline(i)));
let meadowCache: Point[][] | undefined;
const isletMeadows = () => (meadowCache ??= ISLETS.map((_, i) => isletOutline(i, ISLET_MEADOW)));

export const REEFS: Point[] = [
  { x: 29, z: 3 }, { x: 30.5, z: 5 }, { x: -20, z: -24 }, { x: -22, z: -25.5 }, { x: -4, z: -28 },
];

const tent = warp(-12.5, 13.5);
const pierDir = { x: -Math.sin(28 * Math.PI / 180), z: Math.cos(28 * Math.PI / 180) }; // 向西南
// 示意图里的栈桥起点 (tent+(-2.5,3.4)) 实际已在海里；沿栈桥方向后退 2.2，让起点落在沙滩上
const pierFrom: Point = { x: tent.x - 2.5 - 2.2 * pierDir.x, z: tent.z + 3.4 - 2.2 * pierDir.z };
const pierTo: Point = { x: pierFrom.x + pierDir.x * 5.5, z: pierFrom.z + pierDir.z * 5.5 };
export const CAMP: { tent: Point; fire: Point; pierFrom: Point; pierTo: Point; canoe: Point } = {
  tent,
  fire: { x: tent.x + 2.3, z: tent.z + .6 },
  pierFrom,
  pierTo,
  canoe: { x: pierTo.x + 1.4 * pierDir.z, z: pierTo.z - 1.4 * pierDir.x },
};

export function groundHeight(p: Point): number {
  let h = 0;
  for (const l of terrainLayers()) if (l.top > h && inside(p, l.outline)) h = l.top;
  if (h < ISLET_TOP && isletMeadows().some(o => inside(p, o))) h = ISLET_TOP;
  else if (h < ISLET_SAND_TOP && isletOutlines().some(o => inside(p, o))) h = ISLET_SAND_TOP;
  return h;
}

function segDist(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2));
  return Math.hypot(p.x - (a.x + t * dx), p.z - (a.z + t * dz));
}

export function shoreDistanceField(size: number, extent: number): Float32Array {
  const polys = [landOutline(), ...isletOutlines()];
  const out = new Float32Array(size * size), step = extent * 2 / size;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const p = { x: -extent + (i + .5) * step, z: -extent + (j + .5) * step };
    let d = Infinity;
    for (const poly of polys) {
      if (inside(p, poly)) { d = 0; break; }
      for (let k = 0; k < poly.length; k++) d = Math.min(d, segDist(p, poly[k], poly[(k + 1) % poly.length]));
    }
    out[j * size + i] = d;
  }
  return out;
}

export type PropKind = 'pine' | 'oak' | 'birch' | 'palm' | 'rock' | 'rockSmall' | 'mushroom' | 'log' | 'stump';
export interface Placement { kind: PropKind; p: Point; scale: number; rot: number }

// [kind, 数量]，顺序即 kind 序号；树 70、石头 20、杂物 12
const PLAN: [PropKind, number][] = [
  ['pine', 24], ['oak', 20], ['birch', 14], ['palm', 12],
  ['rock', 12], ['rockSmall', 8],
  ['mushroom', 5], ['log', 4], ['stump', 3],
];

export function scatter(): Placement[] {
  const coast = landOutline(), land = landOutline(.97), centers = cellsCenters();
  const out: Placement[] = [];
  PLAN.forEach(([kind, count], ki) => {
    const needShore = kind === 'palm' || kind === 'birch';
    for (let i = 0; i < count; i++) {
      for (let attempt = 0; attempt < 600; attempt++) {
        const id = i * 1000 + attempt;
        const p = { x: -26 + 52 * random(5, ki, id, 0), z: -26 + 52 * random(5, ki, id, 1) };
        if (!inside(p, land)) continue;
        if (centers.some(c => Math.hypot(c.x - p.x, c.z - p.z) < 1.9)) continue;
        if (Math.hypot(p.x - CAMP.tent.x, p.z - CAMP.tent.z) < 3.4) continue;
        if (Math.hypot(p.x - CAMP.fire.x, p.z - CAMP.fire.z) < 1.5) continue;
        if (needShore && !coast.some(q => Math.hypot(p.x - q.x, p.z - q.z) <= 3)) continue;
        out.push({ kind, p, scale: .8 + .5 * random(5, ki, id, 2), rot: random(5, ki, id, 3) * TAU });
        break;
      }
    }
  });
  return out;
}

let centerCache: Point[] | undefined;
/** 45 个地块的画面中心，下标即地块 id（与 createWorld 的顺序一致）。 */
export function cellsCenters(): Point[] {
  if (!centerCache) {
    centerCache = [];
    for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) if (Math.hypot(x, z) < 3.7) centerCache.push(cellCenter({ x, z }));
  }
  return centerCache;
}

export function animalSpot(seed: number, id: number, cell: Pick<Cell, 'id' | 'x' | 'z'>): Point {
  const o = cellCenter(cell);
  const a = random(seed, cell.id, id, 3) * TAU, r = random(seed, cell.id, id, 4) * 1.3;
  return { x: o.x + r * Math.cos(a), z: o.z + r * Math.sin(a) };
}

/** 动物在地块上的落脚点；地块有水源点时挪到池塘外圈（池塘纸边半径 1.9），不站进水里。 */
export function standSpot(seed: number, id: number, cell: Pick<Cell, 'id' | 'x' | 'z'>, sources: number[]): Point {
  if (!sources.includes(cell.id)) return animalSpot(seed, id, cell);
  const o = cellCenter(cell);
  const a = random(seed, cell.id, id, 3) * TAU, r = 2.0 + .3 * random(seed, cell.id, id, 5);
  return { x: o.x + r * Math.cos(a), z: o.z + r * Math.sin(a) };
}

export function pondEdge(cell: Pick<Cell, 'x' | 'z'>, k: number): Point {
  const o = cellCenter(cell), a = k * TAU / 3 + .4;
  return { x: o.x + 1.9 * Math.cos(a), z: o.z + 1.9 * Math.sin(a) };
}

export function toolFootprint(cells: Cell[], center: number, tool: Tool): number[] {
  if (tool === 'deer' || tool === 'wolf') return [center];
  return cells.filter(c => distance(c, cells[center]) <= 1.5).map(c => c.id);
}
