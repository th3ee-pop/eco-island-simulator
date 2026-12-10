// 场景里的鹿和狼：纸质配色的骨骼模型，按导演的时间表摆放（本任务只做直接摆放，演出在任务 7）。
import * as T from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { random } from '../simulation.ts';
import type { Snapshot, Species } from '../simulation.ts';
import type { Activity, RoundScript } from './director.ts';
import { juvenileScale } from './director.ts';
import { groundHeight, standSpot } from './layout.ts';

const PAPER_COLORS: Record<string, string> = { Main: '#d79b5e', Main_Light: '#f5e4c4', Main_Dark: '#a9713f', Hooves: '#5a4030', Nose: '#2c2a2a', Eye_Black: '#2a221c', Eyes_Black: '#2a221c', Eye_White: '#fff', Eye_Lighter: '#d79b5e' };
const WOLF_COLORS: Record<string, string> = { Main: '#8a949c', Main_Light: '#e6e8e4', Nose: '#2c2a2a', Eyes_Black: '#2a221c' };
const HEIGHT: Record<Species, number> = { deer: 1.5, wolf: 1.15 };

interface Kind { gltf: GLTF; scale: number; lift: number; materials: Map<string, T.MeshLambertMaterial> }
interface Actor { id: number; species: Species; root: T.Group; mixer: T.AnimationMixer }

export class Actors {
  private kinds: Record<Species, Kind>;
  private actors = new Map<number, Actor>();
  private acts: Record<number, Activity> = {};
  private sources: number[] = []; // 水源点地块：由每帧的 update 带进来（外壳在 jump/play 之前调用 update）

  constructor(private scene: T.Scene, templates: { deer: GLTF; wolf: GLTF }, private reduced: boolean) {
    const kind = (sp: Species): Kind => {
      const gltf = templates[sp], probe = clone(gltf.scene);
      probe.updateMatrixWorld(true);
      const box = new T.Box3().setFromObject(probe), h = Math.max(box.max.y - box.min.y, .001), scale = HEIGHT[sp] / h;
      return { gltf, scale, lift: -box.min.y * scale, materials: new Map() };
    };
    this.kinds = { deer: kind('deer'), wolf: kind('wolf') };
  }

  private paper(sp: Species, name: string): T.MeshLambertMaterial {
    const k = this.kinds[sp], colors = sp === 'wolf' ? WOLF_COLORS : PAPER_COLORS;
    let m = k.materials.get(name);
    if (!m) { m = new T.MeshLambertMaterial({ color: colors[name] ?? colors.Main, flatShading: true }); k.materials.set(name, m); }
    return m;
  }

  private create(id: number, sp: Species, seed: number): Actor {
    const k = this.kinds[sp], model = clone(k.gltf.scene);
    model.scale.multiplyScalar(k.scale); model.position.y = k.lift;
    model.traverse(o => {
      if (o instanceof T.Mesh) {
        const src = o.material as T.Material;
        o.material = this.paper(sp, src.name); o.castShadow = true; o.receiveShadow = true;
      }
    });
    const root = new T.Group(); root.add(model); root.userData.animal = id;
    const mixer = new T.AnimationMixer(model), clip = k.gltf.animations.find(c => c.name === 'Idle');
    if (clip) { const a = mixer.clipAction(clip); a.play(); a.time = random(seed, 0, id, 5) * clip.duration; }
    mixer.update(0);
    this.scene.add(root);
    const actor = { id, species: sp, root, mixer };
    this.actors.set(id, actor);
    return actor;
  }

  private remove(a: Actor) {
    a.mixer.stopAllAction(); a.mixer.uncacheRoot(a.mixer.getRoot());
    this.scene.remove(a.root); this.actors.delete(a.id);
  }

  /** 直接摆到这一轮的结束状态。 */
  jump(script: RoundScript, next: Snapshot, _nowMs: number): void {
    const alive = new Set(next.animals.map(a => a.id));
    for (const a of [...this.actors.values()]) if (!alive.has(a.id)) this.remove(a);
    for (const a of next.animals) {
      let actor = this.actors.get(a.id);
      // 编号会在不同历史之间复用（例如原岛的狼与另一情境的鹿），物种不同就重建
      if (actor && actor.species !== a.species) { this.remove(actor); actor = undefined; }
      const p = standSpot(next.seed, a.id, next.cells[a.cell], this.sources);
      if (!actor) {
        actor = this.create(a.id, a.species, next.seed);
        actor.root.rotation.y = random(next.seed, next.round, a.id, 6) * Math.PI * 2;
      } else {
        const dx = p.x - actor.root.position.x, dz = p.z - actor.root.position.z;
        if (Math.hypot(dx, dz) > .05) actor.root.rotation.y = Math.atan2(dx, dz);
      }
      actor.root.position.set(p.x, groundHeight(p), p.z);
      actor.root.scale.setScalar(juvenileScale(a.born, next.round));
    }
    this.acts = { ...script.activity };
  }

  /** 任务 7 实现完整演出；目前直接摆到结束状态。 */
  play(script: RoundScript, _prev: Snapshot, next: Snapshot, nowMs: number): void {
    this.jump(script, next, nowMs);
  }

  update(_nowMs: number, dt: number, idle: { allowDrink: boolean; sources: number[]; snapshot: Snapshot }): void {
    this.sources = idle.sources;
    if (this.reduced) return;
    for (const a of this.actors.values()) a.mixer.update(dt);
  }

  animalAt(object: T.Object3D): number | undefined {
    for (let o: T.Object3D | null = object; o; o = o.parent) if (o.userData.animal !== undefined) return o.userData.animal as number;
    return undefined;
  }

  activity(id: number): Activity {
    return this.acts[id] ?? 'idle';
  }

  objects(): T.Object3D[] {
    return [...this.actors.values()].map(a => a.root);
  }

  dispose(): void {
    for (const a of [...this.actors.values()]) this.remove(a);
    for (const k of Object.values(this.kinds)) { k.materials.forEach(m => m.dispose()); k.materials.clear(); }
  }
}
