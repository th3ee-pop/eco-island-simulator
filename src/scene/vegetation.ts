// 随草量枯荣的植被：每块地 14 簇草、4 朵野花、2 丛灌木、1 棵小树苗、1 片裸土；每种卡片一个 InstancedMesh。
import * as T from 'three';
import { random } from '../simulation.ts';
import type { Cell, Snapshot } from '../simulation.ts';
import { cardMaterial, crossGeometry } from './art.ts';
import type { CardName } from './art.ts';
import { flora } from './flora.ts';
import { cellCenter, groundHeight } from './layout.ts';

const TUFTS = 14, FLOWERS = 4, SHRUBS = 2, RADIUS = 1.7, TAU = Math.PI * 2;
const TUFT_KINDS = ['tuftA', 'tuftB', 'tuftC'] as const;
const SHRUB_STAGES = ['bush', 'bushSparse', 'twigs'] as const; // shrub 0/1/2；3 = 不显示
const GREEN = new T.Color('#6fa758'), STRAW = new T.Color('#c9b36a');
const ZERO = new T.Matrix4().makeScale(0, 0, 0);

interface Spot { x: number; y: number; z: number; rot: number; size: number }
interface Slot { mesh: T.InstancedMesh; index: number; spot: Spot }

/** 裸土：一片平放的不规则褐色纸片；每片的透明度由实例属性 aOpacity 控制。 */
function soilTexture(): T.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const g = cv.getContext('2d')!;
  let s = 3; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#ffffff'; g.beginPath();
  for (let i = 0; i <= 24; i++) { const a = i / 24 * TAU, d = 50 + r() * 12; g[i ? 'lineTo' : 'moveTo'](64 + Math.cos(a) * d, 64 + Math.sin(a) * d); }
  g.fill();
  g.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(90,60,30,${.08 + r() * .14})`; g.beginPath(); g.arc(r() * 128, r() * 128, 1 + r() * 3, 0, TAU); g.fill(); }
  const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace;
  return t;
}
function soilMesh(count: number): { mesh: T.InstancedMesh; opacity: T.InstancedBufferAttribute } {
  const geo = new T.CircleGeometry(.85, 20).rotateX(-Math.PI / 2);
  const opacity = new T.InstancedBufferAttribute(new Float32Array(count), 1);
  opacity.setUsage(T.DynamicDrawUsage); geo.setAttribute('aOpacity', opacity);
  const mat = new T.MeshLambertMaterial({ color: '#b48a5c', map: soilTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  mat.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aOpacity;\nvarying float vOpacity;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOpacity = aOpacity;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vOpacity;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vOpacity;');
  };
  const mesh = new T.InstancedMesh(geo, mat, count); mesh.receiveShadow = true; mesh.frustumCulled = false;
  return { mesh, opacity };
}

export function buildVegetation(cards: Record<CardName, T.Texture>, cells: Cell[]): {
  group: T.Group; setGrass(values: number[], weather: Snapshot['weather']): void; setDensityScale(f: number): void;
} {
  const group = new T.Group(), geo = crossGeometry(), n = cells.length;
  const make = (name: CardName, count: number, shadow: boolean) => {
    const { material, depth } = cardMaterial(cards[name]);
    const mesh = new T.InstancedMesh(geo, material, count);
    mesh.customDepthMaterial = depth; mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    for (let i = 0; i < count; i++) mesh.setMatrixAt(i, ZERO);
    group.add(mesh); return mesh;
  };
  const perKind = (k: number) => Math.ceil((TUFTS - k) / 3); // tuftA 5、tuftB 5、tuftC 4
  const tuftMeshes = TUFT_KINDS.map((name, k) => make(name, perKind(k) * n, false));
  for (const m of tuftMeshes) { for (let i = 0; i < m.count; i++) m.setColorAt(i, GREEN); m.instanceColor!.setUsage(T.DynamicDrawUsage); }
  const flowerMesh = make('flower', FLOWERS * n, false);
  const shrubMeshes = SHRUB_STAGES.map(name => make(name, SHRUBS * n, true));
  const saplingMesh = make('sapling', n, true);
  const soil = soilMesh(n); group.add(soil.mesh);

  const m4 = new T.Matrix4(), q = new T.Quaternion(), pos = new T.Vector3(), scl = new T.Vector3(), up = new T.Vector3(0, 1, 0), col = new T.Color();
  const place = (mesh: T.InstancedMesh, index: number, s: Spot, height = 1) => {
    pos.set(s.x, s.y, s.z); q.setFromAxisAngle(up, s.rot); scl.set(s.size, s.size * height, s.size);
    mesh.setMatrixAt(index, m4.compose(pos, q, scl));
  };

  // 每块地的固定摆放：位置用 random(9, 地块, 序号) 在半径 1.7 内散开，高度取各自位置的地面
  const tufts: Slot[][] = [], flowers: Slot[][] = [], shrubs: Spot[][] = [];
  cells.forEach((cell, ci) => {
    const o = cellCenter(cell);
    const spot = (i: number, lo: number, hi: number, rmax = RADIUS): Spot => {
      const a = random(9, cell.id, i, 0) * TAU, r = rmax * Math.sqrt(random(9, cell.id, i, 1));
      const x = o.x + r * Math.cos(a), z = o.z + r * Math.sin(a);
      return { x, z, y: groundHeight({ x, z }), rot: random(9, cell.id, i, 2) * TAU, size: lo + (hi - lo) * random(9, cell.id, i, 3) };
    };
    const counts = [0, 0, 0];
    tufts.push(Array.from({ length: TUFTS }, (_, i) => {
      const k = i % 3, index = ci * perKind(k) + counts[k]++;
      return { mesh: tuftMeshes[k], index, spot: spot(i, .55, .85) };
    }));
    flowers.push(Array.from({ length: FLOWERS }, (_, k) => ({ mesh: flowerMesh, index: ci * FLOWERS + k, spot: spot(TUFTS + k, .4, .55) })));
    shrubs.push(Array.from({ length: SHRUBS }, (_, k) => spot(TUFTS + FLOWERS + k, 1.0, 1.35)));
    place(saplingMesh, ci, spot(TUFTS + FLOWERS + SHRUBS, 1.1, 1.45)); // 小树苗没有对应的 flora 规则，固定显示
    const s = spot(TUFTS + FLOWERS + SHRUBS + 1, .9, 1.2, .5);
    pos.set(s.x, s.y + .012, s.z); q.setFromAxisAngle(up, s.rot); scl.set(s.size, 1, s.size);
    soil.mesh.setMatrixAt(ci, m4.compose(pos, q, scl));
  });

  let scale = 1, last: number[] | null = null, lastWeather: Snapshot['weather'] | null = null;
  const shown = new Float64Array(n).fill(NaN);
  function apply(values: number[], weather: Snapshot['weather'], force: boolean) {
    const all = force || weather !== lastWeather;
    last = values.slice(); lastWeather = weather;
    for (let ci = 0; ci < n; ci++) {
      const g = values[ci] ?? 0;
      if (!all && Math.abs(g - shown[ci]) < .005) continue;
      shown[ci] = g;
      const f = flora(g, weather), visible = Math.round(TUFTS * f.density * scale);
      col.copy(GREEN).lerp(STRAW, f.dry);
      tufts[ci].forEach((t, i) => {
        if (i < visible) { place(t.mesh, t.index, t.spot, .35 + .65 * f.tuft); t.mesh.setColorAt(t.index, col); }
        else t.mesh.setMatrixAt(t.index, ZERO);
      });
      flowers[ci].forEach((t, k) => { if (k < f.flowers) place(t.mesh, t.index, t.spot); else t.mesh.setMatrixAt(t.index, ZERO); });
      shrubs[ci].forEach((s, k) => SHRUB_STAGES.forEach((_, stage) => {
        const mesh = shrubMeshes[stage], index = ci * SHRUBS + k;
        if (stage === f.shrub) place(mesh, index, s); else mesh.setMatrixAt(index, ZERO);
      }));
      soil.opacity.setX(ci, f.soil);
    }
    for (const m of [...tuftMeshes, flowerMesh, ...shrubMeshes]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    soil.opacity.needsUpdate = true;
  }
  saplingMesh.instanceMatrix.needsUpdate = true;
  soil.mesh.instanceMatrix.needsUpdate = true;

  return {
    group,
    setGrass(values, weather) { apply(values, weather, false); },
    setDensityScale(f) {
      const next = Math.min(1, Math.max(0, f)); if (next === scale) return;
      scale = next; if (last && lastWeather) apply(last, lastWeather, true);
    },
  };
}
