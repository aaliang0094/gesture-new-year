import { formatCountdown, nextMidnight, remainingMs } from '../time/clock.js';

/**
 * 顶部氛围倒计时："距 2027 还有 12 天 05:32:10"
 * 纯展示，不触发任何演出；页面跨过零点后自动滚到下一年。
 */
export class CountdownClock {
  constructor(el) {
    this.el = el;
    this.timer = 0;
  }

  start() {
    this._render();
    this.timer = setInterval(() => this._render(), 250);
  }

  _render() {
    if (!this.el) return;
    const now = new Date();
    const target = nextMidnight(now);
    const r = formatCountdown(remainingMs(now, target));
    this.el.textContent = `距 ${target.getFullYear()} 还有 ${r.text}`;
  }

  stop() {
    clearInterval(this.timer);
    this.timer = 0;
  }
}
