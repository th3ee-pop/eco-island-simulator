// 事件纸签：捕食 / 饿死 / 出生，用 CSS2DRenderer 贴在地块上方。纸签不接收指针事件，不挡点击。
import * as T from 'three';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import type { Cell } from '../simulation.ts';
import type { Tag, TagKind } from './director.ts';
import { cellCenter, groundHeight } from './layout.ts';

const LABEL: Record<TagKind, string> = { kill: '捕食', starve: '饿死', birth: '出生' };
const LIFT = 2.2, RISE_PX = 10;
const TAG_H = 22, GAP = 4; // 与 style.css 里 .paper-tag 的固定高度一致；同一地块的纸签在屏幕上按 (高 + 4px) 往上错开

/** 纸签文字：同一地块同类多于 1 个时写成「饿死 ×3」。 */
export function tagText(t: Pick<Tag, 'kind' | 'count'>): string {
  return t.count > 1 ? `${LABEL[t.kind]} ×${t.count}` : LABEL[t.kind];
}

interface Live { obj: CSS2DObject; inner: HTMLElement; cell: number; slot: number; at: number; end: number; fadeIn: number; fadeOut: number; style: string }

export class Tags {
  private readonly renderer = new CSS2DRenderer();
  private readonly group = new T.Group();
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private live: Live[] = [];
  private readonly scene: T.Scene;

  constructor(container: HTMLElement, scene: T.Scene) {
    this.scene = scene;
    this.renderer.domElement.className = 'island-tags';
    container.append(this.renderer.domElement);
    scene.add(this.group);
  }

  /** 每张纸签在 startMs + t·duration 出现，停留 1 个 duration 后淡出；不清掉之前还在显示的纸签。 */
  show(tags: Tag[], cells: Cell[], startMs: number, durationMs: number): void {
    const fadeIn = Math.min(250, durationMs * .2), fadeOut = Math.min(400, durationMs * .3);
    for (const tag of tags) {
      const cell = cells[tag.cell]; if (!cell) continue;
      const at = startMs + tag.t * durationMs, end = at + durationMs;
      // 错开的格数：同一地块上那时仍在显示的纸签里，第一个空着的格
      const used = new Set(this.live.filter(l => l.cell === tag.cell && l.end + l.fadeOut > at).map(l => l.slot));
      let slot = 0; while (used.has(slot)) slot++;
      const outer = document.createElement('div'), inner = document.createElement('div');
      outer.className = 'paper-tag-anchor'; inner.className = `paper-tag ${tag.kind}`; inner.textContent = tagText(tag);
      outer.append(inner);
      const obj = new CSS2DObject(outer), p = cellCenter(cell);
      obj.center.set(.5, 1); obj.position.set(p.x, groundHeight(p) + LIFT, p.z); obj.visible = false;
      this.group.add(obj);
      this.live.push({ obj, inner, cell: tag.cell, slot, at, end, fadeIn, fadeOut, style: '' });
    }
  }

  clear(): void {
    for (const l of this.live) this.group.remove(l.obj); // CSS2DObject 被移除时自己把元素从 DOM 里摘掉
    this.live = [];
  }

  render(camera: T.Camera, nowMs: number): void {
    if (!this.live.length) return;
    let expired = false;
    for (const l of this.live) {
      if (nowMs >= l.end + l.fadeOut) { this.group.remove(l.obj); expired = true; continue; }
      l.obj.visible = nowMs >= l.at; if (!l.obj.visible) continue;
      const a = Math.min(1, (nowMs - l.at) / l.fadeIn), b = Math.max(0, Math.min(1, 1 - (nowMs - l.end) / l.fadeOut));
      // 屏幕上的错开量加在内层元素上，不动 CSS2DRenderer 管的外层定位；减少动效时只淡入淡出，不做上升位移
      const rise = (this.reduced ? 0 : (1 - a) * (1 - a) * RISE_PX) - l.slot * (TAG_H + GAP);
      const style = `${Math.min(a, b).toFixed(2)}|${rise.toFixed(1)}`;
      if (style === l.style) continue;
      l.style = style;
      l.inner.style.opacity = Math.min(a, b).toFixed(2);
      l.inner.style.transform = `translateY(${rise.toFixed(1)}px) rotate(-3deg)`;
    }
    if (expired) this.live = this.live.filter(l => nowMs < l.end + l.fadeOut);
    this.renderer.render(this.group as unknown as T.Scene, camera); // 只遍历纸签，不遍历整个场景
  }

  setSize(w: number, h: number): void { this.renderer.setSize(w, h); }

  dispose(): void {
    this.clear();
    this.scene.remove(this.group);
    this.renderer.domElement.remove();
  }
}
