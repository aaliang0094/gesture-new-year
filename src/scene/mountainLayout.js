import { TAU, mulberry32 } from '../utils/random.js';

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/**
 * 生成环形雪山山脊（纯函数，可单测）。
 * 角度 a 以 +Z 为 0、逆时针增加：x = sin(a) * radius，z = cos(a) * radius。
 * 背面（a = π，-Z 方向）最高，正面（a = 0，+Z 方向）最低。
 *
 * @returns {{ radius:number, segments:number, baseY:number, xs:Float32Array, zs:Float32Array, heights:Float32Array }}
 */
export function generateMountainRing({
  seed = 2027,
  radius = 82,
  segments = 300,
  minHeight = 2.4,
  maxHeight = 15,
  baseY = -0.5,
} = {}) {
  const rand = mulberry32(seed);
  const peaks = [];
  for (let i = 0; i < 12; i++) {
    const back = rand() < 0.75;
    const a = back ? Math.PI + (rand() - 0.5) * 2.6 : rand() * TAU;
    peaks.push({ a, width: 0.045 + rand() * 0.075, amp: 0.55 + rand() * 0.5 });
  }
  // 主峰固定在默认视角的正后方，保证构图
  peaks.push({ a: Math.PI + 0.12, width: 0.1, amp: 1.0 });
  peaks.push({ a: Math.PI - 0.42, width: 0.075, amp: 0.88 });
  peaks.push({ a: Math.PI + 0.58, width: 0.08, amp: 0.82 });
  peaks.push({ a: Math.PI - 0.95, width: 0.09, amp: 0.72 });
  peaks.push({ a: Math.PI + 1.05, width: 0.09, amp: 0.75 });

  const harm = [];
  for (let k = 0; k < 6; k++) {
    harm.push({ freq: 11 + k * 13 + Math.floor(rand() * 7), phase: rand() * TAU, amp: 0.32 / (k + 1) });
  }

  const xs = new Float32Array(segments + 1);
  const zs = new Float32Array(segments + 1);
  const heights = new Float32Array(segments + 1);

  for (let i = 0; i <= segments; i++) {
    const idx = i % segments;
    const a = (idx / segments) * TAU;
    xs[i] = Math.sin(a) * radius;
    zs[i] = Math.cos(a) * radius;

    const backness = (1 - Math.cos(a)) * 0.5; // 0 正面 → 1 背面
    // 山脚高度：背面高、正面低；山峰取各峰的最大值（而不是叠加），保持峰谷分明
    const foot = minHeight + (maxHeight - minHeight) * (0.1 + 0.36 * backness);
    let h = 0.34;
    for (const p of peaks) {
      let d = Math.abs(a - p.a);
      if (d > Math.PI) d = TAU - d;
      const g = Math.exp(-(d * d) / (2 * p.width * p.width));
      h = Math.max(h, 0.34 + g * p.amp * 0.66);
    }
    let jag = 0;
    for (const hm of harm) jag += Math.sin(a * hm.freq + hm.phase) * hm.amp;
    h = clamp(h + jag * 0.08, 0.2, 1.05);
    heights[i] = clamp(foot * (0.32 + 1.0 * h) + jag * 0.35, minHeight, maxHeight);
  }

  return { radius, segments, baseY, xs, zs, heights };
}

/**
 * 山脚暖光小屋灯火（纯函数，可单测）：几簇暖黄色小光点，放在山脚偏内侧
 * @returns {Array<{x:number,y:number,z:number,size:number,phase:number}>}
 */
export function generateFootLights({ seed = 1207, clusters = 10, radius = 55, baseY = 0.7 } = {}) {
  const rand = mulberry32(seed);
  const lights = [];
  for (let c = 0; c < clusters; c++) {
    const a = (c / clusters) * TAU + (rand() - 0.5) * 0.32;
    const r = radius + (rand() - 0.5) * 4;
    const n = 2 + Math.floor(rand() * 3);
    for (let k = 0; k < n; k++) {
      const da = (rand() - 0.5) * 0.045;
      const rr = r + (rand() - 0.5) * 2.2;
      lights.push({
        x: Math.sin(a + da) * rr,
        y: baseY + rand() * 1.8,
        z: Math.cos(a + da) * rr,
        size: 0.8 + rand() * 0.9,
        phase: rand(),
      });
    }
  }
  return lights;
}
