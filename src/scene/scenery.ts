// 布景：按 scatter() 摆的树、石头、蘑菇、倒木、树桩（十字交叉卡片，同类一个 InstancedMesh），以及营地；
// 环境动效：海鸟、蝴蝶、云影、雨，以及卡片的着色器摇摆。
import * as T from 'three';
import { random } from '../simulation.ts';
import type { Snapshot } from '../simulation.ts';
import { FLAME_SVG, cardMaterial, crossGeometry, flatGeometry, svgTexture } from './art.ts';
import type { CardName } from './art.ts';
import { CAMP, cellCenter, groundHeight, scatter, terrainLayers } from './layout.ts';
import type { Placement, PropKind } from './layout.ts';

const TAU = Math.PI * 2;
// 卡片边长（世界单位），再乘每件布景自己的 scale
const SIZE: Record<PropKind, number> = { pine: 3.4, oak: 3.2, birch: 3.3, palm: 3.8, rock: 1.5, rockSmall: .9, mushroom: .7, log: 1.5, stump: .9 };
const TREES: PropKind[] = ['pine', 'oak', 'birch', 'palm'];
const LEAF = { sun: new T.Color('#ffffff'), rain: new T.Color('#f4fbf2'), drought: new T.Color('#f6e2a4') };
const BIRDS = 5, BUTTERFLIES = 8, CLOUDS = 4, DROPS = 1200;
const RAIN_TOP = 22, RAIN_HALF = 32, RAIN_LEN = .9, SLANT = { x: .22, z: .1 }; // 雨线从岛上方斜落，落到海平面后回到顶上
const CLOUD_HALF = 46; // 云影在 ±46 的方框里平移，出框从另一边回来（边缘先淡出）
const WINGS = ['#f6c34a', '#f7f2e4', '#ee8f4f', '#9cc4e8'];

// 卡片摇摆：顶点着色器里按实例在世界中的位置取相位，加一个正弦偏移；权重随卡片高度增加，底边不动。
// 偏移加在实例矩阵之前，所以缩放为 0 的隐藏实例仍然收成一点。所有摇摆材质共用一个时间 uniform。
const swayTime = { value: 0 };
function addSway(material: T.Material, amp: number): void {
  if (material.userData.sway) return;
  material.userData.sway = true;
  const prev = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    prev.call(material, shader, renderer);
    shader.uniforms.uSwayTime = swayTime; shader.uniforms.uSwayAmp = { value: amp };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uSwayTime; uniform float uSwayAmp;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
vec2 swayAt = (modelMatrix * instanceMatrix[3]).xz;
#else
vec2 swayAt = modelMatrix[3].xz;
#endif
transformed.x += sin(uSwayTime * 1.3 + swayAt.x * .37 + swayAt.y * .23) * uSwayAmp * smoothstep(.2, .95, position.y);`);
  };
  material.customProgramCacheKey = () => `${key}|sway`;
  material.needsUpdate = true;
}
/** 给 root 下所有镂空卡片（及其阴影深度材质）加上摇摆；amp 以卡片高度为单位。 */
export function swayCards(root: T.Object3D, amp: number): void {
  root.traverse(o => {
    if (!(o instanceof T.Mesh) || !(o.material instanceof T.MeshLambertMaterial) || !(o.material.alphaTest > 0)) return;
    addSway(o.material, amp); if (o.customDepthMaterial) addSway(o.customDepthMaterial, amp);
  });
}

export function buildScenery(cards: Record<CardName, T.Texture>, fibre: T.Texture): {
  group: T.Group; update(t: number, dt: number, reduced: boolean): void; setWeather(w: Snapshot['weather'], reduced: boolean): void;
  setRain(v: number): void; setMeadows(s: Snapshot): void;
} {
  const group = new T.Group(), cross = crossGeometry(), props = scatter();
  const m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), pos = new T.Vector3(), scl = new T.Vector3();
  const ground = new Map(props.map(p => [p, groundHeight(p.p)])); // 每帧摇摆时不再重算地面高度
  const pose = (p: Placement) => {
    const s = SIZE[p.kind] * p.scale;
    pos.set(p.p.x, ground.get(p)!, p.p.z); q.setFromEuler(e.set(0, p.rot, 0)); scl.set(s, s, s);
    return m4.compose(pos, q, scl);
  };

  // 树和其他布景：每类一个 InstancedMesh；树的上半部分在着色器里随风摇摆
  const treeMats: T.MeshLambertMaterial[] = [];
  for (const kind of Object.keys(SIZE) as PropKind[]) {
    const items = props.filter(p => p.kind === kind); if (!items.length) continue;
    const { material, depth } = cardMaterial(cards[kind]);
    const mesh = new T.InstancedMesh(cross, material, items.length);
    mesh.customDepthMaterial = depth; mesh.castShadow = kind !== 'mushroom'; mesh.receiveShadow = true;
    items.forEach((p, i) => mesh.setMatrixAt(i, pose(p)));
    mesh.computeBoundingSphere(); group.add(mesh);
    if (TREES.includes(kind)) { treeMats.push(material); addSway(material, .022); addSway(depth, .022); }
  }

  // 营地：纸质三棱锥帐篷，门朝营火
  const paper = (color: string, extra: T.MeshLambertMaterialParameters = {}) => new T.MeshLambertMaterial({ color, map: fibre, ...extra });
  const camp = new T.Group(); group.add(camp);
  const tentR = 1.5, tentH = 2.1, tilt = Math.atan(tentR / 2 / tentH);
  const tent = new T.Group(), toFire = Math.atan2(CAMP.fire.x - CAMP.tent.x, CAMP.fire.z - CAMP.tent.z);
  tent.position.set(CAMP.tent.x, groundHeight(CAMP.tent), CAMP.tent.z); tent.rotation.y = toFire - Math.PI / 3;
  const body = new T.Mesh(new T.ConeGeometry(tentR, tentH, 3).translate(0, tentH / 2, 0), paper('#f0a35e', { flatShading: true }));
  body.castShadow = body.receiveShadow = true;
  const doorShape = new T.Shape([new T.Vector2(-.42, 0), new T.Vector2(.42, 0), new T.Vector2(0, 1.15)]);
  const door = new T.Mesh(new T.ShapeGeometry(doorShape), paper('#7a4a2c', { side: T.DoubleSide }));
  const face = new T.Group(); face.rotation.y = Math.PI / 3;
  door.position.set(0, .01, tentR / 2 + .015); door.rotation.x = -tilt; face.add(door);
  tent.add(body, face); camp.add(tent);

  // 营火：一圈石头、交叉的柴、火焰卡片（不受光照）和闪烁的点光源
  const fire = new T.Group(), fy = groundHeight(CAMP.fire); fire.position.set(CAMP.fire.x, fy, CAMP.fire.z); camp.add(fire);
  const stoneGeo = new T.DodecahedronGeometry(.16), stoneMat = paper('#9a9c95', { flatShading: true });
  for (let i = 0; i < 7; i++) { const a = i / 7 * TAU, s = new T.Mesh(stoneGeo, stoneMat); s.position.set(Math.cos(a) * .55, .08, Math.sin(a) * .55); s.rotation.set(a, a * 2, 0); s.castShadow = true; fire.add(s); }
  const woodGeo = new T.CylinderGeometry(.07, .07, .9, 6).rotateZ(Math.PI / 2), woodMat = paper('#7a4a2c');
  for (let i = 0; i < 3; i++) { const w = new T.Mesh(woodGeo, woodMat); w.position.y = .1; w.rotation.y = i / 3 * Math.PI; fire.add(w); }
  const flameTex = svgTexture(FLAME_SVG);
  const flame = new T.Mesh(cross, new T.MeshBasicMaterial({ map: flameTex, alphaTest: .4, side: T.DoubleSide }));
  flame.position.y = .05; flame.scale.setScalar(.95); fire.add(flame);
  const light = new T.PointLight('#ffad5a', 7, 7, 2); light.position.y = .9; light.castShadow = false; fire.add(light);

  // 栈桥：木板 + 桩，从沙滩伸向海面
  const dx = CAMP.pierTo.x - CAMP.pierFrom.x, dz = CAMP.pierTo.z - CAMP.pierFrom.z, len = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz);
  const deckY = .46, planks = 11, plankGeo = new T.BoxGeometry(1.2, .08, len / planks * .82), wood = paper('#c8a273');
  const deck = new T.InstancedMesh(plankGeo, wood, planks); deck.castShadow = deck.receiveShadow = true;
  const postGeo = new T.CylinderGeometry(.08, .08, 1.2, 6), posts = new T.InstancedMesh(postGeo, paper('#8a5a35'), 8); posts.castShadow = true;
  q.setFromAxisAngle(new T.Vector3(0, 1, 0), yaw); scl.set(1, 1, 1);
  for (let i = 0; i < planks; i++) { const k = (i + .5) / planks; deck.setMatrixAt(i, m4.compose(pos.set(CAMP.pierFrom.x + dx * k, deckY, CAMP.pierFrom.z + dz * k), q, scl)); }
  for (let i = 0; i < 8; i++) {
    const k = (Math.floor(i / 2) + .5) / 4, side = i % 2 ? .55 : -.55;
    pos.set(CAMP.pierFrom.x + dx * k + Math.cos(yaw) * side, deckY - .62, CAMP.pierFrom.z + dz * k - Math.sin(yaw) * side);
    posts.setMatrixAt(i, m4.compose(pos, q, scl));
  }
  deck.computeBoundingSphere(); posts.computeBoundingSphere(); camp.add(deck, posts);

  // 独木舟：压扁的半球，沿栈桥方向停靠，随时间轻轻起伏
  const canoe = new T.Group(); canoe.position.set(CAMP.canoe.x, .3, CAMP.canoe.z); canoe.rotation.y = yaw + Math.PI / 2;
  const hull = new T.Mesh(new T.SphereGeometry(1, 20, 8, 0, TAU, Math.PI / 2, Math.PI / 2).scale(1.5, .38, .42), paper('#c0703a', { side: T.DoubleSide }));
  const seat = new T.Mesh(new T.BoxGeometry(.08, .04, .8), paper('#e3c08a')); seat.position.y = -.05;
  hull.castShadow = true; canoe.add(hull, seat); camp.add(canoe);

  // 小旗：单片卡片，插在帐篷旁，朝向俯瞰镜头，随风轻摆
  const flagCard = cardMaterial(cards.flag), flag = new T.Mesh(flatGeometry(), flagCard.material);
  flag.customDepthMaterial = flagCard.depth; flag.castShadow = true; flag.scale.setScalar(1.3);
  const fp = { x: CAMP.tent.x - 1.3, z: CAMP.tent.z - 1.4 }, flagYaw = Math.atan2(40, 50);
  flag.position.set(fp.x, groundHeight(fp), fp.z); flag.rotation.y = flagYaw; camp.add(flag);

  // 海鸟：纸片身体 + 两片翅膀，绕岛外缘以各自的半径、高度（8–14）和方向盘旋
  const birdMat = paper('#f7f3ea', { side: T.DoubleSide });
  const flatShape = (pts: [number, number][]) => new T.ShapeGeometry(new T.Shape(pts.map(([x, z]) => new T.Vector2(x, -z)))).rotateX(-Math.PI / 2);
  const bodyGeo = flatShape([[0, .5], [.1, .05], [.05, -.35], [0, -.45], [-.05, -.35], [-.1, .05]]);
  const wingGeo = flatShape([[0, .22], [.45, .12], [.9, -.12], [.5, -.08], [0, -.18]]);
  const birds = Array.from({ length: BIRDS }, (_, i) => {
    const g = new T.Group(), l = new T.Mesh(wingGeo, birdMat), r = new T.Mesh(wingGeo, birdMat);
    l.scale.x = -1; l.position.x = -.05; r.position.x = .05; g.add(new T.Mesh(bodyGeo, birdMat), l, r); group.add(g);
    return { g, l, r, radius: 25 + 6 * random(13, i, 0), height: 8 + 6 * i / (BIRDS - 1), speed: (.09 + .06 * random(13, i, 1)) * (i % 2 ? 1 : -1), a0: random(13, i, 2) * TAU };
  });
  // 蝴蝶：两片小翅膀，每轮按快照停在草量 ≥ .5 的地块上方低飞；雨季隐藏
  const bWing = flatShape([[0, .05], [.12, .2], [.3, .21], [.32, .07], [.17, 0], [.26, -.1], [.2, -.2], [.08, -.15], [0, -.05]]);
  const bMats = WINGS.map(c => new T.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: .3, side: T.DoubleSide }));
  const flies = Array.from({ length: BUTTERFLIES }, (_, i) => {
    const g = new T.Group(), l = new T.Mesh(bWing, bMats[i % WINGS.length]), r = new T.Mesh(bWing, bMats[i % WINGS.length]);
    l.scale.x = -1; g.add(l, r); g.visible = false; group.add(g);
    return { g, l, r, home: new T.Vector3(), target: new T.Vector3(), placed: false, on: false, ph: random(14, i, 0) * TAU };
  });
  // 云影：地面上方的半透明深色圆片，比最高的山顶略高，缓慢平移
  const top = Math.max(...terrainLayers().map(l => l.top)) + .06, cloudGeo = new T.CircleGeometry(1, 40).rotateX(-Math.PI / 2);
  const clouds = Array.from({ length: CLOUDS }, (_, i) => {
    const m = new T.Mesh(cloudGeo, new T.MeshBasicMaterial({ color: '#1d2e33', transparent: true, opacity: .12, depthWrite: false }));
    const r = 5 + 3 * random(15, i, 0); m.scale.set(r * (1.1 + .3 * random(15, i, 1)), 1, r); m.position.y = top; m.renderOrder = 3; group.add(m);
    return { m, x0: (random(15, i, 2) - .5) * 2 * CLOUD_HALF, z0: (random(15, i, 3) - .5) * 2 * CLOUD_HALF, speed: .7 + .5 * random(15, i, 4) };
  });
  // 雨：1200 条短线段，起点固定（种子随机），位置由时间算出，预分配缓冲每帧原地改写
  const drops = new Float32Array(DROPS * 4), rainPos = new Float32Array(DROPS * 6);
  for (let i = 0; i < DROPS; i++) {
    drops[i * 4] = (random(16, i, 0) - .5) * 2 * RAIN_HALF - SLANT.x * RAIN_TOP / 2; drops[i * 4 + 1] = (random(16, i, 1) - .5) * 2 * RAIN_HALF - SLANT.z * RAIN_TOP / 2;
    drops[i * 4 + 2] = random(16, i, 2) * RAIN_TOP; drops[i * 4 + 3] = 15 + 6 * random(16, i, 3);
  }
  const rainGeo = new T.BufferGeometry(), rainAttr = new T.BufferAttribute(rainPos, 3).setUsage(T.DynamicDrawUsage); rainGeo.setAttribute('position', rainAttr);
  const rainMat = new T.LineBasicMaterial({ color: '#e6f4f6', transparent: true, opacity: 0, depthWrite: false });
  const rain = new T.LineSegments(rainGeo, rainMat); rain.frustumCulled = false; rain.visible = false; group.add(rain);
  let rainAmount = 0, still = true; // still：减少动效时只在状态变化后重摆一次
  function placeRain(t: number) {
    for (let i = 0; i < DROPS; i++) {
      const fall = (drops[i * 4 + 2] + t * drops[i * 4 + 3]) % RAIN_TOP, y = RAIN_TOP - fall, o = i * 6;
      const x = drops[i * 4] + SLANT.x * fall, z = drops[i * 4 + 1] + SLANT.z * fall;
      rainPos[o] = x; rainPos[o + 1] = y; rainPos[o + 2] = z;
      rainPos[o + 3] = x - SLANT.x * RAIN_LEN; rainPos[o + 4] = y + RAIN_LEN; rainPos[o + 5] = z - SLANT.z * RAIN_LEN;
    }
    rainAttr.needsUpdate = true;
  }
  const wrap = (v: number) => ((v + CLOUD_HALF) % (2 * CLOUD_HALF) + 2 * CLOUD_HALF) % (2 * CLOUD_HALF) - CLOUD_HALF; // 云影出界后从另一边绕回
  function ambient(t: number, dt: number, snap: boolean) {
    for (const b of birds) {
      const a = b.a0 + t * b.speed, dir = Math.sign(b.speed), flap = Math.sin(t * 7 + b.a0 * 3) * .55;
      b.g.position.set(Math.cos(a) * b.radius, b.height + Math.sin(t * .6 + b.a0) * .4, Math.sin(a) * b.radius);
      b.g.rotation.set(0, Math.atan2(-Math.sin(a) * dir, Math.cos(a) * dir), -.18 * dir);
      b.r.rotation.z = flap; b.l.rotation.z = -flap;
    }
    const flyOn = rainAmount < .5;
    for (const f of flies) {
      f.g.visible = f.on && flyOn; if (!f.g.visible) continue;
      if (snap) f.home.copy(f.target); else f.home.lerp(f.target, 1 - Math.exp(-dt * 1.2));
      const u = t * .8 + f.ph, v = t * .6 + f.ph * 1.3;
      f.g.position.set(f.home.x + Math.sin(u) * .9, f.home.y + Math.sin(t * 2.3 + f.ph) * .18, f.home.z + Math.cos(v) * .9);
      f.g.rotation.y = Math.atan2(Math.cos(u) * .72, -Math.sin(v) * .54);
      const flap = .25 + .9 * Math.abs(Math.sin(t * 14 + f.ph)); f.r.rotation.z = flap; f.l.rotation.z = -flap;
    }
    for (const c of clouds) {
      const x = wrap(c.x0 + t * c.speed), z = wrap(c.z0 + t * c.speed * .35);
      c.m.position.x = x; c.m.position.z = z;
      (c.m.material as T.MeshBasicMaterial).opacity = .12 * (1 - T.MathUtils.smoothstep(Math.max(Math.abs(x), Math.abs(z)), CLOUD_HALF - 10, CLOUD_HALF));
    }
    if (rain.visible) placeRain(t);
  }

  const leaf = LEAF.sun.clone(), target = LEAF.sun.clone();
  return {
    group,
    update(t, dt, reduced) {
      if (!leaf.equals(target)) { if (reduced) leaf.copy(target); else leaf.lerp(target, 1 - Math.exp(-dt * 2)); for (const m of treeMats) m.color.copy(leaf); }
      swayTime.value = t;
      if (reduced) { if (still) { still = false; ambient(0, 0, true); } return; } // 减少动态：鸟、蝴蝶、云影、雨线、树、火、旗、船都保持静止
      ambient(t, dt, false);
      const flicker = .82 + .12 * Math.sin(t * 13.1) + .06 * Math.sin(t * 29.7 + 1.3);
      light.intensity = 7 * flicker; flame.scale.set(.95, .95 * (.9 + .1 * flicker), .95);
      flag.rotation.y = flagYaw + Math.sin(t * 2.3) * .12;
      canoe.position.y = .3 + Math.sin(t * 1.1) * .04; canoe.rotation.x = Math.sin(t * .9) * .03;
    },
    setWeather(w, reduced) {
      target.copy(LEAF[w]);
      if (reduced) { leaf.copy(target); for (const m of treeMats) m.color.copy(leaf); }
    },
    setRain(v) {
      if (v === rainAmount) return;
      const wasOn = rain.visible, wasFly = rainAmount < .5;
      rainAmount = v; rain.visible = v > .01; rainMat.opacity = .5 * v;
      if (rain.visible !== wasOn || (v < .5) !== wasFly) still = true; // 雨线出现、蝴蝶该隐藏/出现时，减少动效下也要重摆一次
    },
    setMeadows(s) { // 每轮按当前快照给蝴蝶重新分配地块；没有草量 ≥ .5 的地块时全部隐藏
      const meadows = s.cells.filter(c => c.grass >= .5);
      flies.forEach((f, i) => {
        f.on = meadows.length > 0; if (!f.on) return;
        const c = meadows[Math.floor(random(s.seed, s.round, i, 91) * meadows.length)], o = cellCenter(c), a = random(s.seed, s.round, i, 92) * TAU;
        const p = { x: o.x + .8 * Math.cos(a), z: o.z + .8 * Math.sin(a) };
        f.target.set(p.x, groundHeight(p) + .6, p.z); if (!f.placed) { f.placed = true; f.home.copy(f.target); }
      });
      still = true;
    },
  };
}
