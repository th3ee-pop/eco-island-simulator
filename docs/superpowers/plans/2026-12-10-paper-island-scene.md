# 纸艺生态岛场景重做 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 `src/Island.tsx` 的低多边形场景换成纸艺世界 + 立体动物 + 着色器海水，并让模型算出的每件事（移动、吃草、捕猎、饿死、出生、植被枯荣）都按真实记录演出来，模型结果一个数都不变。

**Architecture:** 模型 `advance()` 每轮多产出一份结构化 `RoundLog`（只记录，不改随机数顺序）。纯计算模块（布局、植被规则、导演）把"上一轮 + 这一轮 + 记录"变成带时间的动作脚本，可在 node 下测试。three.js 模块（地形与海、布景、植被、动物、纸签）只消费这些脚本；`Island.tsx` 变成接线的外壳。

**Tech Stack:** Vite 8、React 19、TypeScript 7、three ^0.186（含 `three/addons` 的 OrbitControls、GLTFLoader、SkeletonUtils、CSS2DRenderer）、node:test（`node --experimental-strip-types`）。

**Spec:** `docs/superpowers/specs/2026-12-10-paper-island-scene-design.md`（含布局示意图 `2026-12-10-island-map.svg`）。执行者两份都要读。

## Global Constraints

- 离线：运行时不从网络加载任何东西；所有素材放在 `public/` 下，用 `import.meta.env.BASE_URL` 拼路径。
- 不新增 npm 依赖，不升级 three（保持 ^0.186）。
- 模型规则和数值不改：任务 1 的基准测试在每个任务结束时都必须通过。
- 地块仍是 45 个，编号、相邻关系、工具影响范围（网格距离 ≤ 1.5）不变；画面间距 `CELL_SPACING = 4.2`。
- 一轮时长 `1500 / speed` 毫秒，`speed ∈ {1, 2, 4}`。
- 尊重 `prefers-reduced-motion: reduce`。
- 纯计算模块（`src/scene/layout.ts`、`flora.ts`、`director.ts`、`quality.ts`）不得 import three 或访问 DOM；import 模型时写带扩展名的路径 `'../simulation.ts'`，以便 node 测试直接运行。
- `spike/` 是一次性小样：不提交、不 import。可以只读参考 `/Users/chensirui/Desktop/eco-island-simulator/spike/spike.ts`（海水着色器 `WATER_FRAG`/`WVERT` 在第 78–106 行、天空 `daySky` 在第 108–111 行、纸板 `slab`/`card` 在第 150–158 行、动物纸色 `PAPER_COLORS`/`WOLF_COLORS` 在第 200–201 行）和 `spike/art.ts`（卡片 SVG 与 PNG 覆盖的做法），但要按本计划的模块重写。
- 界面文案（逐字使用）：
  - 纸签：`捕食`、`饿死`、`出生`；同一地块同类多于 1 个时写成 `饿死 ×3` 这种形式。
  - 点击动物：`{鹿|狼} #{id+1} · 能量 {energy.toFixed(1)} · 位于地块 {cell+1} · {动作}`；能量 < 1.5 时追加 ` · 能量不足`；动作为喝水时再追加 ` · 喝水只是画面表现，不影响实验结果`。
  - 动作：吃草 `正在吃草`、啃灌木 `正在啃灌木`、喝水 `正在喝水`、追捕 `正在追捕`、受惊 `刚刚受惊逃开`、出生 `刚出生`、其他 `在休息`。
  - 点击地块：保持现在的 `地块 {id+1} · 草地覆盖 {百分比}%{ · 水源覆盖区}`。
- 测试命令（任务 3 起）：`npm test` = `node --experimental-strip-types --test src/*.test.ts src/scene/*.test.ts`。
- 在现有仓库目录里直接执行，不要新建 worktree：设计稿、计划和 `.claude/launch.json` 目前都是未跟踪文件，worktree 里没有它们。
- 在分支 `feat/paper-island`（从 `main` 切出）上工作，每个任务结束提交一次；提交信息末尾加 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`。

## Review Focus

1. 同一轮里先吃草、后被捕食或饿死的鹿：吃草动作不能丢，并且排在倒下之前。→ 任务 4 `死去的鹿本轮也演吃草`
2. 狼抓的是相邻地块的鹿：扑击终点是那只鹿的位置，不是狼自己的地块。→ 任务 4 `跨地块扑向真正的目标`
3. 回看时在原岛和方案之间切换、轮次相同或相邻：动物编号重叠，不能误当成"前进一格"去演。→ 任务 4 `只有同一条历史前进一格才演`
4. 大批死亡的轮次（种子 731 鹿群过多第 9 轮饿死 9 只）：纸签按地块合并，合计数仍等于记录。→ 任务 4 `大批饿死时纸签合并且总数不变`
5. 动物全部灭绝后的轮次：导演返回空动作，植被照常过渡，不报错。→ 任务 4 `没有动物时只演植被`

---

### Task 1: 模型结果基准

**Files:**
- Create: `scripts/golden.ts`
- Create: `src/golden.json`（由脚本生成）
- Create: `src/golden.test.ts`

**Interfaces:**
- Produces: `scripts/golden.ts` 导出 `CASES` 和 `fingerprint(s: Snapshot): string`；`src/golden.json` 格式为 `Record<案例名, string[]>`，每个案例 25 个（第 0–24 轮）指纹。

- [ ] **Step 1: 切分支**

Run: `git switch main && git switch -c feat/paper-island`
Expected: `Switched to a new branch 'feat/paper-island'`。`docs/`、`spike/`、`.claude/` 作为未跟踪文件跟着走；不要 add `spike/` 和 `.claude/`。

- [ ] **Step 2: 写 `scripts/golden.ts`**

`fingerprint(s)`：对下面这个对象 `JSON.stringify` 后取 `node:crypto` sha256 十六进制前 16 位。**只含这些字段**，所以之后加的 `log`、`born` 不影响指纹：

```ts
{round:s.round, weather:s.weather, nextId:s.nextId, events:s.events,
 cells:s.cells.map(c=>[c.id,c.grass,c.water]),
 animals:s.animals.map(a=>[a.id,a.species,a.cell,a.energy,a.age])}
```

`CASES`（预算 6、最多 3 项，四种工具放不进一个方案，所以拆成两个方案）：

```ts
export const CASES = {
  'drought-731': [731,'drought',[]],
  'crowding-731': [731,'crowding',[]],
  'drought-731-plant-water': [731,'drought',[{tool:'plant',cell:5},{tool:'water',cell:20}]],
  'crowding-731-deer-wolf': [731,'crowding',[{tool:'deer',cell:12},{tool:'wolf',cell:30}]],
  'drought-12': [12,'drought',[]],
  'crowding-507': [507,'crowding',[]],
} as const;
```

作为主程序运行时（用 `import.meta.url` 与 `process.argv[1]` 判断），把每个案例 `simulate(...).map(fingerprint)` 写入 `src/golden.json`（2 空格缩进）。

- [ ] **Step 3: 生成基准**

Run: `node --experimental-strip-types scripts/golden.ts && node -e "const g=require('./src/golden.json');console.log(Object.keys(g).length, g['drought-731'].length)"`
Expected: `6 25`

任务 2 起**禁止再运行这个脚本**：基准只能在改模型之前生成一次，事后重新生成会让这条测试形同虚设。

- [ ] **Step 4: 写测试 `src/golden.test.ts`**

```ts
test('模型结果与基准逐轮一致', () => {
  const golden = JSON.parse(readFileSync(new URL('./golden.json', import.meta.url), 'utf8'));
  for (const [name, [seed, sc, acts]] of Object.entries(CASES))
    assert.deepEqual(simulate(seed, sc, [...acts]).map(fingerprint), golden[name], name);
});
```

- [ ] **Step 5: 运行全部测试**

Run: `npm test`
Expected: 8 项通过，0 失败。

- [ ] **Step 6: 提交**

```bash
git add scripts/golden.ts src/golden.json src/golden.test.ts docs/superpowers
git commit -m "test: 记录模型逐轮结果基准"
```

---

### Task 2: 模型每轮的事件记录

**Files:**
- Modify: `src/simulation.ts`（类型、`createWorld`、`applyPlan`、`advance`）
- Create: `src/log.test.ts`

**Interfaces:**
- Produces（从 `src/simulation.ts` 导出）：

```ts
export interface RoundLog {
  moves: {id:number; from:number; to:number}[];          // 本轮行动的每只动物（全部鹿和狼）
  grazed: {deer:number; cell:number; amount:number}[];   // amount = 本轮吃掉的 food
  hunts: {wolf:number; deer:number; wolfCell:number; deerCell:number; success:boolean}[]; // 每次判定都记
  starved: number[];                                     // 鹿和狼
  births: {parent:number; child:number}[];
}
export function emptyLog(): RoundLog;
// Snapshot 增加 log: RoundLog；Animal 增加可选 born?: number（只有岛上出生的个体有，值为出生轮次）
```

- [ ] **Step 1: 写失败的测试 `src/log.test.ts`**

```ts
test('事件记录与数量变化一致', () => {
  for (const sc of ['drought','crowding'] as Scenario[]) for (let seed=10; seed<25; seed++) {
    const h = simulate(seed, sc, [{tool:'water',cell:20},{tool:'plant',cell:5}]);
    assert.deepEqual(h[0].log, emptyLog());
    for (let r=1; r<h.length; r++) {
      const prev=h[r-1], next=h[r], log=next.log;
      const killed = log.hunts.filter(x=>x.success).map(x=>x.deer);
      const expected = new Set(prev.animals.map(a=>a.id));
      for (const id of [...killed, ...log.starved]) assert.ok(expected.delete(id));
      for (const b of log.births) expected.add(b.child);
      assert.deepEqual(new Set(next.animals.map(a=>a.id)), expected);
      assert.equal(log.moves.length, prev.animals.length);
      assert.equal(log.grazed.length, prev.animals.filter(a=>a.species==='deer').length);
      const said = next.events.join('').match(/本轮发生 (\d+) 次捕食/);
      assert.equal(killed.length, said ? +said[1] : 0);
      for (const b of log.births) assert.equal(next.animals.find(a=>a.id===b.child)!.born, r);
    }
  }
});
test('默认旱季原岛 24 轮共 13 次捕食得手', () => {
  assert.equal(simulate(731,'drought').flatMap(s=>s.log.hunts).filter(x=>x.success).length, 13);
});
test('开局和投放的动物没有出生轮次', () => {
  const s = applyPlan(createWorld(), [{tool:'deer',cell:3}]);
  assert.ok(s.animals.every(a=>a.born===undefined));
  assert.deepEqual(s.log, emptyLog());
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `npm test`
Expected: FAIL，`emptyLog` 不存在。

- [ ] **Step 3: 在 `src/simulation.ts` 里加记录**

只在现有语句旁追加 `push`，**不改变任何 `random()` 的调用次数、顺序和参数**：
- `createWorld`、`applyPlan` 返回的快照带 `log: emptyLog()`；`advance` 在 `structuredClone` 后立刻 `s.log = emptyLog()`。
- 鹿：赋值 `a.cell` 前记下 `from`，之后 push `moves` 和 `grazed`（`amount` 用 `food`）。
- 狼：同样 push `moves`。原代码 `target && random(...)<.14` 只在 `target` 存在时调用 `random`；改写为 `if (target) { const ok = random(s.seed,s.round,a.id,81) < .14; log.hunts.push({...,success:ok}); if (ok) {原有三条语句} }`，调用次数不变。
- 两处饿死 push `starved`；出生给新动物加 `born: s.round` 并 push `births`。

- [ ] **Step 4: 运行全部测试和类型检查**

Run: `npm test && npm run typecheck`
Expected: 全部通过（含 `模型结果与基准逐轮一致`），typecheck 无输出。

- [ ] **Step 5: 提交**

```bash
git add src/simulation.ts src/log.test.ts
git commit -m "feat: 模型每轮输出结构化事件记录，结果不变"
```

---
### Task 3: 布局模块（纯计算）

**Files:**
- Create: `src/scene/layout.ts`
- Create: `src/scene/layout.test.ts`
- Modify: `package.json`（`test` 脚本加上 `src/scene/*.test.ts`）

**Interfaces:**
- Consumes: `Cell`、`Tool`、`distance`、`random`（`'../simulation.ts'`）。
- Produces（全部从 `src/scene/layout.ts` 导出，坐标是世界坐标 x/z，海平面 y = 0）：

```ts
export interface Point { x:number; z:number }
export const CELL_SPACING = 4.2;
export function cellCenter(c: Pick<Cell,'x'|'z'>): Point;
export function landOutline(k?: number): Point[];             // 主岛海岸线多边形，k 为缩放（默认 1）
export function inside(p: Point, poly: Point[]): boolean;
export type LayerName = 'sand'|'meadow'|'hill1'|'hill2'|'hill3'|'highland';
export interface Layer { name: LayerName; outline: Point[]; top: number }
export function terrainLayers(): Layer[];                      // 从下到上
export function groundHeight(p: Point): number;                // 所在最高一层的 top；海上为 0
export const ISLETS: {center:Point; r:number}[];
export const REEFS: Point[];
export const CAMP: {tent:Point; fire:Point; pierFrom:Point; pierTo:Point; canoe:Point};
export function shoreDistanceField(size:number, extent:number): Float32Array; // size×size，覆盖 [-extent,extent]²，值为到最近陆地（主岛或小岛）的距离，陆地上为 0
export type PropKind = 'pine'|'oak'|'birch'|'palm'|'rock'|'rockSmall'|'mushroom'|'log'|'stump';
export interface Placement { kind:PropKind; p:Point; scale:number; rot:number }
export function scatter(): Placement[];                         // 确定性的布景散布
export function animalSpot(seed:number, id:number, cell:Pick<Cell,'id'|'x'|'z'>): Point;
export function pondEdge(cell:Pick<Cell,'x'|'z'>, k:number): Point;  // 池边第 k 个饮水点
export function toolFootprint(cells:Cell[], center:number, tool:Tool): number[];
```

参考值（与已确认的示意图一致，可微调但测试必须通过）：
- 地块偏移：`cellCenter` = `warp(x*4.2, z*4.2)`，`warp(x,z) = (x + 1.3*sin(z*.16+.6) + .8*sin(x*.11+z*.07+2.0), z + 1.3*sin(x*.14+1.9) + .8*cos(z*.12-x*.05))`。
- 海岸线：`r(θ) = 20.5*k*(1 + .06 sin(2θ+.7) + .05 sin(3θ+1.1) + .035 sin(5θ+2.5) + .02 sin 8θ)`，240 个点，再经过同一个 `warp`。
- 层高：sand `.35`（k=1.03 的轮廓），meadow `.7`（k=.92），山丘三层以 (-8,-7) 为中心半径 7.2 / 4.6 / 2.3、top `1.2 / 1.7 / 2.2`，高地以 (9,6.5) 为中心半径 4.2、top `1.15`；山丘轮廓为带 `.12 sin 3θ + .08 sin 5θ` 起伏的圆。
- `ISLETS`：(26,-17) r 3.2、(-27,12) r 2.6、(8,27) r 2.2。`REEFS`：(29,3)、(30.5,5)、(-20,-24)、(-22,-25.5)、(-4,-28)。
- `CAMP.tent` 在 `warp(-12.5,13.5)`，篝火在帐篷右侧约 2.3，栈桥从沙滩伸向西南海面约 5.5 长，独木舟停在栈桥末端旁。
- `scatter()`：用 `random(5, kind序号, i)` 生成；树 60–80 棵、石头 15–25、蘑菇/倒木/树桩共 10–15；棕榈和白桦只放在离海岸线 3 以内。
- `animalSpot`：中心 + 半径 ≤ 1.3 的偏移，角度和半径分别来自 `random(seed, cell.id, id, 3)` 和 `random(seed, cell.id, id, 4)`。同一只动物停在同一地块时位置不变。
- `pondEdge`：池塘半径 1.55，饮水点在半径 1.9、角度 `k * 2π/3 + .4` 处。
- `toolFootprint`：plant / water 返回网格距离 ≤ 1.5 的全部地块 id；deer / wolf 只返回 `[center]`。

- [ ] **Step 1: 改 `package.json` 的 test 脚本**

`"test": "node --experimental-strip-types --test src/*.test.ts src/scene/*.test.ts"`

- [ ] **Step 2: 写失败的测试 `src/scene/layout.test.ts`**

```ts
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
```

- [ ] **Step 3: 运行，确认失败**

Run: `npm test`
Expected: FAIL，找不到 `./layout.ts`。

- [ ] **Step 4: 实现 `src/scene/layout.ts`**

`shoreDistanceField` 用暴力法即可：每个格点对主岛与小岛轮廓点取最小距离，点在多边形内则为 0（64×64 的测试应在 1 秒内完成；运行时用 256×256、extent 120，在启动时算一次）。

- [ ] **Step 5: 运行全部测试**

Run: `npm test`
Expected: 全部通过。

- [ ] **Step 6: 提交**

```bash
git add package.json src/scene/layout.ts src/scene/layout.test.ts
git commit -m "feat: 新岛布局、地形层、布景散布与工具范围（纯计算）"
```

---

### Task 4: 导演（纯计算）

**Files:**
- Create: `src/scene/director.ts`
- Create: `src/scene/director.test.ts`

**Interfaces:**
- Consumes: `Snapshot`、`RoundLog`、`random`（任务 2）；`Point`、`animalSpot`、`cellCenter`、`pondEdge`、`distance`（任务 3）。
- Produces（从 `src/scene/director.ts` 导出）：

```ts
export type Speed = 1|2|4;
export interface DirectOptions { speed:Speed; reduced:boolean; sources:number[] }  // sources = 水源点所在地块 id
export type Act = 'move'|'graze'|'browse'|'drink'|'lunge'|'strike'|'feed'|'return'|'startle'|'collapse'|'appear';
export type Gait = 'walk'|'trot'|'gallop';
export interface Beat { id:number; act:Act; t0:number; t1:number; from?:Point; to?:Point; gait?:Gait; face?:Point }
export interface GrassTween { cell:number; before:number; regrown:number; after:number }
export type TagKind = 'kill'|'starve'|'birth';
export interface Tag { cell:number; kind:TagKind; count:number; t:number }
export interface Death { id:number; species:'deer'|'wolf'; at:Point; t:number; cause:'hunt'|'starve' }
export type Activity = 'graze'|'browse'|'drink'|'chase'|'startle'|'newborn'|'idle';
export interface RoundScript {
  round:number; durationMs:number;
  beats:Beat[]; grass:GrassTween[]; tags:Tag[]; deaths:Death[];
  activity:Record<number, Activity>;          // 本轮结束时仍活着的每只动物
}
export function directRound(prev:Snapshot, next:Snapshot, o:DirectOptions): RoundScript;
export function stillFrame(prev:Snapshot|null, next:Snapshot, o:DirectOptions): RoundScript;
export function shouldAnimate(lastShown:Snapshot|null, previous:Snapshot|null, next:Snapshot): boolean;
export function juvenileScale(born:number|undefined, round:number): number;
```

时间用一轮的比例表示（`t` 为 0–1，允许延伸到 1.5），对应设计稿 6.2：
- 移动 `[0, .4]`：每条 `log.moves` 一个 `move`，`from`/`to` 为两端地块的 `animalSpot`；鹿 `walk`，本轮有 `hunts` 记录的狼 `trot`，其余狼 `walk`。
- 吃草 `[.4, .62]`：每条 `log.grazed` 一个 `graze`；若 `regrown ≥ .6` 且 `random(seed, round, id, 62) < .35` 改为 `browse`。
- 捕猎 `[.62, .85]`：得手 = 狼 `lunge` `.62–.7`（`to` 为离猎物 .6 处，`gait:'gallop'`）、`strike` `.7–.75`、猎物 `collapse` `.72–.8`、狼 `feed` `.8–1.25`、狼 `return` `1.25–1.45`；未得手 = 狼 `lunge` `.64–.72` 只走到 35% 处再 `return` `.72–.8`，猎物 `startle` `.68–.78`（朝背离狼的方向跳开 .8），同一只鹿一轮只惊跳一次，被捕食的鹿不惊跳。
- 饿死：`collapse` `.62–.8`。
- 喝水（仅 `speed === 1`）：每个水源点，从落脚在该地块或网格距离 ≤ 1.05 地块的鹿里，排除本轮被扑的、死去的，排除本轮出生的（出生当轮不行动），按 `random(seed, round, id, 61)` 排序取前 3 只：`move` 到 `pondEdge(源, k)` `.64–.74`，`drink` `.74–.98`。
- 收尾 `[.85, 1]`：每条 `births` 一个 `appear`（在父母的落脚点旁 .5）；纸签 `t = .8`。
- `grass`：每块地 `before = prev 草量`，`after = next 草量`，`regrown = after + 本格 grazed 之和`。
- `speed === 4`：去掉 `graze`/`browse`/`drink`/`lunge`/`strike`/`feed`/`return`/`startle`，死亡改为 `collapse` `.4–.5`，纸签和 `grass` 保留。
- `reduced === true`：同 4 倍速的取舍，且所有 `move` 的 `t0 = t1 = .4`（瞬移）。
- `durationMs = 1500 / speed`。
- `tags`：按 (cell, kind) 合并计数；kill 的 cell 取 `deerCell`，birth 取父母所在地块。
- `stillFrame`：`beats` 为空，`tags`、`deaths`、`activity` 与 `directRound` 相同（`prev` 为 null 时三者为空）。
- `shouldAnimate`：`previous !== null && lastShown === previous && next.round === previous.round + 1`（按对象身份判断，不比内容）。
- `juvenileScale`：`born === undefined` 返回 1；否则 `.5 + .5 * min(1, (round - born) / 5)`。

- [ ] **Step 1: 写失败的测试 `src/scene/director.test.ts`**

辅助：`const run = (h: Snapshot[], o = {speed:1 as Speed, reduced:false, sources:[] as number[]}) => h.slice(1).map((s,i) => directRound(h[i], s, o));`

```ts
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
```

- [ ] **Step 2: 运行，确认失败**

Run: `npm test`
Expected: FAIL，找不到 `./director.ts`。

- [ ] **Step 3: 实现 `src/scene/director.ts`**

`activity` 规则：喝水的鹿 `drink`；扑过鹿的狼 `chase`；惊跳的鹿 `startle`；本轮出生 `newborn`；其他鹿取 `graze`/`browse`；其他狼 `idle`。

- [ ] **Step 4: 运行全部测试**

Run: `npm test`
Expected: 全部通过。

- [ ] **Step 5: 提交**

```bash
git add src/scene/director.ts src/scene/director.test.ts
git commit -m "feat: 导演把每轮记录排成动作时间表（纯计算）"
```

---
### Task 5: 新场景骨架（地形、海、镜头、拾取、池塘、基础动物）

本任务结束时应用功能与现在持平：能看到新岛和海、两种镜头、点击地块和动物、放置工具，动物按轮次走到新位置（还没有导演的动作）。

**Files:**
- Create: `src/scene/terrain.ts`、`src/scene/actors.ts`
- Modify: `src/Island.tsx`（重写为外壳）、`src/main.tsx`（传新 props）

**Interfaces:**
- Consumes: 任务 3 的布局函数；任务 4 的 `RoundScript`、`directRound`、`stillFrame`、`shouldAnimate`、`juvenileScale`、`Activity`。
- Produces：

```ts
// src/Island.tsx
export interface IslandProps {
  snapshot: Snapshot; previous: Snapshot|null; sources: number[];
  speed: 1|2|4; playing: boolean;
  tool: Tool|null; planning: boolean; view: number;
  onCell: (id:number)=>void; onInspect: (text:string)=>void;
}
// src/scene/terrain.ts
export function paperFibre(): T.CanvasTexture;
export function buildSky(scene: T.Scene): void;                       // 天空渐变背景 + Fog('#cdeae6', 60, 170)
export function buildTerrain(fibre: T.Texture): { group:T.Group; cellDiscs:T.Mesh[] };  // cellDiscs[i].userData.cell = i
export function buildSea(camera: T.Camera): { mesh:T.Mesh; update(t:number):void; setSimple(on:boolean):void };
export function buildPonds(): { group:T.Group; set(sources:number[], cells:Cell[]):void; update(t:number):void };
// src/scene/actors.ts
export class Actors {
  constructor(scene:T.Scene, templates:{deer:GLTF; wolf:GLTF}, reduced:boolean);
  jump(script:RoundScript, next:Snapshot, nowMs:number): void;      // 直接摆到这一轮的结束状态
  play(script:RoundScript, prev:Snapshot, next:Snapshot, nowMs:number): void; // 本任务先等同于 jump，任务 7 实现
  update(nowMs:number, dt:number, idle:{allowDrink:boolean; sources:number[]; snapshot:Snapshot}): void;
  animalAt(object:T.Object3D): number|undefined;
  activity(id:number): Activity;
  objects(): T.Object3D[];                                          // 供拾取
  dispose(): void;
}
```

- [ ] **Step 1: `main.tsx` 改为传上一轮与水源点**

用下面的逻辑替换现在的 `const snapshot=...`：

```ts
const hist = s.phase==='results' ? (replay==='baseline'?baseline:trial) : s.phase==='baseline' ? baseline : trial;
const idx = s.phase==='results' ? replayRound : s.phase==='plan' ? 0 : s.round;
const snapshot = hist[idx], previous = idx>0 ? hist[idx-1] : null;
const sources = hist===trial ? s.actions.filter(a=>a.tool==='water').map(a=>a.cell) : [];
```

并给 `<Island>` 加上 `previous={previous} sources={sources} speed={speed as 1|2|4} playing={playing}`。

- [ ] **Step 2: 写 `terrain.ts`**

- 纸板层：对 `terrainLayers()` 每层挤出一块平板（底面到 `top`），顶面用 `MeshLambertMaterial` + `paperFibre()` 贴图，侧面奶白 `#f7f0de`；颜色 sand `#efdcb2`、meadow `#c3d79a`、山丘 `#b2cd89`/`#a2c27b`/`#94b76f`、高地 `#b2cd89`。小岛同样做两层（沙、草）。礁石是灰色扁平纸板。
- 海：`PlaneGeometry(600,600)` + 参考小样的 `WATER_FRAG`，但把解析的 `shoreR` 换成采样一张由 `shoreDistanceField(256, 120)` 生成的 `DataTexture`（`RedFormat`、`FloatType`、线性过滤）。海床 `CircleGeometry(70)`、`#cfc08f`、y = -1.1。`setSimple(true)` 切换到纯色 `MeshLambertMaterial('#5fb3c0')`。
- 地块圆片：每块一个 `CircleGeometry(1.9, 6)`，放在 `groundHeight + .02`，`material.transparent=true, opacity=0`（只用于拾取和高亮）。
- 池塘：参考小样的 `POND_FRAG`，半径 1.55，外圈 1.9 奶白纸边，中心为水源点地块的 `cellCenter`。芦苇卡片在任务 6 补到池边（只在池塘旁出现）。

- [ ] **Step 3: 写 `actors.ts` 的基础部分**

- 模型与材质：`SkeletonUtils.clone`，所有网格换成 `MeshLambertMaterial({flatShading:true})`，颜色按材质名取小样的 `PAPER_COLORS`（鹿）/`WOLF_COLORS`（狼），缺省用 `Main`。高度归一：鹿 1.5、狼 1.15，再乘 `juvenileScale(a.born, round)`。
- `jump`：新动物在 `animalSpot` 出现，已有的直接设到新位置，`next` 里不存在的移除（尸体留给任务 7），播放 `Idle`。
- `update`：推进 `AnimationMixer`；`reduced` 时不推进。

- [ ] **Step 4: 重写 `Island.tsx` 为外壳**

- 渲染器、阴影（`PCFShadowMap`，`mapSize 2048`，阴影相机 ±34）、半球光 + 太阳光沿用现值；天气改光色的规则沿用现在的 `sync()`。
- 镜头预设：俯瞰 `(40,44,50)`、近地 `(20,8,25)`，`target (0,0,0)`；`controls.minDistance 10`、`maxDistance 100`、`maxPolarAngle π*.47`。
- 每帧：`snapshot` 对象变了 → `shouldAnimate(lastShown, previous, snapshot) ? actors.play(directRound(...)) : actors.jump(stillFrame(...))`，然后 `lastShown = snapshot`；`ponds.set(sources, snapshot.cells)`。`directRound/stillFrame` 的 `DirectOptions` 用 `{speed, reduced, sources}`。
- 悬停：规划阶段选了工具时，`toolFootprint(cells, 悬停地块, tool)` 里的每个地块圆片 `opacity = .35`、颜色 `#fff8cf`，其余为 0。
- 点击：保持现有的拖动阈值 6px；先查动物（`actors.animalAt`），再查地块圆片；点到海面时 `onCell(-1)`。动物信息卡文案按 Global Constraints，动作取 `actors.activity(id)`。
- 卸载时释放全部几何体、材质、贴图（沿用现在的清理逻辑）。
- 删除旧的 Kenney 模型加载代码（文件在任务 9 删除）。

- [ ] **Step 5: 类型检查与测试**

Run: `npm run typecheck && npm test`
Expected: 无类型错误，测试全部通过。

- [ ] **Step 6: 浏览器验证**

用 `preview_start` 启动 `eco-island-dev`（`.claude/launch.json`，端口 8780），打开应用：
- 俯瞰和近地两个镜头各截图：岛的轮廓、山丘、高地、三座小岛、礁石和示意图一致；海岸泡沫贴着真实海岸线和小岛。
- 规划阶段选"设置水源点"，悬停时高亮一组地块（数量等于 `toolFootprint`），点击后出现池塘；撤销后池塘消失。
- 点一只鹿和一个地块，信息卡文案正确。
- 运行原岛几轮，动物随轮次换位置；控制台无错误。

- [ ] **Step 7: 提交**

```bash
git add src/Island.tsx src/main.tsx src/scene/terrain.ts src/scene/actors.ts
git commit -m "feat: 纸艺新岛骨架：纸板地形、着色器海水、池塘、镜头与拾取"
```

---

### Task 6: 卡片贴图、布景和随草量变化的植被

**Files:**
- Create: `src/scene/art.ts`、`src/scene/flora.ts`、`src/scene/flora.test.ts`、`src/scene/vegetation.ts`、`src/scene/scenery.ts`
- Create: `public/art/manifest.json`（内容 `[]`）
- Modify: `src/Island.tsx`（接入）、`src/scene/terrain.ts`（`buildPonds` 增加 `addReeds(cards)`）

**Interfaces:**
- Consumes: `scatter`、`CAMP`、`cellCenter`、`groundHeight`、`random`。
- Produces：

```ts
// src/scene/flora.ts（纯计算）
export interface Flora { tuft:number; density:number; dry:number; shrub:0|1|2|3; flowers:number; soil:number }
export function flora(grass:number, weather:'sun'|'drought'|'rain'): Flora;
// src/scene/art.ts
export type CardName = PropKind|'tuftA'|'tuftB'|'tuftC'|'flower'|'bush'|'bushSparse'|'twigs'|'sapling'|'reed'|'flag';
export function loadCards(): Promise<Record<CardName, T.Texture>>;   // manifest.json 里列出的名字读 public/art/<name>.png，其余用代码画的 SVG
export function cardMaterial(tex:T.Texture): { material:T.MeshLambertMaterial; depth:T.MeshDepthMaterial };
// src/scene/vegetation.ts
export function buildVegetation(cards:Record<CardName,T.Texture>, cells:Cell[]): {
  group:T.Group; setGrass(values:number[], weather:Snapshot['weather']):void; setDensityScale(f:number):void };
// src/scene/scenery.ts
export function buildScenery(cards:Record<CardName,T.Texture>, fibre:T.Texture): {
  group:T.Group; update(t:number, dt:number, reduced:boolean):void; setWeather(w:Snapshot['weather'], reduced:boolean):void };
```

`flora` 规则：
- `tuft = clamp((g - .05) / .95)`，`density = clamp(g / .8)`；
- `dry = 1 - smoothstep(.15, .55, g)`，旱季再加 .25，上限 1；
- `shrub`：g ≥ .6 → 0（茂盛），≥ .4 → 1（掉叶），≥ .2 → 2（枯枝），否则 3（消失）；
- `flowers = g ≥ .7 ? round((g - .7) / .3 * 4) : 0`；
- `soil = 1 - smoothstep(.1, .5, g)`。

- [ ] **Step 1: 写失败的测试 `src/scene/flora.test.ts`**

```ts
test('草越多越茂盛', () => {
  let last = flora(0, 'sun');
  for (let g = .05; g <= 1.0001; g += .05) { const f = flora(Math.min(g,1), 'sun');
    assert.ok(f.tuft >= last.tuft && f.density >= last.density && f.dry <= last.dry && f.shrub <= last.shrub && f.soil <= last.soil); last = f; }
});
test('两端', () => {
  assert.deepEqual(flora(1,'sun'), {tuft:1, density:1, dry:0, shrub:0, flowers:4, soil:0});
  assert.equal(flora(0,'sun').shrub, 3); assert.equal(flora(0,'sun').soil, 1);
});
test('旱季更黄', () => { assert.ok(flora(.7,'drought').dry > flora(.7,'sun').dry); });
```

- [ ] **Step 2: 运行，确认失败**

Run: `npm test`
Expected: FAIL，找不到 `./flora.ts`。

- [ ] **Step 3: 实现 `flora.ts`，运行测试**

Run: `npm test`
Expected: 全部通过。

- [ ] **Step 4: 写 `art.ts`**

每种卡片是一张 512×512 的 SVG，参照 `spike/art.ts` 的做法：画完套上奶白剪纸边和纸纹滤镜。PNG 覆盖：先读 `public/art/manifest.json`，只请求列在里面的名字，避免离线时出现 404；PNG 必须有透明背景，按透明区域裁边、底边对齐到 479/512。卡片材质：`alphaTest .4`、`side: DoubleSide`、`emissive '#ffffff'`、`emissiveMap` 同贴图、`emissiveIntensity .32`，并配 `customDepthMaterial` 让阴影带镂空。

- [ ] **Step 5: 写 `vegetation.ts`**

每块地：3 种草丛共 14 簇、野花 4 朵、灌木 2 丛、小树苗 1 棵、裸土 1 片，位置用 `random(9, cell, i)` 在半径 1.7 内散开，避开 `animalSpot` 不必。每种卡片一个 `InstancedMesh`（十字交叉的两片）。`setGrass` 对每块地算 `flora`：草丛高度乘 `.35 + .65*tuft`，只显示前 `round(14 * density * densityScale)` 簇（其余缩放为 0），颜色在绿 `#6fa758` 与草黄 `#c9b36a` 之间按 `dry` 插值；灌木按 `shrub` 换卡片（bush → bushSparse → twigs → 隐藏）；野花数 = `flowers`；裸土透明度 = `soil`。数值变化小于 .005 的地块跳过。

- [ ] **Step 6: 写 `scenery.ts`**

给 `buildPonds` 增加 `addReeds(cards)`：每个池塘边 6 丛 `reed` 卡片。按 `scatter()` 摆树（十字交叉卡片，带轻微摇摆）、石头、蘑菇、倒木、树桩；营地：帐篷（纸质三棱锥）、篝火（火焰卡片 + `PointLight` 闪烁）、栈桥、独木舟（随时间轻微起伏）、小旗。本任务先不做鸟、蝴蝶、云影和雨（任务 8）；`setWeather` 先只处理草地以外的色调（树叶在旱季略偏黄）。

- [ ] **Step 7: 接入 `Island.tsx`**

`loadCards()` 完成后建植被和布景；没有导演动作的情况下，每次快照变化时 `vegetation.setGrass(snapshot.cells.map(c=>c.grass), snapshot.weather)`。

- [ ] **Step 8: 验证**

Run: `npm run typecheck && npm test`
Expected: 通过。

浏览器：两个镜头各截图；跑原岛到第 16 轮（旱季末），草丛明显变矮变黄、灌木只剩枯枝；跑到第 24 轮（雨季）草地回绿。把一张有透明背景的 PNG 临时放进 `public/art/pine.png` 并写进 manifest，刷新后松树换成这张图，然后删掉测试图、把 manifest 改回 `[]`。

- [ ] **Step 9: 提交**

```bash
git add public/art/manifest.json src/scene/art.ts src/scene/flora.ts src/scene/flora.test.ts src/scene/vegetation.ts src/scene/scenery.ts src/scene/terrain.ts src/Island.tsx
git commit -m "feat: 纸板卡片布景与随草量枯荣的植被"
```

---
### Task 7: 动物演出（把导演的时间表演出来）

**Files:**
- Modify: `src/scene/director.ts`（新增两个纯函数）、`src/scene/director.test.ts`
- Modify: `src/scene/actors.ts`（实现 `play`、尸体、闲置、幼崽）
- Modify: `src/Island.tsx`（植被跟着时间表过渡）

**Interfaces:**
- Consumes: 任务 4 的 `RoundScript`、`Beat`、`GrassTween`；任务 5 的 `Actors`；任务 6 的 `vegetation.setGrass`。
- Produces（追加到 `src/scene/director.ts`）：

```ts
export interface TimedBeat extends Beat { start:number; end:number }   // 绝对毫秒
export function schedule(script:RoundScript, nowMs:number, busyUntil:Map<number,number>): TimedBeat[];
// 一律 start = nowMs + t0*durationMs、end = nowMs + t1*durationMs，所有动物共用一个时钟；
// 唯一例外：某只动物的 move 若早于它的 busyUntil 开始，改为从 busyUntil 开始、结束于 max(原 end, busyUntil + .1*durationMs)。
// 导演的时间保证延伸最多到下一轮 .45，早于捕猎段 .62，所以扑击、倒地等成对的动作不会错开。
// 返回后把每只动物的 busyUntil 更新为它最后一个 end。
export function grassAt(g:GrassTween, t:number, quick:boolean): number;
```

`grassAt` 规则（对应设计稿 6.2：先被吃，收尾时再长回来）：
- `quick` 为 false：`t ≤ .4` 取 `before`；`.4–.62` 从 `before` 线性降到 `max(0, before - (regrown - after))`；`.62–.85` 保持；`.85–1` 线性到 `after`；`t ≥ 1` 取 `after`。
- `quick` 为 true（4 倍速或减少动效）：`.85–1` 从 `before` 线性到 `after`，之前保持 `before`。

- [ ] **Step 1: 写失败的测试（追加到 `director.test.ts`）**

```ts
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
```

- [ ] **Step 2: 运行，确认失败**

Run: `npm test`
Expected: FAIL，`schedule`、`grassAt` 未导出。

- [ ] **Step 3: 实现 `schedule` 与 `grassAt`，运行测试**

Run: `npm test`
Expected: 全部通过。

- [ ] **Step 4: 在 `actors.ts` 实现 `play`**

- 每只动物一个 `TimedBeat` 队列（来自 `schedule`，`busyUntil` 由 `Actors` 持有）；`jump` 时清空所有队列和 `busyUntil`；`update` 时取当前进行中的那一拍：`move` 沿直线插值并朝向 `to`，其余动作朝向 `face`（没有则朝向 `to`）。
- 动作对应的动画片段（两种动物都有这些片段）：`walk`→`Walk`，`trot`→`Gallop`（`timeScale .7`），`gallop`→`Gallop`；`graze`/`browse`/`drink`/`feed`→`Eating`；`lunge`/`startle`→`Gallop_Jump`；`strike`→`Attack`（狼）；`collapse`→`Death`（`clampWhenFinished`，停在最后一帧）；没有动作时→`Idle`。切换用 `crossFadeTo(.2)`。
- `appear`：从 0 缩放到 `juvenileScale(born, round)`，时长 = 这一拍；幼崽每轮在收尾段把缩放过渡到新的 `juvenileScale`。
- 尸体（`script.deaths`）：倒下后留在原地；从倒下起算 `2 × durationMs` 后开始用 1 个 `durationMs` 淡出（材质 `transparent=true`，`opacity → 0`）并下沉 .3，然后移除并释放克隆出的材质。`jump` 时按 `stillFrame` 的 `deaths` 直接摆出倒地姿势（`Death` 片段最后一帧），同样定时淡出。
- 暂停闲置（`update` 收到 `idle` 且该动物没有进行中的动作）：每只动物按 `random(seed, floor(now/2500), id, 7)` 偶尔播 `Idle_2`（狼可用 `Idle_2_HeadLow`），不播 `Eating`。`idle.allowDrink`（= 已暂停且速度为 1）为真时，水源点地块和网格距离 ≤ 1.05 的地块上的鹿按任务 4 的同一规则选最多 3 只走到 `pondEdge` 循环 `Eating`，`activity` 返回 `drink`。
- `playing` 变为 false 不打断正在演的这一轮：已排好的动作照常演完，只是不再开始下一轮（下一轮由 `main.tsx` 的计时器决定）。
- `reduced` 时：`move` 直接跳到终点，`collapse` 直接摆最后一帧，`appear` 直接到目标缩放，尸体只淡出不下沉；不推进闲置动画。
- `activity(id)`：优先返回暂停时的喝水状态，否则返回最近一次 `script.activity[id]`，没有则 `idle`。

- [ ] **Step 5: `Island.tsx` 让植被跟着时间表走**

播放一轮时记下 `roundStart` 和当前 `RoundScript`；每帧算 `t = (now - roundStart) / durationMs`，对 `grass` 里有变化的地块用 `grassAt(g, t, speed===4 || reduced)` 求值再 `vegetation.setGrass(...)`；`t ≥ 1` 后停止插值。切镜（`jump`）时直接 `setGrass(next 的草量)`。

- [ ] **Step 6: 类型检查与测试**

Run: `npm run typecheck && npm test`
Expected: 全部通过。

- [ ] **Step 7: 浏览器验证（1 倍速）**

- 原岛旱季，从第 0 轮逐轮点"下一轮"，在有捕食的轮次（用 `console.log(trial[r].log)` 或读界面的事件文字定位）开近地镜头看：狼扑向鹿、鹿倒地、狼进食后返回；鹿先吃草；饿死的动物慢慢停下倒地；尸体约 2 轮后淡出。
- 某轮事件写"出生"时，父母旁边出现一只小一号的幼崽，5 轮后长到成年大小。
- 放置水源点后暂停，水源附近的鹿走到池边喝水；点击这只鹿，信息卡含 `正在喝水 · 喝水只是画面表现，不影响实验结果`。
- 4 倍速连续播放：只有移动、倒地和植被变化，没有追逐和进食。
- 结果页回看：拖动滑块和切换"原岛 / 小组方案"时画面直接切换，不演追逐，但当轮的尸体在场。
- 控制台无错误。

- [ ] **Step 8: 提交**

```bash
git add src/scene/director.ts src/scene/director.test.ts src/scene/actors.ts src/Island.tsx
git commit -m "feat: 鹿吃草、狼捕猎、饿死、出生与喝水按记录演出"
```

---

### Task 8: 纸签、天气与环境动效

**Files:**
- Create: `src/scene/tags.ts`
- Modify: `src/scene/scenery.ts`（海鸟、蝴蝶、云影、雨）、`src/scene/terrain.ts`（雨滴落水、天气色调）、`src/Island.tsx`、`src/style.css`（纸签样式）

**Interfaces:**
- Consumes: 任务 4 的 `Tag`；任务 3 的 `cellCenter`、`groundHeight`；任务 6 的 `scenery.setWeather`。
- Produces：

```ts
// src/scene/tags.ts
export class Tags {
  constructor(container:HTMLElement, scene:T.Scene);   // 内部用 three/addons 的 CSS2DRenderer
  show(tags:Tag[], cells:Cell[], startMs:number, durationMs:number): void;  // 在 startMs + t*duration 出现，停留 1 个 duration 后淡出
  clear(): void;
  render(camera:T.Camera, nowMs:number): void;
  setSize(w:number, h:number): void;
  dispose(): void;
}
```

- [ ] **Step 1: 写 `tags.ts` 和纸签样式**

纸签是奶白底、深色字、带一点阴影和轻微倾斜（`rotate(-3deg)`）的小卡片，文字按 Global Constraints（`count > 1` 时加 ` ×{count}`）。颜色：捕食 `#b5523b` 字、饿死 `#6b6256` 字、出生 `#4f7d3a` 字。位置在地块中心上方 `groundHeight + 2.2`。同一地块同时有多张时纵向错开 .6。`pointer-events: none`，不能挡住点击。减少动效时不做位移动画，只淡入淡出。

- [ ] **Step 2: 接入 `Island.tsx`**

演出时 `tags.show(script.tags, next.cells, roundStart, durationMs)`；切镜时先 `clear()` 再用 `stillFrame` 的 `tags` 以 `startMs = now, t = 0` 显示（回看跳转也能看到当轮纸签）。

- [ ] **Step 3: 天气**

- 晴：现有光照。旱季：太阳光偏暖 `#ffd9a0`、半球光地面色偏黄、雾色 `#e6dcc0`，植被已由 `flora.dry` 变黄。雨季：光偏冷、整体变暗约 15%，雾色 `#bfd0d4`、雾近端拉近到 40。
- 雨：1200 条短线段（`LineSegments`）从岛上方落下，循环复用；海面着色器加 `uRain` uniform，为 1 时叠加随机扩散的小圆环（落水涟漪）；池塘同样。
- 天气在一轮的收尾段（`.85–1`）过渡；切镜时直接到位。减少动效时雨只显示静止的斜线纹理，不下落。

- [ ] **Step 4: 环境动效（`scenery.ts`）**

- 海鸟 5 只：纸片剪影，绕岛外缘以不同半径和高度（8–14）盘旋，翅膀上下扇动。
- 蝴蝶 8 只：只在草量 ≥ .5 的地块上方低飞（每轮按当前快照重新分配所在地块），雨季隐藏。
- 云影 4 片：大块半透明深色圆形贴在地面上缓慢平移，用 `MeshBasicMaterial({transparent:true, opacity:.12, depthWrite:false})`。
- 树木和草丛的摇摆：在材质的 `onBeforeCompile` 里按世界坐标加正弦偏移，只动卡片上半部分。
- 减少动效时以上都静止（鸟停在固定位置，云影不动）。

- [ ] **Step 5: 类型检查与测试**

Run: `npm run typecheck && npm test`
Expected: 全部通过。

- [ ] **Step 6: 浏览器验证**

- 原岛旱季播放到有捕食和饿死的轮次：纸签出现在对应地块上方，约 1 轮后消失；种子 731 鹿群过多第 9 轮的饿死纸签数字合计为 9。
- 天气分别为晴、旱、雨的轮次各截一张图；雨季可见雨线和海面涟漪。
- 纸签不挡点击：点纸签下方的地块仍能弹出地块信息。
- 控制台无错误。

- [ ] **Step 7: 提交**

```bash
git add src/scene/tags.ts src/scene/scenery.ts src/scene/terrain.ts src/Island.tsx src/style.css
git commit -m "feat: 事件纸签、三种天气与海鸟蝴蝶云影等环境动效"
```

---

### Task 9: 性能降级、素材清理与验收

**Files:**
- Create: `src/scene/quality.ts`、`src/scene/quality.test.ts`
- Modify: `src/Island.tsx`（接入降级）、`src/main.tsx`（开发模式压力测试参数）
- Delete: `public/models/` 下除 `Deer.gltf`、`Wolf.gltf` 以外的 12 个 `.glb`；`public/licenses/Kenney-Nature-Kit.txt`
- Modify: `README.md:49`、`design/DESIGN.md:148`、`tests/验收记录.md`

**Interfaces:**
- Consumes: 任务 5 的 `buildSea().setSimple`；任务 6 的 `vegetation.setDensityScale`。
- Produces（`src/scene/quality.ts`，纯计算）：

```ts
export type Level = 0|1|2|3|4;   // 0 全效果；1 渲染分辨率降到 .75；2 关阴影；3 草丛减半；4 简化海面
export class Governor {
  constructor(windowMs?:number, budgetMs?:number);  // 默认 2000、33.3
  level: Level;
  sample(frameMs:number, nowMs:number): Level|null;
}
// 固定窗口：从窗口起点累计，nowMs - 起点 ≥ windowMs 时结算一次（平均帧时 > budget 则降一级并返回新级别，否则返回 null），然后清空、以 nowMs 为新起点；只降不升；到 4 为止。
// 测试在 --experimental-strip-types 下运行：不要用构造函数参数属性（constructor(private x)），字段要显式声明。
```

- [ ] **Step 1: 写失败的测试 `src/scene/quality.test.ts`**

```ts
const feed = (g:Governor, ms:number, from:number, to:number) => { const out:(Level|null)[] = []; for (let t=from; t<to; t+=ms) out.push(g.sample(ms, t)); return out.filter(x=>x!==null); };
test('流畅时不降级', () => { const g = new Governor(); assert.deepEqual(feed(g, 16, 0, 10000), []); assert.equal(g.level, 0); });
test('持续卡顿每 2 秒降一级，最多到 4', () => { const g = new Governor(); assert.deepEqual(feed(g, 50, 0, 20000), [1,2,3,4]); });
test('只降不升', () => { const g = new Governor(); feed(g, 50, 0, 2100); assert.equal(g.level, 1); feed(g, 8, 2100, 20000); assert.equal(g.level, 1); });
test('短暂卡顿不降级', () => { const g = new Governor(); feed(g, 16, 0, 1500); feed(g, 120, 1500, 1700); feed(g, 16, 1700, 6000); assert.equal(g.level, 0); });
```

- [ ] **Step 2: 运行，确认失败**

Run: `npm test`
Expected: FAIL，找不到 `./quality.ts`。

- [ ] **Step 3: 实现 `quality.ts`，运行测试**

Run: `npm test`
Expected: 全部通过。

- [ ] **Step 4: 接入降级与压力测试参数**

- `Island.tsx` 每帧 `governor.sample(dt, now)`，返回新级别时依次应用：1 `renderer.setPixelRatio(min(devicePixelRatio, 2) * .75)`；2 `renderer.shadowMap.enabled = false` 并把所有材质 `needsUpdate = true`；3 `vegetation.setDensityScale(.5)`；4 `sea.setSimple(true)`。在 `console.info` 打印 `[quality] level N`。页面切到后台时（`document.hidden`）不采样。
- `Island.tsx` 的 `reduced` 改为 `matchMedia('(prefers-reduced-motion: reduce)').matches || (import.meta.env.DEV && new URLSearchParams(location.search).has('reduced'))`，便于验收。
- `main.tsx`：仅当 `import.meta.env.DEV` 且网址带 `?stress` 时，把传给 `<Island>` 的 `snapshot` 换成一个合成快照：`createWorld()` 的地块，加 80 只鹿和 20 只狼（id 2000 起，地块 = `i % 45`，能量 5，年龄 6），`log: emptyLog()`，`previous` 为 null。这个快照只在模块加载时建一次（模块常量），否则每次渲染都是新对象、外壳会反复切镜。生产构建里这段被摇树去掉。

- [ ] **Step 5: 清理旧素材和文档**

```bash
git rm public/models/*.glb public/licenses/Kenney-Nature-Kit.txt
```

- `README.md:49`：删去 Kenney 这一行；在同一列表里写明"场景中的树木、岩石、营地等为代码绘制的纸艺卡片；`public/art/` 中如有同名 PNG 会替换对应卡片"。
- `design/DESIGN.md:148`：改为"鹿和狼使用 Quaternius Ultimate Animated Animal Pack（CC0）；场景布景为纸艺卡片，见 `docs/superpowers/specs/2026-12-10-paper-island-scene-design.md`"。
- 全仓搜索确认没有遗留引用：`grep -rn "\.glb\|Kenney" src public README.md design` 应当没有输出（`docs/` 中的历史设计稿除外）。

- [ ] **Step 6: 全部自动检查**

Run: `npm test && npm run build`
Expected: 测试全部通过；构建成功，无 chunk 体积警告以外的错误。

- [ ] **Step 7: 浏览器验收（按设计稿第 8 节逐项）**

用 `preview_start` 启动 `eco-island-dev`：
1. 两种情境（旱季、鹿群过多）各在 1 倍速和 4 倍速下完整跑 24 轮；每 6 轮核对一次：画面中活着的鹿和狼数量（`read_page` 或 `javascript_tool` 读场景）等于界面读数；每张纸签都能在当轮 `log` 里找到对应记录。
2. 结果页回看：拖动滑块、切换原岛/小组方案，画面直接切换且显示当轮纸签和尸体。
3. 四种工具各放一次：悬停高亮范围正确，放置后效果可见（植草地块变绿、水源出现池塘、鹿和狼在落点出现且是成年大小）。
4. 减少动效：打开 `?reduced` 跑几轮：没有追逐和奔跑，位置瞬移，死亡只淡出，海鸟和云影静止。
5. 俯瞰和近地两个镜头各截一张图，发给用户。
6. 性能：打开 `?stress`，用 `javascript_tool` 以 `requestAnimationFrame` 统计 5 秒平均帧率并记下当前降级级别；在本机（Apple Silicon 集显，1080p 窗口）应 ≥ 30 fps。若开始即触发降级，记录降到第几级。
7. 离线：`npm run build` 后用 `npx vite preview --port 8781` 打开 `dist`，`read_network_requests` 确认所有请求都是 `localhost:8781` 同源，没有外部地址。

- [ ] **Step 8: 更新 `tests/验收记录.md`**

追加一节"2026-12 纸艺场景"，按上面 7 项逐条写结果（通过 / 未通过及原因、截图文件名、帧率与降级级别），并把第 10 行"Kenney 自然场景显示"那条改成"纸艺布景显示"。

- [ ] **Step 9: 提交**

```bash
git add src/scene/quality.ts src/scene/quality.test.ts src/Island.tsx src/main.tsx README.md design/DESIGN.md tests/验收记录.md
git commit -m "feat: 自动降级、移除未用素材并更新验收记录"
```
