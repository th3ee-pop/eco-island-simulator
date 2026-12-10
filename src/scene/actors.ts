// 场景里的鹿和狼：纸质配色的骨骼模型，按导演的时间表演出（移动、吃草、捕猎、倒下、出生、暂停时喝水）。
import * as T from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { distance, random } from '../simulation.ts';
import type { Snapshot, Species } from '../simulation.ts';
import type { Activity, Beat, RoundScript, TimedBeat } from './director.ts';
import { juvenileScale, schedule } from './director.ts';
import { cellCenter, groundHeight, pondEdge, standSpot } from './layout.ts';
import type { Point } from './layout.ts';

const PAPER_COLORS: Record<string, string> = { Main: '#d79b5e', Main_Light: '#f5e4c4', Main_Dark: '#a9713f', Hooves: '#5a4030', Nose: '#2c2a2a', Eye_Black: '#2a221c', Eyes_Black: '#2a221c', Eye_White: '#fff', Eye_Lighter: '#d79b5e' };
const WOLF_COLORS: Record<string, string> = { Main: '#8a949c', Main_Light: '#e6e8e4', Nose: '#2c2a2a', Eyes_Black: '#2a221c' };
const HEIGHT: Record<Species, number> = { deer: 1.5, wolf: 1.15 };
const TAU = Math.PI * 2;
const MOVING = new Set<Beat['act']>(['move', 'lunge', 'return', 'startle']); // 这几种动作会沿直线走到 to
const GROW_START = .85;   // 幼崽在一轮的收尾段长大（与导演的 appear 同一段）
const IDLE_WINDOW = 2500; // 闲置动画每 2.5 秒重新抽一次
const DRINK_SPEED = 1.2;  // 暂停时走去池边的速度（单位/秒）

interface Kind { gltf: GLTF; scale: number; lift: number; materials: Map<string, T.MeshLambertMaterial>; clips: Map<string, T.AnimationClip> }
interface Grow { from: number | null; to: number; start: number; end: number } // from 在开始那一刻取当前缩放
interface Fade { start: number; end: number; mats: T.Material[] | null; y: number } // mats：淡出时克隆出的材质
interface Actor {
  id: number; species: Species; root: T.Group; mixer: T.AnimationMixer; action: T.AnimationAction | null;
  queue: TimedBeat[]; beat: TimedBeat | null; fx: number; fz: number; // fx/fz：当前这一拍开始时的实际位置
  grow: Grow | null; dead: boolean; fade: Fade | null; drinking: boolean;
  hold: boolean; // 刚演完 strike：在下一拍开始前保持 Attack，不淡回 Idle
}
interface DrinkSpot { id: number; to: Point; face: Point }

/** 动作对应的动画片段与播放速度。 */
function clipFor(b: Beat): [string, number] {
  switch (b.act) {
    case 'move': case 'return': return b.gait === 'trot' ? ['Gallop', .7] : b.gait === 'gallop' ? ['Gallop', 1] : ['Walk', 1];
    case 'graze': case 'browse': case 'drink': case 'feed': return ['Eating', 1];
    case 'lunge': case 'startle': return ['Gallop_Jump', 1];
    case 'strike': return ['Attack', 1];
    case 'collapse': return ['Death', 1];
    default: return ['Idle', 1];
  }
}

/** 暂停时去喝水的鹿：与导演同一规则（每个水源点最多 3 只，按 random(…, 61) 排序，第 k 只站 pondEdge(k)）。 */
function drinkers(s: Snapshot, sources: number[]): DrinkSpot[] {
  const targets = new Set(s.log.hunts.map(x => x.deer)), newborn = new Set(s.log.births.map(b => b.child));
  const chosen = new Set<number>(), out: DrinkSpot[] = [];
  for (const src of sources) {
    const pond = s.cells[src];
    if (!pond) continue;
    s.animals
      .filter(a => a.species === 'deer' && !targets.has(a.id) && !newborn.has(a.id) && !chosen.has(a.id))
      .filter(a => distance(s.cells[a.cell], pond) <= 1.05)
      .sort((a, b) => random(s.seed, s.round, a.id, 61) - random(s.seed, s.round, b.id, 61) || a.id - b.id)
      .slice(0, 3)
      .forEach((a, k) => { chosen.add(a.id); out.push({ id: a.id, to: pondEdge(pond, k), face: cellCenter(pond) }); });
  }
  return out;
}

export class Actors {
  private kinds: Record<Species, Kind>;
  private actors = new Map<number, Actor>(); // 活着的动物（可点击）
  private corpses: Actor[] = [];              // 本轮或之前死去、还没淡出的动物
  private busy = new Map<number, number>();   // 每只动物最后一个动作的结束时间（schedule 用）
  private acts: Record<number, Activity> = {};
  private sources: number[] = []; // 水源点地块：由每帧的 update 带进来（外壳在 jump/play 之前调用 update）
  private seed = 0;
  private drinkFor: Snapshot | null = null; private drinkSources: number[] | null = null; private drinkPlan: DrinkSpot[] = [];
  private spot: Point = { x: 0, z: 0 }; // groundHeight 用的临时点，避免每帧分配

  constructor(private scene: T.Scene, templates: { deer: GLTF; wolf: GLTF }, private reduced: boolean) {
    const kind = (sp: Species): Kind => {
      const gltf = templates[sp], probe = clone(gltf.scene);
      probe.updateMatrixWorld(true);
      const box = new T.Box3().setFromObject(probe), h = Math.max(box.max.y - box.min.y, .001), scale = HEIGHT[sp] / h;
      return { gltf, scale, lift: -box.min.y * scale, materials: new Map(), clips: new Map(gltf.animations.map(c => [c.name, c])) };
    };
    this.kinds = { deer: kind('deer'), wolf: kind('wolf') };
  }

  private paper(sp: Species, name: string): T.MeshLambertMaterial {
    const k = this.kinds[sp], colors = sp === 'wolf' ? WOLF_COLORS : PAPER_COLORS;
    let m = k.materials.get(name);
    if (!m) { m = new T.MeshLambertMaterial({ color: colors[name] ?? colors.Main, flatShading: true }); k.materials.set(name, m); }
    return m;
  }

  private create(id: number, sp: Species, seed: number, round: number, p: Point): Actor {
    const k = this.kinds[sp], model = clone(k.gltf.scene);
    model.scale.multiplyScalar(k.scale); model.position.y = k.lift;
    model.traverse(o => {
      if (o instanceof T.Mesh) {
        const src = o.material as T.Material;
        o.material = this.paper(sp, src.name); o.castShadow = true; o.receiveShadow = true;
      }
    });
    const root = new T.Group(); root.add(model); root.userData.animal = id;
    root.rotation.y = random(seed, round, id, 8) * TAU;
    const a: Actor = { id, species: sp, root, mixer: new T.AnimationMixer(model), action: null, queue: [], beat: null, fx: 0, fz: 0, grow: null, dead: false, fade: null, drinking: false, hold: false };
    this.place(a, p.x, p.z);
    this.pose(a, 'Idle', random(seed, 0, id, 5));
    this.scene.add(root);
    return a;
  }

  /** 从场景里移除并释放这只动物自己的东西（克隆的材质、动画缓存）；共用的纸色材质不动。 */
  private discard(a: Actor) {
    a.mixer.stopAllAction(); a.mixer.uncacheRoot(a.mixer.getRoot());
    this.scene.remove(a.root);
    a.fade?.mats?.forEach(m => m.dispose());
  }

  private place(a: Actor, x: number, z: number) {
    this.spot.x = x; this.spot.z = z;
    a.root.position.set(x, groundHeight(this.spot), z);
  }

  /** 缺少的片段退回 Idle，不抛错。 */
  private clip(a: Actor, name: string): T.AnimationClip | undefined {
    const clips = this.kinds[a.species].clips;
    return clips.get(name) ?? clips.get('Idle');
  }

  /** 切换动画片段（默认 .2 秒交叉淡入淡出）；同一片段只改速度。Death、Attack 只播一次并停在最后一帧。 */
  private setClip(a: Actor, name: string, timeScale = 1, fade = .2) {
    const clip = this.clip(a, name);
    if (!clip) return;
    if (a.action?.getClip() === clip) { a.action.timeScale = timeScale; return; }
    const once = clip.name === 'Death' || clip.name === 'Attack', next = a.mixer.clipAction(clip);
    next.reset(); next.timeScale = timeScale; next.setLoop(once ? T.LoopOnce : T.LoopRepeat, Infinity); next.clampWhenFinished = once;
    next.play();
    if (a.action && !this.reduced) a.action.crossFadeTo(next, fade, false); else a.action?.stop();
    a.action = next;
    if (this.reduced) { if (once) next.time = clip.duration; a.mixer.update(0); } // 减少动效：直接摆出姿势
  }

  /** 不过渡地摆出某个片段的某一帧（phase 0–1）。 */
  private pose(a: Actor, name: string, phase: number) {
    a.mixer.stopAllAction(); a.action = null;
    const clip = this.clip(a, name);
    if (!clip) return;
    const once = clip.name === 'Death', act = a.mixer.clipAction(clip);
    act.reset(); act.setLoop(once ? T.LoopOnce : T.LoopRepeat, Infinity); act.clampWhenFinished = once;
    act.play(); act.time = phase * clip.duration; a.action = act;
    a.mixer.update(0);
  }

  private turn(a: Actor, p: Point, dt: number) {
    const dx = p.x - a.root.position.x, dz = p.z - a.root.position.z;
    if (dx * dx + dz * dz < .0025) return; // 目标就在脚下（例如原地吃草）：保持朝向
    let d = Math.atan2(dx, dz) - a.root.rotation.y;
    d = ((d + Math.PI) % TAU + TAU) % TAU - Math.PI;
    a.root.rotation.y += this.reduced ? d : d * Math.min(1, dt * 10);
  }

  private stopDrinking() {
    for (const a of this.actors.values()) if (a.drinking) { a.drinking = false; a.queue.length = 0; a.beat = null; }
  }

  /** 直接摆到这一轮的结束状态：清空所有队列；当轮死去的动物摆成倒地姿势，照常定时淡出。 */
  jump(script: RoundScript, next: Snapshot, nowMs: number, prev: Snapshot | null = null): void {
    this.busy.clear(); this.stopDrinking();
    for (const c of this.corpses) this.discard(c);
    this.corpses.length = 0;
    const alive = new Set(next.animals.map(a => a.id));
    for (const a of [...this.actors.values()]) if (!alive.has(a.id)) { this.discard(a); this.actors.delete(a.id); }
    for (const x of next.animals) {
      let a = this.actors.get(x.id);
      // 编号会在不同历史之间复用（例如原岛的狼与另一情境的鹿），物种不同就重建
      if (a && a.species !== x.species) { this.discard(a); this.actors.delete(x.id); a = undefined; }
      const p = standSpot(next.seed, x.id, next.cells[x.cell], this.sources);
      if (!a) { a = this.create(x.id, x.species, next.seed, next.round, p); this.actors.set(x.id, a); }
      Object.assign(a, { queue: [], beat: null, grow: null, dead: false, drinking: false, hold: false });
      this.place(a, p.x, p.z);
      a.root.rotation.y = random(next.seed, next.round, x.id, 8) * TAU; // 静止画面只取决于（种子、方案、轮次）
      a.root.scale.setScalar(juvenileScale(x.born, next.round));
      this.pose(a, 'Idle', random(next.seed, next.round, x.id, 5));
    }
    const dur = script.durationMs;
    for (const d of script.deaths) {
      const c = this.create(d.id, d.species, next.seed, next.round, d.at);
      c.root.scale.setScalar(juvenileScale(prev?.animals.find(a => a.id === d.id)?.born, next.round - 1));
      c.dead = true; this.pose(c, 'Death', 1);
      // 倒下发生在 nowMs - dur + t·dur；从那时起 2 轮后开始淡出
      c.fade = { start: nowMs + (d.t + 1) * dur, end: nowMs + (d.t + 2) * dur, mats: null, y: 0 };
      this.corpses.push(c);
    }
    this.acts = { ...script.activity };
  }

  /** 把一轮排进各自的队列；上一轮没演完的动作照常演完，移动顺延（见 schedule）。 */
  play(script: RoundScript, _prev: Snapshot, next: Snapshot, nowMs: number): void {
    this.stopDrinking();
    const dur = script.durationMs, timed = schedule(script, nowMs, this.busy);
    const appear = new Map<number, TimedBeat>();
    for (const b of timed) if (b.act === 'appear') appear.set(b.id, b);
    // 本轮死去的动物转为尸体：先演完本轮的动作再倒下，倒下 2 轮后淡出
    const dying = new Map<number, Actor>();
    for (const d of script.deaths) {
      let a = this.actors.get(d.id);
      if (a) this.actors.delete(d.id);
      if (a && a.species !== d.species) { this.discard(a); a = undefined; }
      a ??= this.create(d.id, d.species, next.seed, next.round, d.at);
      a.fade = { start: nowMs + (d.t + 2) * dur, end: nowMs + (d.t + 3) * dur, mats: null, y: 0 };
      this.corpses.push(a); dying.set(d.id, a);
    }
    const alive = new Set<number>();
    for (const x of next.animals) {
      alive.add(x.id);
      let a = this.actors.get(x.id);
      if (a && a.species !== x.species) { this.discard(a); this.actors.delete(x.id); a = undefined; }
      const target = juvenileScale(x.born, next.round), ap = appear.get(x.id);
      if (!a) {
        a = this.create(x.id, x.species, next.seed, next.round, ap?.to ?? standSpot(next.seed, x.id, next.cells[x.cell], this.sources));
        this.actors.set(x.id, a);
        if (ap) { a.root.scale.setScalar(0); a.grow = { from: 0, to: target, start: ap.start, end: ap.end }; } // 出生前不可见
        else a.root.scale.setScalar(target);
      } else if (Math.abs(target - (a.grow?.to ?? a.root.scale.x)) > 1e-6) {
        a.grow = { from: null, to: target, start: nowMs + GROW_START * dur, end: nowMs + dur };
      }
    }
    for (const a of [...this.actors.values()]) if (!alive.has(a.id)) { this.discard(a); this.actors.delete(a.id); }
    for (const b of timed) (this.actors.get(b.id) ?? dying.get(b.id))?.queue.push(b);
    this.acts = { ...script.activity };
  }

  /** 推进一拍：先结算已经结束的拍子（落到终点），再演进行中的那一拍；没有动作时闲置。 */
  private step(a: Actor, now: number, dt: number) {
    while (a.queue.length && a.queue[0].end <= now) {
      const b = a.queue.shift()!;
      if (a.beat !== b) this.begin(a, b);
      if (MOVING.has(b.act) && b.to) this.place(a, b.to.x, b.to.z);
      a.beat = null; a.hold = b.act === 'strike';
    }
    const b = a.queue[0];
    if (b && b.start <= now) {
      if (a.beat !== b) this.begin(a, b);
      if (MOVING.has(b.act) && b.to) {
        const k = this.reduced ? 1 : Math.min(1, (now - b.start) / (b.end - b.start));
        this.place(a, a.fx + (b.to.x - a.fx) * k, a.fz + (b.to.z - a.fz) * k);
      }
      const look = b.act === 'move' ? b.to : b.face ?? b.to;
      if (look) this.turn(a, look, dt);
    } else if (!a.dead && !(a.hold && a.queue.length)) this.setClip(a, a.queue.length ? 'Idle' : this.idleClip(a, now));
    const g = a.grow;
    if (g && now >= g.start) {
      g.from ??= a.root.scale.x;
      const k = this.reduced || g.end <= g.start ? 1 : Math.min(1, (now - g.start) / (g.end - g.start));
      a.root.scale.setScalar(g.from + (g.to - g.from) * k);
      if (k >= 1) a.grow = null;
    }
    if (!this.reduced) a.mixer.update(dt);
  }

  /** 一拍开始：记下实际位置（移动从这里出发，而不是 beat.from），换上对应的动画。 */
  private begin(a: Actor, b: TimedBeat) {
    a.beat = b; a.hold = false; a.fx = a.root.position.x; a.fz = a.root.position.z;
    if (b.act === 'collapse') a.dead = true;
    const [name, speed] = clipFor(b);
    // 留在原地的 move/return（没换地块）不原地踏步
    const still = (b.act === 'move' || b.act === 'return') && b.to && Math.hypot(b.to.x - a.fx, b.to.z - a.fz) < .05;
    // 很短的拍子（例如 1 倍速下 75 毫秒的 strike）用更短的交叉淡入，让动作真正露出来
    this.setClip(a, still ? 'Idle' : name, still ? 1 : speed, Math.min(.2, .4 * (b.end - b.start) / 1000));
  }

  /** 闲置：偶尔换一个闲置动作（不播 Eating）；减少动效时不变。 */
  private idleClip(a: Actor, now: number): string {
    if (this.reduced) return 'Idle';
    const r = random(this.seed, Math.floor(now / IDLE_WINDOW), a.id, 7);
    return r >= .3 ? 'Idle' : a.species === 'wolf' && r < .15 ? 'Idle_2_HeadLow' : 'Idle_2';
  }

  /** 暂停且 1 倍速时：水源附近选中的鹿在手头的动作演完后走到池边，循环吃水。 */
  private planDrinking(now: number, allow: boolean, sources: number[], s: Snapshot) {
    // 减少动效时不演喝水（与导演一致：drinking = 1 倍速且不减少动效）
    if (!allow || this.reduced || !sources.length) { this.stopDrinking(); this.drinkFor = null; return; }
    if (this.drinkFor !== s || this.drinkSources !== sources) {
      this.stopDrinking(); this.drinkFor = s; this.drinkSources = sources; this.drinkPlan = drinkers(s, sources);
    }
    for (const p of this.drinkPlan) {
      const a = this.actors.get(p.id);
      if (!a || a.species !== 'deer' || a.drinking || a.queue.length) continue;
      a.drinking = true;
      const walk = this.reduced ? 0 : Math.hypot(p.to.x - a.root.position.x, p.to.z - a.root.position.z) / DRINK_SPEED * 1000;
      a.queue.push(
        { id: a.id, act: 'move', t0: 0, t1: 0, to: p.to, gait: 'walk', start: now, end: now + walk },
        { id: a.id, act: 'drink', t0: 0, t1: 0, to: p.to, face: p.face, start: now + walk, end: Infinity },
      );
    }
  }

  /** 尸体淡出：克隆材质后把透明度降到 0 并下沉 .3；结束时返回 true。 */
  private fadeOut(c: Actor, now: number): boolean {
    const f = c.fade;
    if (!f || now < f.start) return false;
    if (!f.mats) {
      const clones = new Map<T.Material, T.Material>();
      c.root.traverse(o => {
        if (!(o instanceof T.Mesh)) return;
        const src = o.material as T.Material;
        let m = clones.get(src);
        if (!m) { m = src.clone(); m.transparent = true; clones.set(src, m); }
        o.material = m; o.castShadow = false; // 半透明的尸体不再投下实心影子
      });
      f.mats = [...clones.values()]; f.y = c.root.position.y;
    }
    const k = Math.min(1, (now - f.start) / (f.end - f.start));
    for (const m of f.mats) m.opacity = 1 - k;
    if (!this.reduced) c.root.position.y = f.y - .3 * k;
    return k >= 1;
  }

  update(nowMs: number, dt: number, idle: { allowDrink: boolean; sources: number[]; snapshot: Snapshot }): void {
    this.sources = idle.sources; this.seed = idle.snapshot.seed;
    this.planDrinking(nowMs, idle.allowDrink, idle.sources, idle.snapshot);
    for (const a of this.actors.values()) this.step(a, nowMs, dt);
    let kept = 0;
    for (const c of this.corpses) {
      this.step(c, nowMs, dt);
      if (this.fadeOut(c, nowMs)) this.discard(c); else this.corpses[kept++] = c;
    }
    this.corpses.length = kept;
  }

  animalAt(object: T.Object3D): number | undefined {
    for (let o: T.Object3D | null = object; o; o = o.parent) if (o.userData.animal !== undefined) return o.userData.animal as number;
    return undefined;
  }

  /** 暂停时的喝水优先，其次是最近一轮的动作。 */
  activity(id: number): Activity {
    return this.actors.get(id)?.drinking ? 'drink' : this.acts[id] ?? 'idle';
  }

  objects(): T.Object3D[] {
    return [...this.actors.values()].map(a => a.root);
  }

  dispose(): void {
    for (const a of this.actors.values()) this.discard(a);
    for (const c of this.corpses) this.discard(c);
    this.actors.clear(); this.corpses.length = 0;
    for (const k of Object.values(this.kinds)) { k.materials.forEach(m => m.dispose()); k.materials.clear(); }
  }
}
