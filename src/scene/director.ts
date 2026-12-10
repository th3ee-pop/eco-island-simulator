// 导演（纯计算）：把一轮的模型记录（上一轮快照 + 这一轮快照 + 这一轮的 log）排成画面要演的动作时间表。
// 不依赖 three，也不访问 DOM。时间用一轮的比例表示：0–1，允许延伸到 1.5。
import { distance, random } from '../simulation.ts';
import type { Snapshot, Species } from '../simulation.ts';
import { cellCenter, pondEdge, standSpot } from './layout.ts';
import type { Point } from './layout.ts';

export type Speed = 1 | 2 | 4;
export interface DirectOptions { speed: Speed; reduced: boolean; sources: number[] } // sources = 水源点所在地块 id
export type Act = 'move' | 'graze' | 'browse' | 'drink' | 'lunge' | 'strike' | 'feed' | 'return' | 'startle' | 'collapse' | 'appear';
export type Gait = 'walk' | 'trot' | 'gallop';
// ease：'out' 表示这段移动越走越慢（饿死的动物）；不写就是匀速
export interface Beat { id: number; act: Act; t0: number; t1: number; from?: Point; to?: Point; gait?: Gait; face?: Point; ease?: 'out' }
export interface GrassTween { cell: number; before: number; regrown: number; after: number }
export type TagKind = 'kill' | 'starve' | 'birth';
export interface Tag { cell: number; kind: TagKind; count: number; t: number }
const TAG_LABEL: Record<TagKind, string> = { kill: '捕食', starve: '饿死', birth: '出生' };
/** 纸签文字：同一地块同类多于 1 个时写成「饿死 ×3」，只有 1 个时只写类别。 */
export function tagText(t: Pick<Tag, 'kind' | 'count'>): string {
  return t.count > 1 ? `${TAG_LABEL[t.kind]} ×${t.count}` : TAG_LABEL[t.kind];
}
export interface Death { id: number; species: 'deer' | 'wolf'; at: Point; t: number; cause: 'hunt' | 'starve' }
export type Activity = 'graze' | 'browse' | 'drink' | 'chase' | 'startle' | 'newborn' | 'idle';
export interface RoundScript {
  round: number; durationMs: number;
  beats: Beat[]; grass: GrassTween[]; tags: Tag[]; deaths: Death[];
  activity: Record<number, Activity>; // 本轮结束时仍活着的每只动物
}

const TAU = Math.PI * 2;
// 时间窗边界（设计稿 6.2）。都写成字面量，避免浮点求和带来的误差。
const MOVE_END = .4;
const GRAZE_END = .62;
const DYING = .18; // 倒下的时长
const TAG_T = .8;
const APPEAR: [number, number] = [.85, 1];
const LUNGE_OK: [number, number] = [.62, .7], STRIKE: [number, number] = [.7, .75], PREY_FALL: [number, number] = [.72, .8];
const FEED: [number, number] = [.8, 1.25], RETURN_OK: [number, number] = [1.25, 1.45];
const LUNGE_MISS: [number, number] = [.64, .72], RETURN_MISS: [number, number] = [.72, .8], STARTLE: [number, number] = [.68, .78];
const DRINK_WALK: [number, number] = [.64, .74], DRINK: [number, number] = [.74, .98];
const QUICK_FALL: [number, number] = [.4, .5]; // 4 倍速与减少动效
const WEAK_GAP = .05; // 饿死的动物停下到倒下之间至少隔这么久
// 同一时刻开始的动作按这个顺序排（例如减少动效时移动和倒下都从 .4 开始，移动在前）
const ACT_ORDER: Act[] = ['move', 'graze', 'browse', 'lunge', 'startle', 'strike', 'collapse', 'drink', 'feed', 'return', 'appear'];

const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, z: a.z + b.z });
const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, z: a.z - b.z });
const mul = (a: Point, k: number): Point => ({ x: a.x * k, z: a.z * k });
function unit(v: Point, fallbackAngle: number): Point {
  const l = Math.hypot(v.x, v.z);
  return l > 1e-9 ? { x: v.x / l, z: v.z / l } : { x: Math.cos(fallbackAngle), z: Math.sin(fallbackAngle) };
}

export interface DrinkSpot { id: number; to: Point; face: Point } // to：池边站位；face：池塘中心

/**
 * 谁去喝水（导演和暂停时的待机共用这一条规则）：每个水源点在池塘所在地块及紧邻地块（网格距离 ≤ 1.05）的鹿里
 * 按 random(…, 61) 取最多 3 只，第 k 只站 pondEdge(k)。本轮被扑的鹿、新生幼崽、本轮生了幼崽的父母（幼崽要出现在它身边）不去。
 */
export function drinkersFor(s: Snapshot, sources: number[]): DrinkSpot[] {
  const { seed, round, cells, log } = s;
  const skip = new Set<number>([...log.hunts.map(x => x.deer), ...log.births.map(b => b.child), ...log.births.map(b => b.parent)]);
  const out: DrinkSpot[] = [];
  for (const src of sources) {
    const pond = cells[src];
    if (!pond) continue;
    s.animals
      .filter(a => a.species === 'deer' && !skip.has(a.id))
      .filter(a => distance(cells[a.cell], pond) <= 1.05)
      .sort((a, b) => random(seed, round, a.id, 61) - random(seed, round, b.id, 61) || a.id - b.id)
      .slice(0, 3)
      .forEach((a, k) => { skip.add(a.id); out.push({ id: a.id, to: pondEdge(pond, k), face: cellCenter(pond) }); });
  }
  return out;
}

function plan(prev: Snapshot, next: Snapshot, o: DirectOptions): RoundScript {
  const { seed, round, cells, log } = next;
  const full = o.speed !== 4 && !o.reduced; // 完整演出（1、2 倍速）
  const drinking = o.speed === 1 && !o.reduced;
  const beats: Beat[] = [];
  const beat = (b: Beat) => { beats.push(b); };
  const lastEnd = new Map<number, number>(); // 每只动物最后一个动作的结束时间（不含倒下）
  const touch = (id: number, t1: number) => lastEnd.set(id, Math.max(lastEnd.get(id) ?? 0, t1));

  const species = new Map<number, Species>();
  for (const a of prev.animals) species.set(a.id, a.species);
  for (const a of next.animals) species.set(a.id, a.species);
  // 移动后所在地块：prev 里的每只动物（包括本轮死去的）在 log.moves 里都有一条
  const cellAfter = new Map<number, number>();
  for (const a of next.animals) cellAfter.set(a.id, a.cell);
  for (const m of log.moves) cellAfter.set(m.id, m.to);
  const spot = (id: number) => standSpot(seed, id, cells[cellAfter.get(id)!], o.sources);

  // 移动 [0, .4]；本轮饿死的动物一律慢走、越走越慢（ease 'out'），停下后才倒下
  const hunters = new Set(log.hunts.map(x => x.wolf)), starving = new Set(log.starved);
  for (const m of log.moves) {
    const sp = species.get(m.id), weak = starving.has(m.id);
    const gait: Gait = sp === 'wolf' && hunters.has(m.id) && !weak ? 'trot' : 'walk';
    // 4 倍速时倒下从 .4 开始：饿死的动物提前到 .35 停下；减少动效时移动照旧是零长度
    const t1 = weak && !full && !o.reduced ? QUICK_FALL[0] - WEAK_GAP : MOVE_END, t0 = o.reduced ? t1 : 0;
    beat({ id: m.id, act: 'move', t0, t1, from: standSpot(prev.seed, m.id, prev.cells[m.from], o.sources), to: standSpot(seed, m.id, cells[m.to], o.sources), gait, ...(weak && !o.reduced ? { ease: 'out' as const } : {}) });
    touch(m.id, t1);
  }

  // 草量过渡
  const eaten = new Array<number>(cells.length).fill(0);
  for (const g of log.grazed) eaten[g.cell] += g.amount;
  const grass: GrassTween[] = cells.map((c, i) => ({ cell: c.id, before: prev.cells[i].grass, regrown: c.grass + eaten[i], after: c.grass }));

  // 吃草 [.4, .62]：灌木够高时一部分改为啃灌木
  const activity: Record<number, Activity> = {};
  const feeding = new Map<number, 'graze' | 'browse'>();
  for (const g of log.grazed) {
    const act = grass[g.cell].regrown >= .6 && random(seed, round, g.deer, 62) < .35 ? 'browse' : 'graze';
    feeding.set(g.deer, act);
    if (full) {
      const p = spot(g.deer);
      beat({ id: g.deer, act, t0: MOVE_END, t1: GRAZE_END, from: p, to: p });
      touch(g.deer, GRAZE_END);
    }
  }

  // 捕猎 [.62, .85]
  const deaths: Death[] = [];
  const killed = new Set(log.hunts.filter(x => x.success).map(x => x.deer));
  const startled = new Set<number>();
  const fall = (id: number, at: Point, t: [number, number], cause: Death['cause']) => {
    beat({ id, act: 'collapse', t0: t[0], t1: t[1], from: at, to: at });
    deaths.push({ id, species: species.get(id)!, at, t: t[0], cause });
  };
  for (const x of log.hunts) {
    const wolf = spot(x.wolf), prey = standSpot(seed, x.deer, cells[x.deerCell], o.sources);
    const towardWolf = unit(sub(wolf, prey), random(seed, round, x.wolf, 63) * TAU);
    if (x.success) {
      if (full) {
        // 狼已贴着猎物（不到 .6）时原地扑，不往后退
        const reach = distance(wolf, prey) <= .6 ? wolf : add(prey, mul(towardWolf, .6));
        beat({ id: x.wolf, act: 'lunge', t0: LUNGE_OK[0], t1: LUNGE_OK[1], from: wolf, to: reach, gait: 'gallop', face: prey });
        beat({ id: x.wolf, act: 'strike', t0: STRIKE[0], t1: STRIKE[1], from: reach, to: reach, face: prey });
        beat({ id: x.wolf, act: 'feed', t0: FEED[0], t1: FEED[1], from: reach, to: reach, face: prey });
        beat({ id: x.wolf, act: 'return', t0: RETURN_OK[0], t1: RETURN_OK[1], from: reach, to: wolf, gait: 'walk' });
        touch(x.wolf, RETURN_OK[1]);
        fall(x.deer, prey, PREY_FALL, 'hunt');
      } else fall(x.deer, prey, QUICK_FALL, 'hunt');
    } else {
      if (full) {
        const stop = add(wolf, mul(sub(prey, wolf), .35));
        beat({ id: x.wolf, act: 'lunge', t0: LUNGE_MISS[0], t1: LUNGE_MISS[1], from: wolf, to: stop, gait: 'trot', face: prey });
        beat({ id: x.wolf, act: 'return', t0: RETURN_MISS[0], t1: RETURN_MISS[1], from: stop, to: wolf, gait: 'walk' });
        touch(x.wolf, RETURN_MISS[1]);
      }
      // 同一只鹿一轮只惊跳一次（方向取第一只扑空的狼），被捕食的鹿不惊跳
      if (!killed.has(x.deer) && !startled.has(x.deer)) {
        startled.add(x.deer);
        if (full) {
          const away = mul(towardWolf, -1);
          beat({ id: x.deer, act: 'startle', t0: STARTLE[0], t1: STARTLE[1], from: prey, to: add(prey, mul(away, .8)), face: wolf });
          touch(x.deer, STARTLE[1]);
        }
      }
    }
  }

  // 饿死：在自己最后一个动作结束后（不早于 .62）倒下
  for (const id of log.starved) {
    const t0 = full ? Math.max(GRAZE_END, lastEnd.get(id) ?? 0) : QUICK_FALL[0];
    fall(id, spot(id), full ? [t0, Math.round((t0 + DYING) * 1000) / 1000] : QUICK_FALL, 'starve');
  }

  // 喝水（仅 1 倍速、不减少动效）：每个水源点取最多 3 只，规则见 drinkersFor
  const drinkers = new Set<number>(), newborn = new Set(log.births.map(b => b.child));
  if (drinking) {
    for (const d of drinkersFor(next, o.sources)) {
      drinkers.add(d.id);
      beat({ id: d.id, act: 'move', t0: DRINK_WALK[0], t1: DRINK_WALK[1], from: spot(d.id), to: d.to, gait: 'walk' });
      beat({ id: d.id, act: 'drink', t0: DRINK[0], t1: DRINK[1], from: d.to, to: d.to, face: d.face });
    }
  }

  // 收尾：新生幼崽出现在父母身边
  const tagCount = new Map<string, Tag>();
  const tag = (cell: number, kind: TagKind) => {
    const key = `${cell}:${kind}`, t = tagCount.get(key);
    if (t) t.count++; else tagCount.set(key, { cell, kind, count: 1, t: TAG_T });
  };
  for (const b of log.births) {
    const a = random(seed, round, b.child, 64) * TAU;
    const p = add(spot(b.parent), { x: .5 * Math.cos(a), z: .5 * Math.sin(a) });
    beat({ id: b.child, act: 'appear', t0: APPEAR[0], t1: APPEAR[1], from: p, to: p });
    tag(cellAfter.get(b.parent)!, 'birth');
  }
  for (const x of log.hunts) if (x.success) tag(x.deerCell, 'kill');
  for (const id of log.starved) tag(cellAfter.get(id)!, 'starve');

  // 动作标签：喝水 > 追捕 > 受惊 > 新生 > 吃草/啃灌木（鹿）> 休息
  for (const a of next.animals) {
    activity[a.id] = drinkers.has(a.id) ? 'drink'
      : hunters.has(a.id) ? 'chase'
      : startled.has(a.id) ? 'startle'
      : newborn.has(a.id) || a.born === next.round ? 'newborn'
      : feeding.get(a.id) ?? 'idle';
  }

  const order = (b: Beat) => ACT_ORDER.indexOf(b.act);
  beats.sort((a, b) => a.t0 - b.t0 || a.id - b.id || order(a) - order(b));
  deaths.sort((a, b) => a.t - b.t || a.id - b.id);
  const kinds: TagKind[] = ['kill', 'starve', 'birth'];
  const tags = [...tagCount.values()].sort((a, b) => a.cell - b.cell || kinds.indexOf(a.kind) - kinds.indexOf(b.kind));
  return { round: next.round, durationMs: 1500 / o.speed, beats, grass, tags, deaths, activity };
}

export function directRound(prev: Snapshot, next: Snapshot, o: DirectOptions): RoundScript {
  return plan(prev, next, o);
}

export function stillFrame(prev: Snapshot | null, next: Snapshot, o: DirectOptions): RoundScript {
  const grass = next.cells.map(c => ({ cell: c.id, before: c.grass, regrown: c.grass, after: c.grass }));
  if (!prev) {
    const activity: Record<number, Activity> = {};
    for (const a of next.animals) activity[a.id] = a.born === next.round ? 'newborn' : 'idle';
    return { round: next.round, durationMs: 1500 / o.speed, beats: [], grass, tags: [], deaths: [], activity };
  }
  const script = plan(prev, next, o);
  return { ...script, beats: [], grass };
}

/**
 * 天气过渡的时间窗 [开始, 结束]（毫秒，与 start 同一时钟）：只有刚开演的一轮、且天气变了或上一段过渡还没走完（prevEnd > start）时，
 * 才在这一轮的 .85–1 段过渡；否则返回 null（天气没变就不动，切镜直接到位）。
 */
export function weatherWindow(played: { start: number; durationMs: number } | null, from: Snapshot['weather'], to: Snapshot['weather'], prevEnd: number): [number, number] | null {
  if (!played || (from === to && prevEnd <= played.start)) return null;
  return [played.start + .85 * played.durationMs, played.start + played.durationMs];
}

export function shouldAnimate(lastShown: Snapshot | null, previous: Snapshot | null, next: Snapshot): boolean {
  return previous !== null && lastShown === previous && next.round === previous.round + 1;
}

export function juvenileScale(born: number | undefined, round: number): number {
  return born === undefined ? 1 : .5 + .5 * Math.min(1, (round - born) / 5);
}

/** 排进时钟的一拍：start/end 为绝对毫秒。 */
export interface TimedBeat extends Beat { start: number; end: number }

/**
 * 把一轮的动作排到绝对时间上：所有动物共用一个时钟（start = nowMs + t0·时长）。
 * 唯一例外：某只动物的 move 若早于它的 busyUntil（上一轮的动作还没演完），改为从 busyUntil 开始。
 * 返回后把本轮有动作的动物的 busyUntil 更新为它最后一个动作的结束时间。
 */
export function schedule(script: RoundScript, nowMs: number, busyUntil: Map<number, number>): TimedBeat[] {
  const d = script.durationMs, last = new Map<number, number>();
  const out = script.beats.map((b): TimedBeat => {
    let start = nowMs + b.t0 * d, end = nowMs + b.t1 * d;
    const busy = busyUntil.get(b.id);
    if (b.act === 'move' && busy !== undefined && start < busy) { start = busy; end = Math.max(end, busy + .1 * d); }
    last.set(b.id, Math.max(last.get(b.id) ?? -Infinity, end));
    return { ...b, start, end };
  });
  for (const [id, end] of last) busyUntil.set(id, end);
  return out;
}

/** 某地块在一轮中 t（0–1）时刻的草量：先被吃（.4–.62），收尾时再长回（.85–1）；quick 时只在收尾段过渡。 */
export function grassAt(g: GrassTween, t: number, quick: boolean): number {
  if (t >= 1) return g.after;
  if (t <= (quick ? APPEAR[0] : MOVE_END)) return g.before;
  const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
  if (quick) return lerp(g.before, g.after, (t - APPEAR[0]) / (1 - APPEAR[0]));
  const low = Math.max(0, g.before - (g.regrown - g.after));
  if (t < GRAZE_END) return lerp(g.before, low, (t - MOVE_END) / (GRAZE_END - MOVE_END));
  if (t <= APPEAR[0]) return low;
  return lerp(low, g.after, (t - APPEAR[0]) / (1 - APPEAR[0]));
}
