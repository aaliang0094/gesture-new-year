import { rasterizeWishSample, rasterizeYearSample } from './textRaster.js';

/**
 * 跨年演出编排：
 * 开场礼炮 → 「2027」造型烟花 → 两侧烘托 → 压轴大礼花在正中炸开 → 火星汇聚成愿望语 + 署名定格夜空
 * 由引擎每帧调用 update(dt) 驱动时间线，可随时 stop() 中止（已定格的文字不清除）。
 */
export class NewYearShow {
  constructor({ fireworks, skyWish, onStateChange, center = { x: 0, y: 10.2, z: -1.5 } }) {
    this.fireworks = fireworks;
    this.skyWish = skyWish;
    this.onStateChange = onStateChange || (() => {});
    this.center = center;
    this.active = false;
    this.t = 0;
    this.cursor = 0;
    this.schedule = [];
  }

  /** 准备演出素材：年份大字点阵 + 愿望语 / 署名点阵（需要 DOM canvas） */
  prepare(wish, year) {
    let yearSample = null;
    let wishSample = null;
    try {
      yearSample = rasterizeYearSample(String(year));
    } catch (err) {
      console.warn('年份点阵生成失败：', err);
    }
    try {
      wishSample = rasterizeWishSample(wish?.message, wish?.from);
    } catch (err) {
      console.warn('愿望点阵生成失败：', err);
    }
    return { yearSample, wishSample };
  }

  start({ yearSample = null } = {}) {
    if (this.active) return;
    this.active = true;
    this.t = 0;
    this.cursor = 0;
    this.skyWish?.hide();

    const events = [];
    const at = (time, fn) => events.push({ at: time, fn });
    const fw = this.fireworks;

    // 开场礼炮：九发不同花型在 1.5 秒内接连升空
    const opening = [
      [0.0, 'peony', 0],
      [0.16, 'ring', -1],
      [0.3, 'willow', 1],
      [0.48, 'double', 0],
      [0.64, 'crackle', -1],
      [0.82, 'peony', 1],
      [1.02, 'strobe', 0],
      [1.24, 'willow', -1],
      [1.46, 'palm', 1],
    ];
    for (const [t0, style, side] of opening) at(t0, () => fw.launch(style, side));

    // 「2027」造型烟花
    if (yearSample && yearSample.count > 0) {
      at(2.4, () => fw.launchText(yearSample));
    }

    // 两侧持续烘托
    const sideBursts = [
      [2.4, 'willow', -1],
      [2.75, 'ring', 1],
      [3.3, 'peony', -1],
      [3.65, 'double', 1],
      [4.2, 'crackle', -1],
      [4.55, 'strobe', 1],
      [4.7, 'crossette', -1],
      [5.1, 'palm', 1],
      [5.6, 'ring', -1],
    ];
    for (const [t0, style, side] of sideBursts) at(t0, () => fw.launch(style, side));

    // 压轴大礼花在夜空正中炸开，同时金色烟花瀑布从高空倾泻 → 约 0.73 秒后火星汇聚成愿望语 + 署名 → 定格 1 秒 → 淡出消失
    at(6.6, () => {
      fw.launchAt(this.center, 'grand');
      fw.launchWaterfall?.();
    });
    at(7.33, () => this.skyWish?.reveal({ duration: 1.2, hold: 1.0, fade: 0.6 }));

    // 定格之后两侧柔和伴放
    const tailBursts = [
      [7.6, 'peony', -1],
      [7.85, 'ring', 1],
      [8.3, 'willow', -1],
      [8.55, 'double', 1],
      [9.0, 'crackle', -1],
      [9.25, 'strobe', 1],
      [9.7, 'peony', -1],
      [9.95, 'ring', 1],
      [10.25, 'grand', 0],
    ];
    for (const [t0, style, side] of tailBursts) at(t0, () => fw.launch(style, side));

    at(11.8, () => this.stop());

    events.sort((a, b) => a.at - b.at);
    this.schedule = events;
    this.onStateChange('playing');
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    this.schedule = [];
    this.cursor = 0;
    this.onStateChange('idle');
  }

  update(dt) {
    if (!this.active) return;
    this.t += dt;
    while (this.active && this.cursor < this.schedule.length && this.schedule[this.cursor].at <= this.t) {
      const ev = this.schedule[this.cursor];
      this.cursor++;
      ev.fn();
    }
  }
}
