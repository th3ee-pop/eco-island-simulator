/** 自动降级：按固定时间窗口统计平均帧时，超出预算就降一级。纯计算，不碰 three 和 DOM。 */
export type Level = 0|1|2|3|4;   // 0 全效果；1 渲染分辨率降到 .75；2 关阴影；3 草丛减半；4 简化海面

export class Governor {
  level: Level = 0;
  windowMs: number;
  budgetMs: number;
  private start = NaN;   // 当前窗口起点；NaN 表示还没开始
  private sum = 0;
  private count = 0;

  constructor(windowMs = 2000, budgetMs = 33.3) {
    this.windowMs = windowMs;
    this.budgetMs = budgetMs;
  }

  /** 记一帧。窗口满 windowMs 时结算一次：平均帧时超预算就降一级并返回新级别，否则返回 null；只降不升，到 4 为止。 */
  sample(frameMs: number, nowMs: number): Level|null {
    if (Number.isNaN(this.start)) this.start = nowMs;
    this.sum += frameMs; this.count++;
    if (nowMs - this.start < this.windowMs) return null;
    const slow = this.sum / this.count > this.budgetMs;
    this.sum = 0; this.count = 0; this.start = nowMs;
    if (!slow || this.level >= 4) return null;
    this.level = (this.level + 1) as Level;
    return this.level;
  }
}
