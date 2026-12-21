/**
 * 压轴烟花瀑布参数与粒子纯函数（不依赖 DOM / three，可单测）
 */

/** 压轴烟花瀑布参数（世界坐标与发射节奏） */
export const WATERFALL = Object.freeze({
  x: 0,          // 瀑布中心（世界 x）
  y: 12.4,       // 顶部起落高度
  z: -1.5,       // 深度
  width: 13,     // 横向覆盖宽度
  duration: 3.6, // 持续倾泻时间（秒）
  rate: 72,      // 每秒发射粒子数
  fallMin: 1.4,  // 初始下落速度下限（实际 vy 为负）
  fallMax: 2.6,  // 初始下落速度上限
  driftX: 0.45,  // 水平初速抖动半幅
  driftZ: 0.45,  // 纵深初速抖动半幅
  depth: 2.0,    // 纵深位置抖动范围
  lifeMin: 2.0,  // 粒子寿命下限（秒）
  lifeMax: 2.9,
  sizeMin: 1.5,
  sizeMax: 2.6,
  trailMin: 1.5, // 光丝拖尾倍率下限
  trailMax: 2.0,
  gravity: -3.4,
  drag: 0.2,
  emberChance: 0.25,
  maxPerFrame: 40,
});

/**
 * 推进发射器每帧发射数量（纯函数，不修改入参）
 * @param {number} dt 帧间隔（秒）
 * @param {number} rate 每秒发射粒子数
 * @param {number} [acc=0] 上一帧保留的小数累积
 * @param {number} [maxPerFrame=WATERFALL.maxPerFrame] 单帧发射上限
 * @returns {{ count: number, acc: number }} count 为 0..maxPerFrame 的整数，acc 为保留的小数累积
 */
export function waterfallEmit(dt, rate, acc = 0, maxPerFrame = WATERFALL.maxPerFrame) {
  const d = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const r = Number.isFinite(rate) && rate > 0 ? rate : 0;
  const a = Number.isFinite(acc) && acc > 0 ? acc : 0;
  const cap = Number.isFinite(maxPerFrame) && maxPerFrame > 0
    ? Math.floor(maxPerFrame)
    : WATERFALL.maxPerFrame;
  const total = a + d * r;
  const whole = Math.floor(total);
  return { count: Math.min(cap, whole), acc: total - whole };
}

/** 安全读取随机数：rng 非函数或返回非法值按 0.5 处理 */
function safeRng(rng) {
  if (typeof rng !== 'function') return () => 0.5;
  return () => {
    const v = rng();
    return Number.isFinite(v) ? v : 0.5;
  };
}

/** 读取配置字段，缺失或非法时回退 WATERFALL 默认值 */
function num(cfg, key) {
  const v = cfg != null ? cfg[key] : undefined;
  return Number.isFinite(v) ? v : WATERFALL[key];
}

/**
 * 生成一颗瀑布粒子的参数（纯函数，rng 可注入，默认 Math.random）
 * @param {() => number} [rng=Math.random] 随机数函数，返回 [0,1)
 * @param {object} [cfg=WATERFALL] 瀑布配置，缺字段回退 WATERFALL
 * @returns {{ x: number, y: number, z: number, vx: number, vy: number, vz: number,
 *   life: number, size: number, trailScale: number, emberChance: number,
 *   colorKind: 'gold' | 'star' | 'warm' }}
 */
export function waterfallParticle(rng = Math.random, cfg = WATERFALL) {
  const r = safeRng(rng);
  const c = (key) => num(cfg, key);
  const mix = (min, max) => min + r() * (max - min);

  const x = c('x') + (r() - 0.5) * c('width');
  const y = c('y') + (r() - 0.5) * 0.5;
  const z = c('z') + (r() - 0.5) * c('depth');
  const vy = -(c('fallMin') + r() * (c('fallMax') - c('fallMin')));
  const vx = (r() - 0.5) * 2 * c('driftX');
  const vz = (r() - 0.5) * 2 * c('driftZ');
  const life = mix(c('lifeMin'), c('lifeMax'));
  const size = mix(c('sizeMin'), c('sizeMax'));
  const trailScale = mix(c('trailMin'), c('trailMax'));
  const t = r();
  const colorKind = t < 0.55 ? 'gold' : t < 0.8 ? 'star' : 'warm';

  return { x, y, z, vx, vy, vz, life, size, trailScale, emberChance: c('emberChance'), colorKind };
}
