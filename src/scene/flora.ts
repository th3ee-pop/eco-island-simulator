// 纯计算：一块地的草量 → 植被外观（草丛高度、密度、枯黄、灌木阶段、野花、裸土）。不依赖 three。
import type { Snapshot } from '../simulation.ts';

export interface Flora { tuft: number; density: number; dry: number; shrub: 0 | 1 | 2 | 3; flowers: number; soil: number }

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smoothstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export function flora(grass: number, weather: Snapshot['weather']): Flora {
  const g = clamp(grass);
  return {
    tuft: clamp((g - .05) / .95),
    density: clamp(g / .8),
    dry: Math.min(1, 1 - smoothstep(.15, .55, g) + (weather === 'drought' ? .25 : 0)),
    shrub: g >= .6 ? 0 : g >= .4 ? 1 : g >= .2 ? 2 : 3,
    flowers: g >= .7 ? Math.round((g - .7) / .3 * 4) : 0,
    soil: 1 - smoothstep(.1, .5, g),
  };
}

/** 小树苗（鹿也啃）按灌木阶段变化：0 完整，1 略小略黄，2 更小且枯黄，3 消失。dry 是向枯黄色插值的比例。 */
export function sapling(shrub: Flora['shrub']): { scale: number; dry: number } {
  return [{ scale: 1, dry: 0 }, { scale: .85, dry: .4 }, { scale: .7, dry: .85 }, { scale: 0, dry: 1 }][shrub];
}
