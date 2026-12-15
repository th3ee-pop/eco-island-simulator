# 生态岛行动 · 界面与交互交接

## 交付与运行

- 入口：`index.html`。同目录放置 `styles.css`、`app.js` 与 `assets/fonts/`，可直接打开 HTML，也可通过任意静态文件服务运行。
- 不依赖 npm 构建、外部 CDN、云端 AI、账号、网络音频或多人服务。声音由浏览器 Web Audio 生成简短提示音，默认关闭。
- 字体及许可证已从用户指定的只读目录复制。原作字体为子集；没有覆盖的中文字符使用 PingFang SC / Microsoft YaHei / sans-serif 回退，不需要联网。
- **这是高完成度交互设计原型。SVG 场景、动物数量表现与模拟曲线均为演示。不能用本原型数值解释真实生态系统，也不能将原型模型当成经过验证的课程模型。**

## 设计语境与锁定方向

学生三人共用一台电脑操作，非教师演示。对象为小学高年级与中学生。体验关键词：晴朗、野趣、可信。世界占据整个窗口，轻量 HUD 围绕可操作场景，厚纸手册承载需要阅读的内容。

使用 `human-approachable` 方向的原始 UI 令牌：

```css
:root {
  --bg:      oklch(98% 0.004 240);
  --surface: oklch(100% 0 0);
  --fg:      oklch(20% 0.02 240);
  --muted:   oklch(50% 0.018 240);
  --border:  oklch(90% 0.006 240);
  --accent:  oklch(56% 0.12 170);
  --font-display: 'Söhne', 'Avenir Next', -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
  --font-body:    -apple-system, BlinkMacSystemFont, 'SF Pro Text', system-ui, sans-serif;
}
```

字体按用户明确要求覆盖：中文标题与正文使用 Noto Sans SC 400 / 500 / 600，数字采用本地 IBM Plex Mono Medium，内部字体别名为 Island Numbers。此处数字字体承担读数功能，不作为装饰或“技术感”标签。

场景派生色均用 OKLCH：海水 `oklch(77% .088 178)`，草地 `oklch(72% .145 132)`，沙滩 `oklch(88% .075 87)`，树冠 `oklch(54% .13 150)`。纸张 `oklch(98% .015 90)` 仅用于真实的观察手册与任务简报，不是全屏米色画布。主文字 `oklch(29% .035 165)`。主按钮由 accent 明度下调2个百分点至 `oklch(54% .12 170)`，使白色文字满足4.5:1；悬停明度46%，保持相同前景，进一步提高对比度。原始 accent 令牌保留。

### 视觉规则

1. 唯一显著视觉表达是有层次的低多边形生态岛：浅滩、地表切面、森林、溪流、营地与可识别的小动物。不给 HUD 添加装饰性图表。
2. 一屏只有一个主推进按钮。记录、保存、角色轮换为次级操作；曲线与导出放进手册。
3. 中文标题字距为 0，行高 1.4；正文 1.7–1.8。用 400 / 500 / 600 三档字重。字体大小主要为 11、12、14、19、24、28px；小字仅承载辅助标签。
4. 场景中的自然色承担世界表达；UI 只用一个青绿强调色。警告通过具体文字表达，不只依赖颜色。
5. UI 采用线条 SVG 图标。所有可聚焦元素提供焦点环，按钮悬停同时保持前景和背景对比。禁止负字距中文、霓虹、后台大栏与常驻图表墙。

## 页面构成与尺寸策略

- 左上：游戏名、关卡、小队。上中：草地覆盖、鹿、狼、轮次与天气。右上：手册、角色、声音、帮助。
- 左侧任务仅约 231px 宽。初次简报为 318–350px 的纸页，可滚动，始终保留岛屿。
- 底部：小型阶段路径、记录发现、播放与逐轮控制、4 种工具、唯一主推进动作。工具在非计划阶段禁用。
- 手册桌面最大宽度 1000px，内部滚动。笔记按原岛 / 方案两列比较，图表与报告只在相应页签展开。
- 目标桌面尺寸 1280×720、1440×900。720px 高度压缩简报间距，HUD 不扩大为侧栏。
- ≤900px 时上方读数移至第二行，底部工具独立横向滚动；≤600px 手册全屏，速度按钮改为 1× / 2× / 4× 下拉，保留场景。场景本身裁切而不造成页面横向滚动。
- `prefers-reduced-motion: reduce` 禁用浪纹、鸟、动物微动和雨的动画；模拟仍由用户选择播放、暂停和逐轮推进。
- 原型不假装支持旋转缩放，没有无效 3D 按钮。正式版由 Three.js 接管相机操作。

## 探究流程

| 阶段 | 行为与门槛 | 已实现的状态反馈 |
|---|---|---|
| 入岛 | 默认第1小队；选择小学 / 中学、旱季 / 鹿群过多 | 解释三名同学的分工；检测本机保存后提供继续入口 |
| 原岛观察 | 第0轮初始快照，随后24轮；播放、暂停、1×/2×/4×、下一轮 | 工具锁定；24轮结束才能制定方案；点击对象查看信息牌 |
| 预测与布置 | 写预测和原因；预算6点；先选工具，再点六个可放置位置 | 缺少预测提示；离岛无效不扣点；预算不足说明所需与剩余；撤销返还、清空重置 |
| 对照运行 | 重新从起点运行；行动在方案第0轮生效 | 同一天气序列和共享确定性扰动；24轮内不可追加行动；可随时暂停记录 |
| 证据与解释 | 手册比较两次结果；回看任一已观察轮次；写证据和解释 | 无分数、无存活奖励；缺失内容导出为草稿；可保存、导出、重试方案 |

工具成本：补种草地2点、水源3点、增放鹿群2点、引入狼群3点。可以重复同种条件，位置不可重复占用。多个工具种类同时使用时，明确提示只能比较整体方案，不能解释单一因素的因果作用。

小学默认使用食物关系、最终数量、观察表达；曲线为可选展开内容。中学增加默认曲线与指标切换，以及控制变量、因果解释与局限提示。小学导出的报告也保留三类曲线和逐轮表格，便于课后讨论。

### 回看与记录

回看是独立视图，不改变当前模拟轮次、不重新运行、不显示未来数据。尚未结束的探究提供“返回当前观察”。打开手册、帮助、角色或记录对话框会暂停播放，关闭后由学生主动继续。

每条观察保存来源、轮次、天气、草地覆盖、鹿和狼数量与文本。报告中的用户文本经过 HTML 转义。暂未添加笔记删除、多人身份或联网协作功能。

再次尝试方案前提供具体确认页，可先导出当前报告；确认后保留原岛记录，清空本次方案行动、方案记录、预测与解释。不会自动覆盖已下载的报告。

## 父工程接入：真实场景与模型

### 固定挂载区域

`#scene-mount[data-od-id="scene-render-mount"]` 是真实渲染挂载区域，覆盖整个窗口、位于 HUD 下方。将 Three.js canvas 挂到此元素；不要替换整个 `main`。原型 SVG 为 `#island-world`。

安装适配器时同时设置 SVG 的 `hidden` 和 `style.display='none'`；通用 `[hidden] { display:none!important }` 防止 ID 选择器盖过隐藏状态。没有 iframe，也不通过隐藏多个 SVG 来切换不同轮次。父工程应维持该约束。

### 可用接口

全局对象 `window.EcoIslandPrototype`：

```js
EcoIslandPrototype.installAdapter({
  mount(container, callbacks) {
    // 在 container 中添加 Three.js canvas，保留 HUD。
    // callbacks.onInspect('grass' | 'water' | 'deer' | 'wolf')
    // callbacks.onPlace('west' | 'north' | 'center' | 'east' | 'south' | 'shore')
    // callbacks.onInvalidPlacement()
  },
  render({ frame, source, phase, actions, selectedTool }) {
    // 更新真实场景；此接口本身不推进模拟。
    // source: baseline | experiment
  },
  simulate({ scenario, actions, seed, rounds }) {
    // 可选的同步正式模型接口，必须返回 round 0…24 的25个快照。
    // 未提供时继续使用明确标注的演示模型。
    // 必须自行确保相同种子、天气与初始环境。
  }
});

EcoIslandPrototype.getState();
EcoIslandPrototype.getFrames(); // { baseline: Frame[], experiment: Frame[] }
EcoIslandPrototype.replaceFrames({ baseline, experiment });
EcoIslandPrototype.inspect('deer');
EcoIslandPrototype.place('west'); // 仅计划阶段，已选工具后生效
EcoIslandPrototype.pause();
```

`Frame`：`{ round: number, grass: number, deer: number, wolf: number, weather: string }`。`grass` 为0–100覆盖百分比，数量为非负整数。`replaceFrames` 要求两份数组各25项、轮次从0到24连续、数值有限。生产接入应再加完整范围与类型校验、异步加载和错误状态。

`Action`：`{ tool: 'grass'|'water'|'deer'|'wolf', slot: string, cost: number }`。位置列表位于 `SLOTS`。SVG坐标不是3D世界坐标；父工程需要将 slot 映射为真实地块ID和坐标，并通过射线检测确认可放置性。

原型的 `simulate()` 用数值递推表达食物联系，固定共享扰动参数62，天气由情境与轮次决定；方案初始草地和动物变化以及水源修正均是演示参数。正式版必须替换，不应沿用为教学模型。

同步模型可直接提供 `simulate`；如果正式模拟在 Worker 中异步执行，需扩展当前同步编排，运行完成后用 `replaceFrames` 回填，并在等待期间禁用推进。仅调用一次 `replaceFrames` 不会永久替换原型模型，后续重算仍走 `simulate`，因此生产接入应安装完整适配器。

### 生命周期事件

使用 `window.addEventListener('eco-island:事件名', event => ...)`，payload 为 `event.detail`：

| 事件 | payload | 接入用途 |
|---|---|---|
| `start` | scenario, grade, team | 创建正式小队会话 |
| `round` | source, frame | 轮次更新及场景同步 |
| `inspect` | type, frame | 接入真实对象、地块局部数据 |
| `plan-change` | actions, remaining | 放置后同步计划；撤销与清空当前由 render 获取完整状态 |
| `execute` | actions, seed, rounds | 锁定计划，发起对照模拟 |
| `review` | source, round | 从缓存快照回放场景 |
| `roles` | rotation | 三人角色轮换 |
| `save` | state | 正式持久化接入口 |
| `export` | completed | 报告导出状态，不是评分 |

在适配器 `render` 中需通过 frame / source 处理回看，不能只按 phase 推断数据来源。原型局部对象卡片没有真实个体ID和地块数值；正式版应扩展 `inspect` payload 为 entityId / patchId，并显示局部实测状态。

### 保存与报告

- 本机保存键 `eco-island-prototype-v1`，包含版本号、阶段、轮次、方案、观察文本和解释；恢复时做结构与预算验证。浏览器拒绝本地存储时给出提示，不声称成功。file:// 环境的本地存储行为由浏览器决定，静态 HTTP 服务更稳定。
- 报告为独立 HTML 下载，包含预测、预算日志、三个指标的原岛 / 方案曲线、最终数量、两列观察记录、证据解释和逐轮表格。离线可打开，浏览器可打印。
- 所有导出均标注演示数据。未做完对照或解释未填时标注“探究草稿”；完成状态不是科学正确性判定。
- 正式版父工程接管存储与报告，增加课程模型版本、种子、天气序列、初始状态与每轮完整快照；真实可复现性应建立在持久化快照或确定性重算之上。

### 3D资源

鹿和狼使用 Quaternius Ultimate Animated Animal Pack（CC0）；场景布景为纸艺卡片，见 `docs/superpowers/specs/2026-12-10-paper-island-scene-design.md`。

## 验证记录

### 已完成

- `node --check app.js` 通过。
- HTML ID 与 data-od-id 唯一性检查通过；无双花括号模板残留。文件引用全部使用相对路径。
- 使用临时 LinkeDOM 环境执行 DOM 交互测试，未启动浏览器；通过完整两次24轮流程、播放/暂停状态、速度切换、打开帮助暂停、记录、假设校验、预算扣减、预算不足、离岛放置、撤销、清空、工具锁定、同天气序列、回看进度隔离、文本转义、报告生成、保存恢复（含窄屏速度控件）、新方案清理、第二情境与渲染/模型适配器接入。
- 对照数据只展示已观察轮次；重看历史不篡改阶段或推进状态；报告不产生虚构成绩。
- 静态检查了目标桌面尺寸和窄屏布局规则、对话框滚动、可见焦点、减少动态效果，以及 SVG 明确隐藏的方式。主按钮白字对比度计算为4.75:1，悬停为6.75:1；海面上的小字采用深色主文字。

### 渲染限制与父工程待验收

本轮只尝试一次 OpenDesign 图片导出。返回 `BAD_REQUEST: Cannot read properties of undefined (reading 'ok')`，未取得截图。没有再尝试截图、没有自行启动浏览器或 Playwright。**本交付已完成静态和DOM功能检查，尚未完成真实浏览器视觉验收。**

父工程在1280×720、1440×900，以及390×844检查：

1. 字体子集回退是否自然，HUD、小队长名与中文换行是否适配；目标文本不得被裁切。
2. 岛屿各热点、工具和底部主操作不被遮挡；窄屏工具可横向滚动，页面不横向滚动。
3. 真实浏览器对话框焦点限制、Esc关闭、键盘操作SVG热点、手机速度下拉正常。
4. 本机保存、HTML下载和浏览器打印可用；正式模型不会被原型重算覆盖。
5. Three.js canvas 相机旋转缩放不穿透HUD；可放置点、天气、动物与曲线的快照一致。
6. 校验正式草地→鹿→狼模型、初始环境与随机种子，确保两次运行公平可比；模型教育有效性由父工程与课程负责人确认。
