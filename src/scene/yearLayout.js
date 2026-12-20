import { TAU, mulberry32 } from '../utils/random.js';

/**
 * 粒子年份雕塑布局（纯函数，不依赖 three / DOM，可单测）
 *
 * - cluster：从文字蒙版亮像素中采样 count 个点，映射到世界坐标的竖直平面
 * - scatter：扁平球壳星云（固定种子，保证 2026 / 2027 两套布局的散点完全一致，变形不跳变）
 *
 * @param {number} count 粒子总数
 * @param {{ mask?:Uint8Array, width?:number, height?:number, worldWidth?:number, centerY?:number, depth?:number, seed?:number }} opts
 */
export function generateYearLayout(
  count,
  { mask = null, width = 0, height = 0, worldWidth = 7.2, centerY = 5.2, depth = 0.5, seed = 20261231 } = {}
) {
  const n = Math.max(0, Math.floor(count));
  const cluster = new Float32Array(n * 3);
  const scatter = new Float32Array(n * 3);
  const tint = new Float32Array(n);
  const size = new Float32Array(n);
  const phase = new Float32Array(n);
  const delay = new Float32Array(n);

  const rScatter = mulberry32(7);
  const rPick = mulberry32(seed);
  const rAttr = mulberry32(seed ^ 0x9e3779b9);

  const lit = [];
  if (mask && width > 0 && height > 0) {
    const len = Math.min(mask.length, width * height);
    for (let i = 0; i < len; i++) if (mask[i] >= 130) lit.push(i);
  }
  const scale = lit.length > 0 ? worldWidth / Math.max(1, width) : 1;
  const cy = height / 2;

  for (let i = 0; i < n; i++) {
    const i3 = i * 3;
    // 星云散点：扁平球壳
    const u = rScatter() * 2 - 1;
    const phi = rScatter() * TAU;
    const s = Math.sqrt(1 - u * u);
    const shell = 6.2 + 5.8 * Math.pow(rScatter(), 0.7);
    scatter[i3] = Math.cos(phi) * s * shell;
    scatter[i3 + 1] = centerY + u * shell * 0.55;
    scatter[i3 + 2] = Math.sin(phi) * s * shell;

    if (lit.length > 0) {
      const px = lit[Math.floor(rPick() * lit.length)];
      const x = (px % width) + (rPick() - 0.5);
      const y = Math.floor(px / width) + (rPick() - 0.5);
      cluster[i3] = (x - width / 2) * scale;
      cluster[i3 + 1] = centerY - (y - cy) * scale;
      cluster[i3 + 2] = (rPick() * 2 - 1) * depth;
    } else {
      cluster[i3] = scatter[i3];
      cluster[i3 + 1] = scatter[i3 + 1];
      cluster[i3 + 2] = scatter[i3 + 2];
    }

    // 颜色分组：主体亮/深主色 + 少量边缘大颗粒星芒
    const kind = rAttr();
    let k;
    let sz;
    if (kind < 0.56) {
      k = 0;
      sz = 0.7 + rAttr() * 0.5;
    } else if (kind < 0.9) {
      k = 1;
      sz = 0.75 + rAttr() * 0.55;
    } else if (kind < 0.95) {
      k = 2;
      sz = 1.7 + rAttr() * 1.1;
    } else if (kind < 0.98) {
      k = 3;
      sz = 1.9 + rAttr() * 1.1;
    } else {
      k = 4;
      sz = 2.0 + rAttr() * 1.4;
    }
    tint[i] = k;
    size[i] = sz;
    phase[i] = rAttr();
    delay[i] = rAttr();
  }

  return { cluster, scatter, tint, size, phase, delay };
}
