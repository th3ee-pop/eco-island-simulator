// 纸板地形、天空、着色器海水与水源点池塘（依赖 three，可访问 DOM）。
import * as T from 'three';
import { random } from '../simulation.ts';
import type { Cell } from '../simulation.ts';
import { cardMaterial, crossGeometry } from './art.ts';
import type { CardName } from './art.ts';
import { ISLETS, ISLET_MEADOW, ISLET_SAND_TOP, ISLET_TOP, REEFS, cellCenter, cellsCenters, groundHeight, isletOutline, shoreDistanceField, terrainLayers } from './layout.ts';
import type { LayerName, Point } from './layout.ts';

const TAU = Math.PI * 2;
function mulberry(seed: number) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

/** 纸张纤维贴图：浅色斑块加细短纤维，按世界坐标约 4 个单位重复一次。 */
export function paperFibre(): T.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d')!, r = mulberry(21);
  g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(150,130,90,${.025 + r() * .03})`; g.beginPath(); g.arc(r() * 256, r() * 256, 18 + r() * 40, 0, 7); g.fill(); }
  for (let i = 0; i < 2600; i++) {
    g.strokeStyle = `rgba(90,75,50,${.05 + r() * .1})`; g.lineWidth = .6;
    const x = r() * 256, y = r() * 256, a = r() * 7, l = 1 + r() * 4;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(.24, .24); t.colorSpace = T.SRGBColorSpace;
  return t;
}

/** 晴天的天空渐变（上、中、下三档）。 */
export const SKY: [string, string, string] = ['#7fc4e4', '#c9ece9', '#d9f1ea'];
/** 天空渐变背景与远雾；setSky 按天气重画渐变（只在天气过渡时调用）。 */
export function buildSky(scene: T.Scene): { setSky(top: T.Color, mid: T.Color, bottom: T.Color): void } {
  const sky = document.createElement('canvas'); sky.width = 4; sky.height = 256;
  const g = sky.getContext('2d')!;
  const paint = (top: string, mid: string, bottom: string) => {
    const grd = g.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0, top); grd.addColorStop(.55, mid); grd.addColorStop(1, bottom);
    g.fillStyle = grd; g.fillRect(0, 0, 4, 256);
  };
  paint(...SKY);
  const bg = new T.CanvasTexture(sky); bg.colorSpace = T.SRGBColorSpace;
  scene.background = bg; scene.fog = new T.Fog('#cdeae6', 60, 170);
  let painted = SKY.join();
  return {
    setSky(top, mid, bottom) { // 颜色没变就不重画、不重新上传
      const c = [top, mid, bottom].map(x => `#${x.getHexString()}`), key = c.join();
      if (key === painted) return;
      painted = key; paint(c[0], c[1], c[2]); bg.needsUpdate = true;
    },
  };
}

/** 沿轮廓挤出一块纸板：顶面 + 侧面两种材质，底面 y0，顶面 y1。 */
function slab(outline: Point[], y0: number, y1: number, cap: T.Material, side: T.Material): T.Mesh {
  const shape = new T.Shape(outline.map(p => new T.Vector2(p.x, -p.z)));
  const g = new T.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false, curveSegments: 1 }).rotateX(-Math.PI / 2);
  const m = new T.Mesh(g, [cap, side]); m.position.y = y0; m.castShadow = true; m.receiveShadow = true;
  return m;
}
function circle(c: Point, r: number, n = 40, wobble = 0, ph = 0): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / n * TAU, rr = r * (1 + wobble * (Math.sin(3 * t + ph) * .6 + Math.sin(5 * t + ph * 2) * .4));
    pts.push({ x: c.x + rr * Math.cos(t), z: c.z + rr * Math.sin(t) });
  }
  return pts;
}
/** 沿中心到各点的方向把轮廓外扩 d（近似等距外扩，轮廓接近圆形时足够）。 */
function grow(pts: Point[], c: Point, d: number): Point[] {
  return pts.map(p => { const l = Math.hypot(p.x - c.x, p.z - c.z) || 1; return { x: p.x + (p.x - c.x) / l * d, z: p.z + (p.z - c.z) / l * d }; });
}

const LAYER_COLORS: Record<LayerName, string> = {
  sand: '#efdcb2', meadow: '#c3d79a', hill1: '#b2cd89', hill2: '#a2c27b', hill3: '#94b76f', highland: '#b2cd89',
};
const SLAB_BOTTOM = -.6; // 沙滩纸板伸到水面以下，透过近岸的浅水能看到
// 主岛沙滩（landOutline 1.03）比距离场的零线（landOutline 1）大约外扩 0.6；小岛沙滩同样外扩
const SAND_GROW = .6;
const REEF_R = .9; // 礁石半径；海水着色器按同一半径算礁石周围的泡沫
const HIGHLIGHT = '#e8a33c';

/** 纸板岛：主岛六层、三座小岛各两层、礁石；外加 45 块只用于拾取和高亮的地块圆片。 */
export function buildTerrain(fibre: T.Texture): { group: T.Group; cellDiscs: T.Mesh[] } {
  const group = new T.Group();
  const side = new T.MeshLambertMaterial({ color: '#f7f0de' });
  const caps = new Map<string, T.Material>();
  const cap = (color: string) => { if (!caps.has(color)) caps.set(color, new T.MeshLambertMaterial({ color, map: fibre })); return caps.get(color)!; };
  const layers = terrainLayers();
  layers.forEach((l, i) => {
    // 底面 = 之前各层里低于本层的最高顶面（山丘叠在草地上、草地叠在沙滩上）
    const below = layers.slice(0, i).map(b => b.top).filter(t => t < l.top);
    const y0 = below.length ? Math.max(...below) : SLAB_BOTTOM;
    group.add(slab(l.outline, y0, l.top, cap(LAYER_COLORS[l.name]), side));
  });
  ISLETS.forEach((_, i) => {
    group.add(slab(grow(isletOutline(i), ISLETS[i].center, SAND_GROW), SLAB_BOTTOM, ISLET_SAND_TOP, cap(LAYER_COLORS.sand), side));
    group.add(slab(isletOutline(i, ISLET_MEADOW), ISLET_SAND_TOP, ISLET_TOP, cap(LAYER_COLORS.meadow), side));
  });
  const reef = cap('#a9a99d'), r = mulberry(17);
  for (const p of REEFS) {
    const m = slab(circle(p, REEF_R, 12, .15, r() * 6), -.5, .14 + r() * .1, reef, side);
    m.castShadow = false; group.add(m);
  }
  // 高亮：琥珀色半透明填充 + 一圈奶白六边形描边（描边是圆片的子物体，默认隐藏，不参与拾取）
  const disc = new T.CircleGeometry(1.9, 6).rotateX(-Math.PI / 2);
  const ringGeo = new T.RingGeometry(1.75, 1.9, 6).rotateX(-Math.PI / 2);
  const ringMat = new T.MeshBasicMaterial({ color: '#fffdf2', transparent: true, opacity: .95, depthWrite: false });
  const cellDiscs = cellsCenters().map((p, i) => {
    const m = new T.Mesh(disc, new T.MeshBasicMaterial({ color: HIGHLIGHT, transparent: true, opacity: 0, depthWrite: false }));
    m.position.set(p.x, groundHeight(p) + .02, p.z); m.userData.cell = i; m.renderOrder = 1;
    const ring = new T.Mesh(ringGeo, ringMat); ring.position.y = .005; ring.renderOrder = 2; ring.visible = false; ring.raycast = () => {};
    m.add(ring); group.add(m); return m;
  });
  return { group, cellDiscs };
}

const WVERT = `varying vec3 vW; varying vec2 vUv; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
// 海水：深浅、岸线泡沫、波纹与波光都按到真实岸线（主岛 + 小岛）的距离计算
// 雨滴落水：世界坐标按 cell 大小分格，每格一个随机位置的小圆环，从中心扩散并淡出；每个周期换一个位置
const RAIN_GLSL = `
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float ring1(vec2 p,float cell,float t,float seed){
  vec2 q=p/cell, g=floor(q), f=q-g; float h=hash(g+seed), k=t*.85+h, ph=fract(k), cyc=floor(k);
  vec2 c=.35+.3*vec2(hash(g+cyc*1.73+seed+.3),hash(g-cyc*1.31+seed+7.1));
  return (1.-smoothstep(0.,.06,abs(length(f-c)-ph*.3)))*(1.-ph)*step(.35,hash(g+cyc*.57+seed+3.3));
}
float ripples(vec2 p,float cell,float t){return max(ring1(p,cell,t,0.),ring1(p+cell*.5,cell,t*1.13+.4,11.));}`;
const WATER_FRAG = `
varying vec3 vW; uniform float uTime; uniform sampler2D uField; uniform float uExtent; uniform float uScale; uniform float uOffset; uniform vec2 uReefs[REEFS]; uniform float uReefR; uniform vec3 uCam;
uniform float uRain; uniform vec3 uTint; uniform vec3 uFog; uniform float uFogNear; uniform float uFogFar;
${RAIN_GLSL}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
vec3 lin(vec3 c){return pow(c,vec3(2.2));}
void main(){
  vec2 p=vW.xz; float n=noise(p*.3+uTime*.07);
  vec2 uv=(p+uExtent)/(2.*uExtent);
  float far=max(0.,max(abs(p.x),abs(p.y))-uExtent);
  float d=texture2D(uField,clamp(uv,0.,1.)).r*uScale+far-uOffset;
  for(int i=0;i<REEFS;i++)d=min(d,length(p-uReefs[i])-uReefR);
  d+=(noise(p*.55)-.5)*.5;
  float depth=smoothstep(0.,26.,d+n*2.5);
  vec3 col=mix(vec3(.66,.92,.85),vec3(.27,.72,.77),smoothstep(0.,.4,depth)); col=mix(col,vec3(.17,.55,.70),smoothstep(.3,1.,depth));
  float band=sin((d-uTime*.75)*2.1+n*5.);
  float foam=smoothstep(.8,.96,band)*(1.-smoothstep(.4,6.,d))*.75;
  float shore=1.-smoothstep(.05,.45+.22*sin(uTime*1.2+n*6.),d);
  float c=noise(p*1.3+vec2(uTime*.22,0.))*noise(p*1.8-vec2(0.,uTime*.18));
  col+=smoothstep(.42,.62,c)*.10*(1.-depth);
  col=mix(col,vec3(1.),clamp(foam+shore,0.,1.));
  float dist=distance(vW,uCam);
  if(uRain>.001)col=mix(col,vec3(.93,.97,.97),ripples(p,2.4,uTime)*uRain*.65*(1.-smoothstep(70.,150.,dist)));
  col*=uTint;
  col=mix(col,uFog,smoothstep(uFogNear,uFogFar,dist));
  gl_FragColor=vec4(lin(col),mix(.7,1.,smoothstep(0.,4.,d)));
  #include <colorspace_fragment>
}`;
const POND_FRAG = `
varying vec3 vW; varying vec2 vUv; uniform float uTime; uniform float uRain; uniform vec3 uTint;
${RAIN_GLSL}
vec3 lin(vec3 c){return pow(c,vec3(2.2));}
void main(){ float r=length(vUv-.5)*2.; vec3 col=mix(vec3(.30,.70,.78),vec3(.62,.90,.86),smoothstep(.35,1.,r));
  float ring=smoothstep(.86,.99,sin(r*11.-uTime*1.6))*(1.-r)*.9; col=mix(col,vec3(1.),ring*.6+smoothstep(.9,1.,r)*.7);
  if(uRain>.001)col=mix(col,vec3(.95,.98,.98),ripples(vW.xz,.75,uTime)*uRain*.7*(1.-smoothstep(.85,.95,r)));
  col*=uTint;
  gl_FragColor=vec4(lin(col),.92);
  #include <colorspace_fragment>
}`;

const FIELD_SIZE = 256, FIELD_EXTENT = 120, FIELD_SCALE = 40;

/** 着色器海水 + 海床。距离场约 350 ms，只在建场景时算一次。 */
export interface Atmosphere { fog: T.Color; near: number; far: number; tint: T.Vector3 } // fog 为工作色彩空间；tint 为显示值上的乘数
export function buildSea(camera: T.Camera): {
  mesh: T.Mesh; update(t: number): void; setSimple(on: boolean): void; setRain(v: number): void; setAtmosphere(a: Atmosphere): void; dispose(): void;
} {
  // 距离按 0–40 编码成 8 位（每级约 0.16），可线性过滤，不依赖浮点纹理过滤扩展
  const raw = shoreDistanceField(FIELD_SIZE, FIELD_EXTENT), bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = Math.round(Math.min(1, Math.max(0, raw[i] / FIELD_SCALE)) * 255);
  const field = new T.DataTexture(bytes, FIELD_SIZE, FIELD_SIZE, T.RedFormat, T.UnsignedByteType);
  field.magFilter = field.minFilter = T.LinearFilter; field.wrapS = field.wrapT = T.ClampToEdgeWrapping; field.needsUpdate = true;
  const uniforms = { uTime: { value: 0 }, uField: { value: field }, uExtent: { value: FIELD_EXTENT }, uScale: { value: FIELD_SCALE }, uOffset: { value: SAND_GROW }, uReefs: { value: REEFS.map(p => new T.Vector2(p.x, p.z)) }, uReefR: { value: REEF_R }, uCam: { value: camera.position },
    uRain: { value: 0 }, uTint: { value: new T.Vector3(1, 1, 1) }, uFog: { value: new T.Color(.80, .92, .90) }, uFogNear: { value: 60 }, uFogFar: { value: 170 } };
  const shader = new T.ShaderMaterial({ vertexShader: WVERT, fragmentShader: WATER_FRAG, uniforms, defines: { REEFS: REEFS.length }, transparent: true, depthWrite: false });
  const simple = new T.MeshLambertMaterial({ color: '#5fb3c0' }), tmp = new T.Color();
  const mesh = new T.Mesh<T.BufferGeometry, T.Material>(new T.PlaneGeometry(600, 600).rotateX(-Math.PI / 2), shader);
  const bedGeo = new T.CircleGeometry(70, 48).rotateX(-Math.PI / 2), bedMat = new T.MeshLambertMaterial({ color: '#cfc08f' });
  const bed = new T.Mesh(bedGeo, bedMat); bed.position.y = -1.1; bed.receiveShadow = true; mesh.add(bed);
  return {
    mesh,
    update(t) { uniforms.uTime.value = t; },
    setSimple(on) { mesh.material = on ? simple : shader; },
    setRain(v) { uniforms.uRain.value = v; },
    setAtmosphere(a) { // 着色器在显示值里算颜色、最后才转线性：雾色要换回 sRGB 分量
      a.fog.getRGB(uniforms.uFog.value, T.SRGBColorSpace); uniforms.uFogNear.value = a.near; uniforms.uFogFar.value = a.far; uniforms.uTint.value.copy(a.tint);
      simple.color.set('#5fb3c0').multiply(tmp.setRGB(a.tint.x, a.tint.y, a.tint.z, T.SRGBColorSpace));
    },
    dispose() { field.dispose(); shader.dispose(); simple.dispose(); mesh.geometry.dispose(); bedGeo.dispose(); bedMat.dispose(); },
  };
}

/** 水源点池塘：奶白纸边 + 带涟漪的水面，中心为水源点地块的 cellCenter；卡片载入后 addReeds 给每个池塘边加 6 丛芦苇。 */
export function buildPonds(): {
  group: T.Group; set(sources: number[], cells: Cell[]): void; addReeds(cards: Record<CardName, T.Texture>): void; update(t: number): void;
  setRain(v: number): void; setTint(tint: T.Vector3): void; dispose(): void;
} {
  const group = new T.Group(), uniforms = { uTime: { value: 0 }, uRain: { value: 0 }, uTint: { value: new T.Vector3(1, 1, 1) } };
  const water = new T.ShaderMaterial({ vertexShader: WVERT, fragmentShader: POND_FRAG, uniforms, transparent: true, depthWrite: false });
  const waterGeo = new T.CircleGeometry(1.55, 40).rotateX(-Math.PI / 2);
  const rimCap = new T.MeshLambertMaterial({ color: '#fbf8ee' }), rimSide = new T.MeshLambertMaterial({ color: '#f7f0de' });
  const rimGeo = slab(circle({ x: 0, z: 0 }, 1.9, 40, .03, .6), 0, .05, rimCap, rimSide).geometry;
  let key = '', shown: [number[], Cell[]] | null = null, reed: ReturnType<typeof cardMaterial> | null = null, reedGeo: T.BufferGeometry | null = null;
  function build(sources: number[], cells: Cell[]) {
    group.clear();
    for (const id of new Set(sources)) {
      const c = cells[id]; if (!c) continue;
      const p = cellCenter(c), y = groundHeight(p);
      const rim = new T.Mesh(rimGeo, [rimCap, rimSide]); rim.position.set(p.x, y + .01, p.z); rim.receiveShadow = true;
      const pond = new T.Mesh(waterGeo, water); pond.position.set(p.x, y + .075, p.z); pond.renderOrder = 2;
      group.add(rim, pond);
      if (!reed || !reedGeo) continue;
      // 芦苇两两一组，夹在三个饮水点（pondEdge 的角度 k·120°+0.4）之间，不挡动物喝水
      for (let k = 0; k < 6; k++) {
        const a = Math.floor(k / 2) * TAU / 3 + .4 + TAU / 6 + (k % 2 ? .32 : -.32), s = .95 + .3 * random(11, id, k, 0);
        const m = new T.Mesh(reedGeo, reed.material); m.customDepthMaterial = reed.depth; m.receiveShadow = true;
        m.position.set(p.x + 1.82 * Math.cos(a), y + .05, p.z + 1.82 * Math.sin(a)); m.rotation.y = random(11, id, k, 1) * TAU; m.scale.setScalar(s);
        group.add(m);
      }
    }
  }
  return {
    group,
    set(sources, cells) {
      const k = sources.join(','); if (k === key) return; key = k; shown = [sources, cells];
      build(sources, cells);
    },
    addReeds(cards) {
      if (reed) return;
      reed = cardMaterial(cards.reed); reedGeo = crossGeometry();
      if (shown) build(...shown); // 卡片晚于池塘到达：按当前水源点重建一次
    },
    update(t) { uniforms.uTime.value = t; },
    setRain(v) { uniforms.uRain.value = v; },
    setTint(tint) { uniforms.uTint.value.copy(tint); },
    dispose() { group.clear(); water.dispose(); waterGeo.dispose(); rimCap.dispose(); rimSide.dispose(); rimGeo.dispose(); reed?.material.dispose(); reed?.depth.dispose(); reedGeo?.dispose(); },
  };
}
