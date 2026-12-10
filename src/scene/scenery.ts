// 布景：按 scatter() 摆的树、石头、蘑菇、倒木、树桩（十字交叉卡片，同类一个 InstancedMesh），以及营地。
import * as T from 'three';
import type { Snapshot } from '../simulation.ts';
import { FLAME_SVG, cardMaterial, crossGeometry, flatGeometry, svgTexture } from './art.ts';
import type { CardName } from './art.ts';
import { CAMP, groundHeight, scatter } from './layout.ts';
import type { Placement, PropKind } from './layout.ts';

const TAU = Math.PI * 2;
// 卡片边长（世界单位），再乘每件布景自己的 scale
const SIZE: Record<PropKind, number> = { pine: 3.4, oak: 3.2, birch: 3.3, palm: 3.8, rock: 1.5, rockSmall: .9, mushroom: .7, log: 1.5, stump: .9 };
const TREES: PropKind[] = ['pine', 'oak', 'birch', 'palm'];
const LEAF = { sun: new T.Color('#ffffff'), rain: new T.Color('#f4fbf2'), drought: new T.Color('#f6e2a4') };

export function buildScenery(cards: Record<CardName, T.Texture>, fibre: T.Texture): {
  group: T.Group; update(t: number, dt: number, reduced: boolean): void; setWeather(w: Snapshot['weather'], reduced: boolean): void;
} {
  const group = new T.Group(), cross = crossGeometry(), props = scatter();
  const m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), pos = new T.Vector3(), scl = new T.Vector3();
  const ground = new Map(props.map(p => [p, groundHeight(p.p)])); // 每帧摇摆时不再重算地面高度
  const pose = (p: Placement, sway: number) => {
    const s = SIZE[p.kind] * p.scale;
    pos.set(p.p.x, ground.get(p)!, p.p.z); q.setFromEuler(e.set(0, p.rot, sway)); scl.set(s, s, s);
    return m4.compose(pos, q, scl);
  };

  // 树和其他布景：每类一个 InstancedMesh；树每帧按各自相位轻轻摇摆
  const trees: { mesh: T.InstancedMesh; items: Placement[] }[] = [], treeMats: T.MeshLambertMaterial[] = [];
  for (const kind of Object.keys(SIZE) as PropKind[]) {
    const items = props.filter(p => p.kind === kind); if (!items.length) continue;
    const { material, depth } = cardMaterial(cards[kind]);
    const mesh = new T.InstancedMesh(cross, material, items.length);
    mesh.customDepthMaterial = depth; mesh.castShadow = kind !== 'mushroom'; mesh.receiveShadow = true;
    items.forEach((p, i) => mesh.setMatrixAt(i, pose(p, 0)));
    mesh.computeBoundingSphere(); group.add(mesh);
    if (TREES.includes(kind)) { trees.push({ mesh, items }); treeMats.push(material); }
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

  const leaf = LEAF.sun.clone(), target = LEAF.sun.clone();
  return {
    group,
    update(t, dt, reduced) {
      if (!leaf.equals(target)) { if (reduced) leaf.copy(target); else leaf.lerp(target, 1 - Math.exp(-dt * 2)); for (const m of treeMats) m.color.copy(leaf); }
      if (reduced) return; // 减少动态：树、火、旗、船都保持静止
      for (const { mesh, items } of trees) {
        items.forEach((p, i) => mesh.setMatrixAt(i, pose(p, Math.sin(t * 1.1 + p.rot * 3) * .014)));
        mesh.instanceMatrix.needsUpdate = true;
      }
      const flicker = .82 + .12 * Math.sin(t * 13.1) + .06 * Math.sin(t * 29.7 + 1.3);
      light.intensity = 7 * flicker; flame.scale.set(.95, .95 * (.9 + .1 * flicker), .95);
      flag.rotation.y = flagYaw + Math.sin(t * 2.3) * .12;
      canoe.position.y = .3 + Math.sin(t * 1.1) * .04; canoe.rotation.x = Math.sin(t * .9) * .03;
    },
    setWeather(w, reduced) {
      target.copy(LEAF[w]);
      if (reduced) { leaf.copy(target); for (const m of treeMats) m.color.copy(leaf); }
    },
  };
}
