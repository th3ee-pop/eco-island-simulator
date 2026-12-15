// 纸板卡片贴图：每张卡是一张 512×512 的 SVG，套上奶白剪纸边和纸纹；public/art/manifest.json 里列出的名字改用 PNG。
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PropKind } from './layout.ts';

export type CardName = PropKind | 'tuftA' | 'tuftB' | 'tuftC' | 'flower' | 'bush' | 'bushSparse' | 'twigs' | 'sapling' | 'reed' | 'flag';

function mulberry(seed: number) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

/** 画在 200×200 的画布上，输出 512×512；滤镜：外扩 3 的奶白剪纸边 + 纸纹颗粒。地面线约在 y = 188。 */
const wrap = (inner: string, seed: number) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="512" height="512"><defs>
<filter id="p" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">
<feMorphology in="SourceAlpha" operator="dilate" radius="3" result="d"/>
<feFlood flood-color="#fbf5e6" result="f"/><feComposite in="f" in2="d" operator="in" result="border"/>
<feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="${seed}" result="n"/>
<feColorMatrix in="n" type="matrix" values="0 0 0 0 0.16  0 0 0 0 0.1  0 0 0 0 0.04  0.3 0.3 0 0 -0.27" result="g0"/>
<feComposite in="g0" in2="d" operator="in" result="grain"/>
<feMerge><feMergeNode in="border"/><feMergeNode in="SourceGraphic"/><feMergeNode in="grain"/></feMerge>
</filter></defs><g filter="url(#p)">${inner}</g></svg>`;

const c = (x: number, y: number, r: number, f: string) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"/>`;
const f1 = (v: number) => v.toFixed(1);

function pine() {
  let s = `<rect x="93" y="146" width="14" height="42" fill="#7a4a2c"/><rect x="100" y="146" width="7" height="42" fill="#5e3820"/>`;
  for (let i = 4; i >= 0; i--) {
    const top = 10 + i * 27, bot = top + 50, half = 22 + i * 10, n = 6;
    const pts: number[][] = [[100, top], [100 + half, bot]];
    for (let k = 1; k < n; k++) pts.push([100 + half - (2 * half) * k / n, bot - (k % 2 ? 9 : 0)]);
    pts.push([100 - half, bot]);
    s += `<polygon points="${pts.map(p => p.join(',')).join(' ')}" fill="${i % 2 ? '#3f7a52' : '#2f6146'}"/>`;
    s += `<polygon points="100,${top} ${100 + half},${bot} 100,${bot - 9}" fill="#0c2a1c" opacity=".16"/>`;
    s += `<path d="M${100 - half * .55},${bot - 16} L${100 - half * .2},${bot - 30}" stroke="#6fa56a" stroke-width="2.4" stroke-linecap="round" opacity=".8"/>`;
  }
  return wrap(s, 7);
}

function oak() {
  let s = `<path d="M91,188 L96,128 L104,128 L109,188Z" fill="#8a5a35"/><path d="M100,128 L104,128 L109,188 L100,188Z" fill="#6c4326"/>`;
  s += `<g fill="none" stroke="#8a5a35" stroke-width="5" stroke-linecap="round"><path d="M100,134 L78,108"/><path d="M100,134 L122,108"/></g>`;
  s += c(66, 98, 31, '#4f8d4c') + c(134, 98, 31, '#4f8d4c') + c(100, 108, 32, '#5f9e55') + c(100, 76, 46, '#5f9e55') + c(82, 56, 29, '#78b262') + c(120, 55, 27, '#78b262');
  const r = mulberry(4);
  for (let i = 0; i < 26; i++) {
    const a = r() * Math.PI * 2, d = r() * 48, x = f1(100 + Math.cos(a) * d * 1.15), y = f1(80 + Math.sin(a) * d * .85);
    s += `<ellipse cx="${x}" cy="${y}" rx="5" ry="2.6" transform="rotate(${(r() * 120 - 60).toFixed(0)} ${x} ${y})" fill="${i % 5 ? '#a4cf73' : '#eaa64a'}" opacity=".9"/>`;
  }
  return wrap(s, 9);
}

function birch() {
  let s = `<path d="M95,188 L97,58 L103,58 L106,188Z" fill="#f4efe4"/><path d="M100,58 L103,58 L106,188 L101,188Z" fill="#dcd6c8"/>`;
  s += `<g fill="none" stroke="#f4efe4" stroke-width="3" stroke-linecap="round"><path d="M99,104 L80,84"/><path d="M101,92 L120,74"/></g>`;
  for (const [y, w] of [[176, 7], [158, 5], [138, 8], [121, 5], [101, 6]]) s += `<rect x="${y % 2 ? 96 : 99}" y="${y}" width="${w}" height="2.6" fill="#3b3530"/>`;
  s += `<ellipse cx="100" cy="66" rx="40" ry="50" fill="#86b75d"/><ellipse cx="78" cy="86" rx="22" ry="26" fill="#9cc46a"/><ellipse cx="122" cy="80" rx="22" ry="28" fill="#9cc46a"/><ellipse cx="100" cy="40" rx="24" ry="26" fill="#b5d67a"/>`;
  const r = mulberry(6);
  for (let i = 0; i < 22; i++) { const a = r() * 6.283, d = r() * 40; s += c(+f1(100 + Math.cos(a) * d * .9), +f1(68 + Math.sin(a) * d * 1.1), 2.6, i % 4 ? '#d2e696' : '#f0d36a'); }
  return wrap(s, 19);
}

function palm() {
  let s = `<path d="M90,188 C92,150 100,100 110,60 L119,62 C109,102 102,150 103,188Z" fill="#b08850"/>`;
  for (let y = 176; y > 70; y -= 13) { const x = 96 + (188 - y) * .13; s += `<path d="M${f1(x - 6)},${y} L${f1(x + 8)},${y - 3}" stroke="#86643a" stroke-width="2" stroke-linecap="round"/>`; }
  const fronds: [number, number, string][] = [[186, 66, '#4f9a52'], [176, 98, '#6cb45e'], [150, 24, '#6cb45e'], [36, 68, '#4f9a52'], [48, 102, '#6cb45e'], [80, 22, '#4f9a52']];
  for (const [x, y, col] of fronds) {
    const mx = (114 + x) / 2, my = Math.min(56, y) - 18;
    s += `<path d="M114,58 Q${mx},${my} ${x},${y} Q${mx},${my + 20} 114,58Z" fill="${col}"/><path d="M114,58 Q${mx},${my + 9} ${x},${y}" stroke="#2f6b3c" stroke-width="1.6" fill="none"/>`;
  }
  return wrap(s + c(109, 66, 6, '#7a5230') + c(119, 67, 6, '#6a4526') + c(114, 72, 5.5, '#7a5230'), 21);
}

const rock = () => wrap(`
<polygon points="26,188 42,124 82,94 130,98 168,130 178,188" fill="#8d8f8a"/>
<polygon points="42,124 82,94 130,98 120,132 70,138" fill="#b9bbb2"/>
<polygon points="120,132 130,98 168,130 178,188 132,188" fill="#6c6f6c"/>
<path d="M70,138 L64,188 M120,132 L132,188" stroke="#5f625f" stroke-width="1.6" fill="none" opacity=".6"/>
<path d="M46,120 C58,98 80,86 100,90 C116,88 132,94 140,104 C124,104 112,112 96,107 C80,114 62,114 46,120Z" fill="#7fae5c"/>
${c(78, 102, 2.4, '#c5e08c')}${c(108, 98, 2, '#c5e08c')}`, 11);

const rockSmall = () => wrap(`
<path d="M34,188 C32,156 56,132 88,134 C118,134 138,158 136,188Z" fill="#9a9c95"/>
<path d="M48,150 C58,138 78,134 96,138 C82,144 66,148 48,150Z" fill="#c3c5bc"/>
<path d="M118,188 C118,168 134,156 152,158 C170,160 178,174 176,188Z" fill="#7f827b"/>
<path d="M130,166 C138,160 150,158 160,162 C150,164 140,166 130,166Z" fill="#a9aba3"/>
<path d="M40,170 C52,160 66,158 76,162 C64,166 52,168 40,170Z" fill="#7fae5c"/>`, 23);

const mushroom = () => wrap(`
<path d="M80,188 L84,128 L104,128 L108,188Z" fill="#f3ead2"/><path d="M96,128 L104,128 L108,188 L98,188Z" fill="#dcd0b0"/>
<path d="M48,132 C50,88 142,88 144,132 C122,140 70,140 48,132Z" fill="#d4553f"/>
<path d="M60,128 C80,134 114,134 132,128 C114,138 78,138 60,128Z" fill="#a93c2c"/>
${c(76, 112, 6, '#fbf3e0')}${c(102, 102, 7, '#fbf3e0')}${c(124, 116, 5, '#fbf3e0')}${c(90, 122, 3.5, '#fbf3e0')}
<path d="M140,188 L142,158 L152,158 L155,188Z" fill="#f3ead2"/>
<path d="M124,160 C126,136 168,136 170,160 C156,165 138,165 124,160Z" fill="#e0763c"/>
${c(140, 150, 3.4, '#fbf3e0')}${c(155, 147, 3, '#fbf3e0')}
<path d="M40,188 C52,176 62,180 70,188Z M112,188 C120,178 130,180 136,188Z" fill="#6fa758"/>`, 25);

const log = () => wrap(`
<path d="M26,140 L168,138 L170,186 L28,188 C18,182 16,146 26,140Z" fill="#9a6a3f"/>
<path d="M30,150 L160,148 M34,164 L150,163 M30,178 L162,176" stroke="#6f4826" stroke-width="2" fill="none" opacity=".7"/>
<path d="M84,140 L80,120 L90,118 L94,139Z" fill="#8a5a35"/>
<ellipse cx="168" cy="162" rx="14" ry="24" fill="#e3c08a"/>
<ellipse cx="168" cy="162" rx="8" ry="14" fill="none" stroke="#b88c58" stroke-width="2"/><ellipse cx="168" cy="162" rx="3" ry="5" fill="#b88c58"/>
<path d="M40,142 C56,132 74,134 82,140 C70,142 54,142 40,142Z M110,140 C122,132 138,134 146,139 C134,141 120,141 110,140Z" fill="#7fae5c"/>`, 27);

const stump = () => wrap(`
<path d="M64,188 L70,118 L130,118 L136,188Z" fill="#8a5a35"/><path d="M100,118 L130,118 L136,188 L104,188Z" fill="#74482a"/>
<path d="M64,188 C52,186 42,188 34,188 C46,180 56,176 68,172Z M136,188 C150,186 160,188 168,188 C156,180 144,176 132,172Z" fill="#7a4d2c"/>
<path d="M80,130 L78,184 M96,126 L95,186 M116,128 L118,184" stroke="#5e3820" stroke-width="2" fill="none" opacity=".6"/>
<ellipse cx="100" cy="118" rx="30" ry="10" fill="#e3c08a"/>
<ellipse cx="100" cy="118" rx="20" ry="6.5" fill="none" stroke="#b88c58" stroke-width="1.6"/><ellipse cx="100" cy="118" rx="9" ry="3" fill="none" stroke="#b88c58" stroke-width="1.6"/>
${c(88, 106, 4, '#7fae5c')}${c(96, 104, 3, '#9cc46a')}`, 29);

/** 草丛用浅灰白画，实际颜色由每簇的实例色决定（绿 → 草黄）。 */
function blades(spec: [number, number, number, string][], seed: number) {
  let s = '';
  for (const [a, h, w, f] of spec)
    s += `<path transform="rotate(${a} 100 188)" d="M${100 - w},188 C${100 - w * .7},${188 - h * .5} ${100 - w * .3},${188 - h * .8} 100,${188 - h} C${100 + w * .3},${188 - h * .8} ${100 + w * .7},${188 - h * .5} ${100 + w},188Z" fill="${f}"/>`;
  return wrap(s, seed);
}
const L = '#ffffff', M = '#dedede', D = '#c4c4c4';
const tuftA = () => blades([[-34, 62, 7, L], [-18, 84, 7, M], [0, 100, 7, L], [16, 86, 7, M], [32, 64, 7, L], [-8, 60, 7, D], [8, 56, 6, D]], 15);
const tuftB = () => blades([[-14, 120, 4.5, M], [-6, 150, 4.5, L], [4, 134, 4.5, M], [12, 112, 4.5, L], [-22, 90, 4, D], [22, 96, 4, D], [0, 80, 4, D]], 31);
const tuftC = () => blades([[-58, 70, 9, L], [-40, 80, 9, M], [-20, 72, 9, L], [0, 66, 9, M], [22, 74, 9, L], [42, 78, 9, M], [60, 66, 9, L], [-6, 44, 8, D], [14, 46, 8, D]], 33);

function flower() {
  const bloom = (x: number, y: number, petal: string, mid: string) => {
    let s = '';
    for (let k = 0; k < 5; k++) { const a = k / 5 * 6.283; s += c(+f1(x + Math.cos(a) * 9), +f1(y + Math.sin(a) * 9), 7.5, petal); }
    return s + c(x, y, 5.5, mid);
  };
  let s = `<g fill="none" stroke="#5d8f45" stroke-width="3.4" stroke-linecap="round"><path d="M100,188 C96,160 74,140 68,110"/><path d="M100,188 C102,150 108,110 112,78"/><path d="M100,188 C112,170 138,150 146,122"/></g>`;
  s += `<path d="M100,188 C84,170 80,160 82,150 C92,160 98,172 100,188Z M102,188 C120,170 126,162 126,152 C114,162 106,172 102,188Z" fill="#6fa758"/>`;
  return wrap(s + bloom(68, 106, '#fdfaf0', '#f2b63a') + bloom(112, 74, '#f2a3b6', '#fbe7a1') + bloom(146, 118, '#f5cf4a', '#e3762f'), 35);
}

function bush() {
  let s = c(56, 152, 34, '#4f8d4c') + c(144, 154, 33, '#4f8d4c') + c(100, 136, 44, '#62a257') + c(80, 166, 26, '#78b262') + c(124, 168, 26, '#78b262');
  s += `<rect x="24" y="168" width="152" height="20" rx="6" fill="#4f8d4c"/>`;
  for (const [x, y] of [[70, 130], [104, 112], [132, 138], [92, 150], [118, 160], [54, 156]]) s += c(x, y, 5.2, '#fdf6e3') + c(x, y, 2, '#eeb23c');
  return wrap(s, 13);
}
const branches = `<g fill="none" stroke="#7a5a3a" stroke-width="4.5" stroke-linecap="round"><path d="M100,188 L98,140 L74,108"/><path d="M98,150 L130,112 L146,94"/><path d="M98,140 L104,92"/><path d="M84,122 L66,124"/><path d="M130,112 L134,90"/><path d="M100,188 L62,150 L44,140"/><path d="M100,188 L146,156 L160,140"/></g>`;
function bushSparse() {
  let s = branches + c(70, 150, 24, '#7fa456') + c(132, 146, 22, '#86aa5c') + c(104, 118, 20, '#97b565') + c(56, 168, 16, '#8aa95a');
  const r = mulberry(8);
  for (let i = 0; i < 14; i++) s += `<ellipse cx="${f1(50 + r() * 100)}" cy="${f1(96 + r() * 80)}" rx="5" ry="2.8" fill="${i % 3 ? '#c9b36a' : '#a7b864'}"/>`;
  return wrap(s, 37);
}
function twigs() {
  let s = branches;
  const r = mulberry(12);
  for (let i = 0; i < 5; i++) s += `<ellipse cx="${f1(60 + r() * 80)}" cy="${f1(100 + r() * 70)}" rx="4.5" ry="2.4" fill="#b99a5a"/>`;
  return wrap(s + `<path d="M60,188 C70,182 84,182 92,188Z M108,188 C118,184 130,184 138,188Z" fill="#b99a5a"/>`, 39);
}
function sapling() {
  let s = `<path d="M98,188 C97,150 101,110 99,64 L102,64 C104,110 101,150 103,188Z" fill="#8a5a35"/>`;
  s += `<g fill="none" stroke="#8a5a35" stroke-width="2.4" stroke-linecap="round"><path d="M100,128 L78,112"/><path d="M100,104 L124,90"/></g>`;
  const leaf = (x: number, y: number, a: number, col: string) => `<ellipse cx="${x}" cy="${y}" rx="13" ry="7" transform="rotate(${a} ${x} ${y})" fill="${col}"/>`;
  s += leaf(74, 108, -30, '#6fa758') + leaf(128, 86, 30, '#78b262') + leaf(90, 64, -50, '#5f9e55') + leaf(110, 58, 40, '#78b262') + leaf(100, 48, 90, '#8dbf66') + leaf(84, 92, 20, '#8dbf66') + leaf(118, 108, -20, '#6fa758');
  return wrap(s, 41);
}
function reed() {
  let s = '';
  for (const [x, top, lean, col] of [[78, 70, -14, '#6d9a52'], [94, 30, -4, '#5f8c48'], [108, 46, 6, '#7aa35a'], [124, 82, 16, '#6d9a52'], [86, 104, -24, '#8db466'], [116, 96, 26, '#8db466']] as [number, number, number, string][])
    s += `<path d="M${x - 3},188 Q${x + lean * .3},${(top + 188) / 2} ${x + lean},${top} Q${x + lean * .3 + 3},${(top + 188) / 2} ${x + 3},188Z" fill="${col}"/>`;
  for (const [x, y] of [[92, 40], [111, 56], [80, 80]]) s += `<rect x="${x - 4.5}" y="${y}" width="9" height="26" rx="4.5" fill="#7a4f2e"/><path d="M${x},${y} L${x},${y - 10}" stroke="#7a4f2e" stroke-width="2"/>`;
  return wrap(s, 43);
}
const flag = () => wrap(`
<rect x="97" y="30" width="6" height="158" fill="#8a5a35"/>${c(100, 28, 5, '#e3c08a')}
<path d="M103,34 L176,56 L103,80Z" fill="#e2603f"/><path d="M103,47 L148,56 L103,66Z" fill="#f6c34a"/>`, 45);

/** 营火的火焰（不在 CardName 里，由布景自己持有和释放）。 */
export const FLAME_SVG = wrap(`
<path d="M100,188 C60,182 56,142 78,110 C82,130 90,134 94,122 C90,90 110,68 118,38 C128,78 152,110 144,150 C140,176 124,188 100,188Z" fill="#f08a2c"/>
<path d="M100,186 C76,180 74,152 88,132 C92,146 98,148 102,138 C102,118 110,104 116,88 C124,116 138,136 132,160 C128,178 116,186 100,186Z" fill="#fbd250"/>
<path d="M100,184 C88,180 86,166 94,156 C98,164 104,162 108,152 C114,164 118,176 100,184Z" fill="#fff4c2"/>`, 47);

const SVG: Record<CardName, () => string> = {
  pine, oak, birch, palm, rock, rockSmall, mushroom, log, stump,
  tuftA, tuftB, tuftC, flower, bush, bushSparse, twigs, sapling, reed, flag,
};
export const CARD_NAMES = Object.keys(SVG) as CardName[];

/** 外部 PNG 放进纸板：按不透明区域裁边、底边对齐到 479/512、加一圈奶白剪纸边。背景不透明时拒绝。 */
function drawCustom(g: CanvasRenderingContext2D, img: HTMLImageElement) {
  const m = document.createElement('canvas'); m.width = img.width; m.height = img.height;
  const mg = m.getContext('2d', { willReadFrequently: true })!; mg.drawImage(img, 0, 0);
  const d = mg.getImageData(0, 0, m.width, m.height).data, W = m.width, H = m.height;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) throw new RangeError('图片是全透明的');
  if (x0 === 0 && y0 === 0 && x1 === W - 1 && y1 === H - 1 && d[3] > 250 && d[(W - 1) * 4 + 3] > 250) throw new RangeError('图片没有透明背景');
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, k = Math.min(468 / bw, 452 / bh), w = bw * k, h = bh * k, dx = (512 - w) / 2, dy = 479 - h;
  const sil = document.createElement('canvas'); sil.width = sil.height = 512;
  const sg = sil.getContext('2d')!; sg.drawImage(m, x0, y0, bw, bh, dx, dy, w, h);
  sg.globalCompositeOperation = 'source-in'; sg.fillStyle = '#fbf5e6'; sg.fillRect(0, 0, 512, 512);
  for (let a = 0; a < 20; a++) g.drawImage(sil, Math.cos(a / 20 * 6.283) * 8, Math.sin(a / 20 * 6.283) * 8);
  g.drawImage(m, x0, y0, bw, bh, dx, dy, w, h);
}

function canvasTexture(canvas: HTMLCanvasElement): T.CanvasTexture {
  const tex = new T.CanvasTexture(canvas); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
  return tex;
}
async function drawSvg(g: CanvasRenderingContext2D, svg: string) {
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await img.decode(); g.drawImage(img, 0, 0, 512, 512);
}
/** 同步拿到贴图，SVG 解码完成后再画上去（用于营火这类不在卡片表里的小贴图）。 */
export function svgTexture(svg: string): T.CanvasTexture {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 512;
  const tex = canvasTexture(canvas);
  drawSvg(canvas.getContext('2d')!, svg).then(() => { tex.needsUpdate = true; }, e => console.warn('贴图未能绘制', e));
  return tex;
}

async function card(name: CardName, png: boolean): Promise<T.CanvasTexture> {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 512;
  const g = canvas.getContext('2d')!;
  if (png) {
    try {
      const img = new Image(); img.src = `${import.meta.env.BASE_URL}art/${name}.png`; await img.decode();
      drawCustom(g, img); return canvasTexture(canvas);
    } catch (e) {
      g.clearRect(0, 0, 512, 512);
      console.warn(`art/${name}.png 没有采用，改用内置纸卡：${e instanceof Error ? e.message : e}`);
    }
  }
  await drawSvg(g, SVG[name]());
  return canvasTexture(canvas);
}

async function manifest(): Promise<string[]> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}art/manifest.json`);
    if (!res.ok) return [];
    const list: unknown = await res.json();
    return Array.isArray(list) ? list.filter((n): n is string => typeof n === 'string') : [];
  } catch { return []; }
}

/** 全部卡片贴图：manifest.json 里列出的名字读 public/art/<name>.png，其余用代码画的 SVG。 */
export async function loadCards(): Promise<Record<CardName, T.Texture>> {
  const png = new Set(await manifest());
  const list = await Promise.all(CARD_NAMES.map(n => card(n, png.has(n))));
  const out = {} as Record<CardName, T.Texture>;
  CARD_NAMES.forEach((n, i) => { out[n] = list[i]; });
  return out;
}

// 实例色同时乘到自发光上：草丛贴图是浅灰白，靠实例色上绿/黄，自发光也要跟着变色，否则会发白
const tintEmissive = (s: { fragmentShader: string }) => {
  s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef USE_COLOR\ntotalEmissiveRadiance *= vColor.rgb;\n#endif');
};
/** 卡片材质：镂空、双面、带自发光的纸面；另配镂空的阴影深度材质。 */
export function cardMaterial(tex: T.Texture): { material: T.MeshLambertMaterial; depth: T.MeshDepthMaterial } {
  const material = new T.MeshLambertMaterial({ map: tex, alphaTest: .4, side: T.DoubleSide, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: .32 });
  material.onBeforeCompile = tintEmissive;
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: tex, alphaTest: .4, side: T.DoubleSide });
  return { material, depth };
}

/** 十字交叉的两片 1×1 卡片，底边（画里的地面线）在 y = 0；实例按 (宽, 高, 宽) 缩放。 */
export function crossGeometry(): T.BufferGeometry {
  const a = new T.PlaneGeometry(1, 1).translate(0, .45, 0), b = a.clone().rotateY(Math.PI / 2);
  const g = mergeGeometries([a, b])!; a.dispose(); b.dispose();
  return g;
}
/** 单片 1×1 卡片（旗子这类只该从一面看的东西）。 */
export function flatGeometry(): T.BufferGeometry { return new T.PlaneGeometry(1, 1).translate(0, .45, 0); }
