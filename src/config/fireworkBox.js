/**
 * 烟花盲盒：稀有度配置、12 款图鉴与纯函数抽盒逻辑
 */

/** 稀有度配置：weight 为抽取权重（合计 100），color 为图鉴着色 */
export const RARITY = {
  common: { id: 'common', name: '普通', short: '普', weight: 55, color: '#cfe3ff' },
  rare: { id: 'rare', name: '稀有', short: '稀', weight: 32, color: '#9fd8ff' },
  ssr: { id: 'ssr', name: '传说', short: '传', weight: 13, color: '#ffd98a' },
};

/** 12 款烟花图鉴（style 对应 Fireworks 花型） */
export const FIREWORK_BOX = [
  { id: 'peony', name: '国色牡丹', rarity: 'common', style: 'peony', desc: '经典大牡丹，开年好彩头' },
  { id: 'ring', name: '花好月圆', rarity: 'common', style: 'ring', desc: '一圈圆满，岁岁团圆' },
  { id: 'willow', name: '金柳垂丝', rarity: 'common', style: 'willow', desc: '金色柳丝，缓缓垂落' },
  { id: 'double', name: '双喜临门', rarity: 'common', style: 'double', desc: '内外双层，好事成双' },
  { id: 'crackle', name: '星河碎屑', rarity: 'common', style: 'crackle', desc: '噼啪星屑，热闹非凡' },
  { id: 'strobe', name: '银花频闪', rarity: 'common', style: 'strobe', desc: '银色频闪，像雪落星空' },
  { id: 'crossette', name: '花开四瓣', rarity: 'rare', style: 'crossette', desc: '一分为四，八方来财' },
  { id: 'palm', name: '金棕榈', rarity: 'rare', style: 'palm', desc: '金色枝桠，霸气绽放' },
  { id: 'heart', name: '心动玫瑰', rarity: 'rare', style: 'heart', desc: '一颗红心，送给心上人' },
  { id: 'rainbow', name: '七彩祥云', rarity: 'rare', style: 'rainbow', desc: '七色流光，好运常伴' },
  { id: 'grand', name: '普天同庆', rarity: 'ssr', style: 'grand', desc: '压轴大礼花，满屏盛放' },
  { id: 'golden', name: '金龙献瑞', rarity: 'ssr', style: 'golden', desc: '金色龙焰，祥瑞降临' },
];

const RARITY_ORDER = ['common', 'rare', 'ssr'];
const VALID_IDS = new Set(FIREWORK_BOX.map((item) => item.id));

/**
 * 按稀有度权重随机抽一款（rng 可注入，默认 Math.random，返回 [0,1)）
 * 先按 RARITY 权重抽稀有度，再在该稀有度的款式里等概率抽取。
 * @param {() => number} [rng] 随机数函数
 * @returns {object} FIREWORK_BOX 中的一项
 */
export function pickBoxItem(rng = Math.random) {
  let r = typeof rng === 'function' ? Number(rng()) : 0;
  if (!Number.isFinite(r)) r = 0;
  r = Math.min(Math.max(r, 0), 1 - 1e-12);

  const total = RARITY_ORDER.reduce((sum, id) => sum + RARITY[id].weight, 0);
  let roll = r * total;
  let rarity = RARITY_ORDER[RARITY_ORDER.length - 1];
  for (const id of RARITY_ORDER) {
    if (roll < RARITY[id].weight) {
      rarity = id;
      break;
    }
    roll -= RARITY[id].weight;
  }

  const pool = FIREWORK_BOX.filter((item) => item.rarity === rarity);
  const frac = Math.min(Math.max(roll / RARITY[rarity].weight, 0), 1 - 1e-12);
  return pool[Math.floor(frac * pool.length)];
}

/**
 * 清洗已拥有 id 列表：仅保留 FIREWORK_BOX 中存在的 id，去重保序，非数组 → []
 * @param {unknown} input
 * @returns {string[]}
 */
export function sanitizeOwned(input) {
  if (!Array.isArray(input)) return [];
  const seen = new Set();
  const out = [];
  for (const id of input) {
    if (typeof id !== 'string' || !VALID_IDS.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * 收集进度：{ owned, total, complete }，owned 只统计有效且不重复的 id
 * @param {unknown} ownedIds
 * @returns {{ owned: number, total: number, complete: boolean }}
 */
export function boxProgress(ownedIds) {
  const total = FIREWORK_BOX.length;
  const owned = sanitizeOwned(ownedIds).length;
  return { owned, total, complete: total > 0 && owned >= total };
}
