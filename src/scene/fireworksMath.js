/**
 * 烟花纯函数（不依赖 three / DOM，可单测）
 */

export const P_KIND = Object.freeze({
  normal: 0,
  ember: 1,
  strobe: 2,
  formation: 3,
});

export const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/** 光丝拖尾长度（世界单位）：随速度增大，夹在 [0, maxLen] */
export function streakLength(speed, { trailTime = 0.085, trailScale = 1, maxLen = 2.4 } = {}) {
  return clamp(Math.abs(speed) * trailTime * trailScale, 0, maxLen);
}

/** 白热过曝权重：爆炸瞬间 1 → 快速衰减到 0 */
export function hotFlash(age, decay = 9) {
  return Math.exp(-clamp(age, 0, 1) * decay);
}

/** 余烬混合权重：寿命后段（age > start）逐渐转向暗红余烬色，返回 0..1 */
export function emberMix(age, { start = 0.6, end = 1.0 } = {}) {
  if (age <= start) return 0;
  const t = clamp((age - start) / Math.max(1e-6, end - start), 0, 1);
  return t * t * (3 - 2 * t);
}

/** 亮度衰减：剩余寿命比 ratio（1 → 0）的幂曲线 */
export function brightnessAt(ratio, fadePow = 1.35) {
  return Math.pow(clamp(ratio, 0, 1), fadePow);
}

/** 主火花进入生命后 25% 时，是否碎出余烬子粒子 */
export function shouldSpawnEmber(ratio, chance, rnd) {
  return chance > 0 && ratio <= 0.25 && rnd < chance;
}

/** 十字裂变时间（秒）：飞行约 0.8s 后一分为四 */
export function splitSchedule(rnd, { delay = 0.82 } = {}) {
  return delay + (rnd - 0.5) * 0.14;
}

/** 爆炸声延迟（秒）：由爆炸距离决定，声音比光慢 */
export function soundDelay(dist, { speed = 140, min = 0.05, max = 0.25 } = {}) {
  return clamp(dist / speed, min, max);
}
