/**
 * 天灯布幡祝福语（4 字，适合竖排书写）
 */
export const LANTERN_BLESSINGS = Object.freeze([
  '平安喜乐',
  '万事顺遂',
  '心想事成',
  '岁岁平安',
  '好运连连',
  '暴富暴美',
  '喜乐无忧',
  '前程似锦',
  '得偿所愿',
  '所愿皆成',
  '新年快乐',
  '顺风顺水',
  '阖家安康',
  '学业有成',
  '财源滚滚',
  '步步高升',
  '未来可期',
  '如愿以偿',
]);

/**
 * 随机取一条天灯祝福语，尽量不与上一条重复（纯函数，rng 可注入）
 * @param {() => number} [rng] 随机数函数，默认 Math.random
 * @param {string} [exclude] 上一条祝福语
 * @returns {string}
 */
export function pickLanternBlessing(rng = Math.random, exclude = '') {
  const others = LANTERN_BLESSINGS.filter((text) => text !== exclude);
  const pool = others.length > 0 ? others : LANTERN_BLESSINGS;
  const raw = typeof rng === 'function' ? Number(rng()) : Math.random();
  const v = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 1 - Number.EPSILON) : 0;
  return pool[Math.min(pool.length - 1, Math.floor(v * pool.length))];
}
