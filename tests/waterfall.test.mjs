import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WATERFALL, waterfallEmit, waterfallParticle } from '../src/scene/waterfallConfig.js';
import { mulberry32 } from '../src/utils/random.js';

test('WATERFALL 冻结、字段齐全且取值合理', () => {
  assert.ok(Object.isFrozen(WATERFALL));
  const keys = [
    'x', 'y', 'z', 'width', 'duration', 'rate', 'fallMin', 'fallMax', 'driftX', 'driftZ',
    'depth', 'lifeMin', 'lifeMax', 'sizeMin', 'sizeMax', 'trailMin', 'trailMax', 'gravity',
    'drag', 'emberChance', 'maxPerFrame',
  ];
  for (const k of keys) assert.equal(typeof WATERFALL[k], 'number', `缺少字段 ${k}`);
  assert.ok(WATERFALL.width > 0);
  assert.ok(WATERFALL.duration > 0);
  assert.ok(WATERFALL.rate > 0);
  assert.ok(WATERFALL.fallMin < WATERFALL.fallMax);
  assert.ok(WATERFALL.lifeMin < WATERFALL.lifeMax);
  assert.ok(WATERFALL.gravity < 0);
});

test('waterfallEmit 基本换算', () => {
  assert.deepEqual(waterfallEmit(0.5, 60, 0), { count: 30, acc: 0 });
  assert.deepEqual(waterfallEmit(0, 60, 0), { count: 0, acc: 0 });
});

test('waterfallEmit 连续 60 帧累计发射数约等于 72 * 0.96 且 acc 始终 ∈ [0,1)', () => {
  let acc = 0;
  let total = 0;
  for (let i = 0; i < 60; i++) {
    const out = waterfallEmit(0.016, WATERFALL.rate, acc);
    acc = out.acc;
    total += out.count;
    assert.ok(Number.isInteger(out.count) && out.count >= 0 && out.count <= WATERFALL.maxPerFrame);
    assert.ok(acc >= 0 && acc < 1, `acc=${acc}`);
  }
  const expected = WATERFALL.rate * 0.016 * 60;
  assert.ok(Math.abs(total - expected) <= 2, `total=${total}, expected=${expected}`);
});

test('waterfallEmit 非法 dt / rate / acc 按 0 处理', () => {
  assert.deepEqual(waterfallEmit(0, 72, 0.5), { count: 0, acc: 0.5 });
  assert.deepEqual(waterfallEmit(-1, 72, 0), { count: 0, acc: 0 });
  assert.deepEqual(waterfallEmit(NaN, 72, 0), { count: 0, acc: 0 });
  assert.deepEqual(waterfallEmit(Infinity, 72, 0), { count: 0, acc: 0 });
  assert.deepEqual(waterfallEmit(0.5, -60, 0), { count: 0, acc: 0 });
  assert.deepEqual(waterfallEmit(0.5, NaN, 0), { count: 0, acc: 0 });
  assert.deepEqual(waterfallEmit(0.5, Infinity, 0), { count: 0, acc: 0 });
  assert.deepEqual(waterfallEmit(1, 100, -3), { count: 40, acc: 0 }, '负 acc 按 0，受 maxPerFrame 限制');
  assert.deepEqual(waterfallEmit(1, 100, -3, 1000), { count: 100, acc: 0 });
});

test('waterfallEmit maxPerFrame 限制生效且保留小数累积', () => {
  const out = waterfallEmit(1, 100, 0, 40);
  assert.equal(out.count, 40);
  assert.equal(out.acc, 0);
  const frac = waterfallEmit(0.1, 100, 0.55, 40);
  assert.equal(frac.count, 10);
  assert.ok(Math.abs(frac.acc - 0.55) < 1e-9);
  // 大 dt 被截断后，下一帧从 acc 继续，不漏发（acc 为纯小数）
  const burst = waterfallEmit(5, 100, 0, 40);
  assert.equal(burst.count, 40);
  assert.ok(burst.acc >= 0 && burst.acc < 1);
});

test('waterfallEmit 不修改入参', () => {
  const args = [0.5, 60, 0.25, 40];
  const snapshot = [...args];
  waterfallEmit(...args);
  assert.deepEqual(args, snapshot);
});

test('waterfallParticle 注入 mulberry32 输出落在配置范围内', () => {
  const rng = mulberry32(2027);
  const kinds = new Set();
  for (let i = 0; i < 2000; i++) {
    const p = waterfallParticle(rng, WATERFALL);
    assert.ok(p.x >= WATERFALL.x - WATERFALL.width / 2 && p.x <= WATERFALL.x + WATERFALL.width / 2, `x=${p.x}`);
    assert.ok(p.y >= WATERFALL.y - 0.25 && p.y <= WATERFALL.y + 0.25, `y=${p.y}`);
    assert.ok(p.z >= WATERFALL.z - WATERFALL.depth / 2 && p.z <= WATERFALL.z + WATERFALL.depth / 2, `z=${p.z}`);
    assert.ok(p.vx >= -WATERFALL.driftX && p.vx <= WATERFALL.driftX, `vx=${p.vx}`);
    assert.ok(p.vz >= -WATERFALL.driftZ && p.vz <= WATERFALL.driftZ, `vz=${p.vz}`);
    assert.ok(p.vy >= -WATERFALL.fallMax && p.vy <= -WATERFALL.fallMin, `vy=${p.vy}`);
    assert.ok(p.life >= WATERFALL.lifeMin && p.life <= WATERFALL.lifeMax, `life=${p.life}`);
    assert.ok(p.size >= WATERFALL.sizeMin && p.size <= WATERFALL.sizeMax, `size=${p.size}`);
    assert.ok(p.trailScale >= WATERFALL.trailMin && p.trailScale <= WATERFALL.trailMax, `trail=${p.trailScale}`);
    assert.equal(p.emberChance, WATERFALL.emberChance);
    assert.ok(['gold', 'star', 'warm'].includes(p.colorKind));
    kinds.add(p.colorKind);
  }
  assert.equal(kinds.size, 3);
});

test('waterfallParticle 颜色类别比例接近 55 / 25 / 20（±5%）', () => {
  const rng = mulberry32(12345);
  const n = 2000;
  const count = { gold: 0, star: 0, warm: 0 };
  for (let i = 0; i < n; i++) count[waterfallParticle(rng).colorKind]++;
  assert.ok(Math.abs(count.gold / n - 0.55) <= 0.05, `gold=${count.gold}`);
  assert.ok(Math.abs(count.star / n - 0.25) <= 0.05, `star=${count.star}`);
  assert.ok(Math.abs(count.warm / n - 0.2) <= 0.05, `warm=${count.warm}`);
});

test('waterfallParticle 颜色阈值边界正确', () => {
  const fixed = (v) => () => v;
  assert.equal(waterfallParticle(fixed(0.549)).colorKind, 'gold');
  assert.equal(waterfallParticle(fixed(0.55)).colorKind, 'star');
  assert.equal(waterfallParticle(fixed(0.799)).colorKind, 'star');
  assert.equal(waterfallParticle(fixed(0.8)).colorKind, 'warm');
});

test('waterfallParticle 非法 rng / 返回 NaN 不抛错且按 0.5 安全处理', () => {
  // 注意：undefined 触发默认参数 Math.random，属于合法调用
  for (const bad of [null, 123, 'x', {}]) {
    const p = waterfallParticle(bad);
    // rng 按 0.5：x/y/z 取中心，vx/vz 为 0，vy 取下落区间中点
    assert.equal(p.x, WATERFALL.x);
    assert.equal(p.y, WATERFALL.y);
    assert.equal(p.z, WATERFALL.z);
    assert.equal(p.vx, 0);
    assert.equal(p.vz, 0);
    assert.ok(Math.abs(p.vy + (WATERFALL.fallMin + WATERFALL.fallMax) / 2) < 1e-9);
  }
  const nan = waterfallParticle(() => NaN);
  assert.ok(Number.isFinite(nan.x) && Number.isFinite(nan.vy) && Number.isFinite(nan.life));
  assert.equal(nan.x, WATERFALL.x);
  const inf = waterfallParticle(() => Infinity);
  assert.ok(Number.isFinite(inf.x) && Number.isFinite(inf.vy));
});

test('waterfallParticle 缺字段 cfg 回退 WATERFALL 默认值', () => {
  const rng = mulberry32(7);
  const a = waterfallParticle(rng, { width: 4 });
  const b = waterfallParticle(mulberry32(7), { ...WATERFALL, width: 4 });
  assert.deepEqual(a, b);
  const c = waterfallParticle(mulberry32(7), null);
  assert.deepEqual(c, waterfallParticle(mulberry32(7)));
});

test('静态回归：导出三个符号且不访问 DOM / three', () => {
  const src = readFileSync(new URL('../src/scene/waterfallConfig.js', import.meta.url), 'utf8');
  assert.match(src, /export\s+const\s+WATERFALL\b/);
  assert.match(src, /export\s+function\s+waterfallEmit\b/);
  assert.match(src, /export\s+function\s+waterfallParticle\b/);
  assert.doesNotMatch(src, /from\s+['"]three['"]/);
  assert.doesNotMatch(src, /\b(document|window)\b/);
  assert.equal(typeof WATERFALL, 'object');
  assert.equal(typeof waterfallEmit, 'function');
  assert.equal(typeof waterfallParticle, 'function');
});
