/** 长按蓄力参数（时间单位秒，位移单位像素） */
export const CHARGE = Object.freeze({
  startDelay: 0.25, // 秒：按下超过该时长且未拖动才开始蓄力
  fullTime: 1.4,    // 秒：从按下到蓄满的总时长
  moveCancel: 14,   // 像素：位移超过即取消（视为拖拽视角）
});

const clamp01 = (v) => Math.min(1, Math.max(0, v));

const validPower = (power) => (typeof power === 'number' && Number.isFinite(power) ? clamp01(power) : 0);

/**
 * 已按住 elapsed 秒时的蓄力值 0..1（elapsed <= startDelay 或非法 → 0；>= fullTime → 1；中间线性）
 * @param {number} elapsed 已按住时长（秒）
 * @param {{ startDelay?: number, fullTime?: number }} [cfg] 蓄力参数，缺省使用 CHARGE
 * @returns {number} 蓄力值 0..1
 */
export function chargePower(elapsed, cfg = CHARGE) {
  if (typeof elapsed !== 'number' || !Number.isFinite(elapsed)) return 0;
  const c = cfg && typeof cfg === 'object' ? cfg : CHARGE;
  const start = Number.isFinite(c.startDelay) ? Math.max(0, c.startDelay) : CHARGE.startDelay;
  const full = Number.isFinite(c.fullTime) ? Math.max(0, c.fullTime) : CHARGE.fullTime;
  if (elapsed <= start) return 0;
  if (elapsed >= full) return 1;
  return clamp01((elapsed - start) / (full - start));
}

/**
 * 蓄力值 → 烟花规模倍率：1 .. 2.1（越界与非法输入夹到合法范围）
 * @param {number} power 蓄力值 0..1
 * @returns {number} 规模倍率 1..2.1
 */
export function chargeScale(power) {
  return 1 + 1.1 * validPower(power);
}

/**
 * 蓄力值 → 花型：< 1/3 'peony'；1/3 ≤ power < 2/3 'double'；否则 'grand'（非法输入按 0 处理）
 * @param {number} power 蓄力值 0..1
 * @returns {'peony' | 'double' | 'grand'} 烟花花型
 */
export function chargedStyle(power) {
  const p = validPower(power);
  if (p < 1 / 3) return 'peony';
  if (p < 2 / 3) return 'double';
  return 'grand';
}
