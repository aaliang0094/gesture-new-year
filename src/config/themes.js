/**
 * 主题配色
 * 颜色均为线性空间 RGB（可大于 1 以触发泛光）。
 * palette 顺序：0 亮主色、1 深主色、2 暖金/亮灯、3 点缀色、4 星芒
 */
export const THEMES = {
  gildedRed: {
    id: 'gildedRed',
    name: '鎏金红',
    swatch: 'linear-gradient(135deg, #ffe1a0 0%, #c72a22 100%)',
    accent: '#ffd98a',
    accentSoft: 'rgba(255, 217, 138, 0.22)',
    palette: [
      [1.45, 0.98, 0.42],
      [0.95, 0.2, 0.14],
      [1.3, 0.95, 0.35],
      [1.25, 0.25, 0.3],
      [1.9, 1.55, 1.0],
    ],
    star: [3.0, 2.2, 1.1],
    skyTop: [0.003, 0.01, 0.045],
    skyBottom: [0.01, 0.03, 0.08],
    haze: [0.04, 0.07, 0.10],
    nebulaA: [0.02, 0.06, 0.10],
    nebulaB: [0.03, 0.07, 0.06],
    auroraA: [0.07, 0.85, 0.2],
    auroraB: [0.07, 0.42, 0.28],
    snow: [0.5, 0.56, 0.64],
    bgMix: 0.35,
    textColor: '#fff0d8',
    textShadow: '0 1px 2px #000, 0 0 14px rgba(255, 196, 120, 0.55)',
  },
  violetNebula: {
    id: 'violetNebula',
    name: '紫霞星夜',
    swatch: 'linear-gradient(135deg, #e3ccff 0%, #6c4bc2 100%)',
    accent: '#d9c2ff',
    accentSoft: 'rgba(217, 194, 255, 0.22)',
    palette: [
      [0.78, 0.46, 1.35],
      [0.4, 0.2, 0.75],
      [1.4, 1.0, 0.55],
      [1.35, 0.4, 0.85],
      [1.95, 1.6, 1.3],
    ],
    star: [3.2, 2.3, 1.9],
    skyTop: [0.006, 0.004, 0.016],
    skyBottom: [0.022, 0.01, 0.03],
    haze: [0.1, 0.07, 0.18],
    nebulaA: [0.1, 0.04, 0.16],
    nebulaB: [0.04, 0.08, 0.16],
    auroraA: [0.06, 0.42, 0.36],
    auroraB: [0.34, 0.12, 0.48],
    snow: [0.42, 0.4, 0.5],
    bgMix: 0.85,
    textColor: '#f2e9ff',
    textShadow: '0 1px 2px #000, 0 0 14px rgba(200, 170, 255, 0.58)',
  },
  auroraIce: {
    id: 'auroraIce',
    name: '极光冰蓝',
    swatch: 'linear-gradient(135deg, #a8f5ff 0%, #3f6fd8 100%)',
    accent: '#a8ecff',
    accentSoft: 'rgba(168, 236, 255, 0.22)',
    palette: [
      [0.18, 0.7, 0.95],
      [0.07, 0.34, 0.62],
      [1.25, 1.45, 1.65],
      [0.45, 0.28, 1.15],
      [1.8, 2.05, 2.3],
    ],
    star: [2.8, 3.1, 3.4],
    skyTop: [0.002, 0.005, 0.013],
    skyBottom: [0.007, 0.02, 0.04],
    haze: [0.07, 0.12, 0.18],
    nebulaA: [0.03, 0.08, 0.16],
    nebulaB: [0.07, 0.03, 0.15],
    auroraA: [0.04, 0.35, 0.55],
    auroraB: [0.1, 0.14, 0.62],
    snow: [0.4, 0.46, 0.5],
    bgMix: 0.85,
    textColor: '#e2f5ff',
    textShadow: '0 1px 2px #000, 0 0 14px rgba(168, 236, 255, 0.6)',
  },
};

export const THEME_ORDER = ['gildedRed', 'violetNebula', 'auroraIce'];

const mixNum = (a, b, t) => a + (b - a) * t;
const mixArr = (a, b, t) => a.map((v, i) => mixNum(v, b[i], t));

/**
 * 插值两套主题（纯函数，可单测）
 * @param {object} a 起始主题
 * @param {object} b 目标主题
 * @param {number} t 0..1
 */
export function mixTheme(a, b, t) {
  const k = Math.min(1, Math.max(0, t));
  if (k <= 0) return { ...a, palette: a.palette.map((c) => [...c]), bgMix: a.bgMix ?? 0.5 };
  if (k >= 1) return { ...b, palette: b.palette.map((c) => [...c]), bgMix: b.bgMix ?? 0.5 };
  const pick = k < 0.5 ? a : b;
  return {
    palette: a.palette.map((c, i) => mixArr(c, b.palette[i], k)),
    star: mixArr(a.star, b.star, k),
    bgMix: mixNum(a.bgMix ?? 0.5, b.bgMix ?? 0.5, k),
    skyTop: mixArr(a.skyTop, b.skyTop, k),
    skyBottom: mixArr(a.skyBottom, b.skyBottom, k),
    haze: mixArr(a.haze, b.haze, k),
    nebulaA: mixArr(a.nebulaA, b.nebulaA, k),
    nebulaB: mixArr(a.nebulaB, b.nebulaB, k),
    auroraA: mixArr(a.auroraA, b.auroraA, k),
    auroraB: mixArr(a.auroraB, b.auroraB, k),
    snow: mixArr(a.snow, b.snow, k),
    accent: pick.accent,
    accentSoft: pick.accentSoft,
    textColor: pick.textColor,
    textShadow: pick.textShadow,
  };
}
