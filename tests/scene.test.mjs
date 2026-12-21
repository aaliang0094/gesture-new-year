import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THEMES, THEME_ORDER, mixTheme } from '../src/config/themes.js';
import { QUALITY_PRESETS, pickInitialQuality, SCULPTURE_BOUNDS, LAKE_BOUNDS } from '../src/config/constants.js';
import { TAU, mulberry32 } from '../src/utils/random.js';
import { generateYearLayout } from '../src/scene/yearLayout.js';
import { generateMountainRing, generateFootLights } from '../src/scene/mountainLayout.js';
import { sampleMask } from '../src/scene/textLayout.js';

test('主题配置完整且顺序有效', () => {
  assert.ok(THEME_ORDER.length >= 3);
  for (const id of THEME_ORDER) {
    const theme = THEMES[id];
    assert.ok(theme, `缺少主题 ${id}`);
    assert.equal(theme.id, id);
    assert.equal(theme.palette.length, 5);
    for (const color of theme.palette) assert.equal(color.length, 3);
    for (const key of ['nebulaA', 'nebulaB', 'auroraA', 'auroraB', 'skyTop', 'skyBottom', 'haze', 'snow', 'star']) {
      assert.equal(theme[key]?.length, 3, `${id}.${key}`);
    }
    assert.ok(typeof theme.bgMix === 'number' && theme.bgMix >= 0 && theme.bgMix <= 1, `${id}.bgMix`);
  }
});

test('默认主题是深蓝夜空 + 亮绿极光幕帘', () => {
  const t = THEMES[THEME_ORDER[0]];
  // 夜空偏深蓝：蓝通道最大
  assert.ok(t.skyTop[2] > t.skyTop[0] && t.skyTop[2] > t.skyTop[1]);
  assert.ok(t.skyBottom[2] > t.skyBottom[0] && t.skyBottom[2] > t.skyBottom[1]);
  // 极光偏亮绿：绿通道明显高于红 / 蓝
  assert.ok(t.auroraA[1] > t.auroraA[0] * 3 && t.auroraA[1] > t.auroraA[2] * 2);
  assert.ok(t.auroraB[1] > t.auroraB[0] * 2);
});

test('mixTheme 在 0 与 1 时分别等于起点与终点，中间值落在区间内', () => {
  const a = THEMES[THEME_ORDER[0]];
  const b = THEMES[THEME_ORDER[1]];
  assert.deepEqual(mixTheme(a, b, 0).palette, a.palette);
  assert.deepEqual(mixTheme(a, b, 1).palette, b.palette);
  assert.deepEqual(mixTheme(a, b, -1).palette, a.palette);
  assert.deepEqual(mixTheme(a, b, 2).palette, b.palette);
  const mid = mixTheme(a, b, 0.5);
  for (let i = 0; i < 5; i++) {
    for (let c = 0; c < 3; c++) {
      assert.ok(mid.palette[i][c] >= Math.min(a.palette[i][c], b.palette[i][c]) - 1e-6);
      assert.ok(mid.palette[i][c] <= Math.max(a.palette[i][c], b.palette[i][c]) + 1e-6);
    }
  }
  assert.equal(mid.accent, b.accent);
  assert.equal(mixTheme(a, b, 0.2).accent, a.accent);
  // 背景随主题着色的混合强度也参与插值
  assert.equal(mixTheme(a, b, 0).bgMix, a.bgMix);
  assert.equal(mixTheme(a, b, 1).bgMix, b.bgMix);
  assert.ok(Math.abs(mid.bgMix - (a.bgMix + b.bgMix) / 2) < 1e-9);
});

test('pickInitialQuality 按设备能力选择档位，且所有档位 bloomScale >= 1', () => {
  assert.equal(pickInitialQuality({ mobile: true, cores: 16 }), 'low');
  assert.equal(pickInitialQuality({ mobile: false, cores: 16, saveData: true }), 'low');
  assert.equal(pickInitialQuality({ mobile: false, cores: 8 }), 'high');
  assert.equal(pickInitialQuality({ mobile: false, cores: 4 }), 'medium');
  assert.equal(pickInitialQuality({ mobile: false, cores: 2 }), 'low');
  for (const id of ['low', 'medium', 'high']) {
    const preset = QUALITY_PRESETS[id];
    assert.ok(preset, `缺少画质档位 ${id}`);
    assert.ok(preset.sculptureParticles > 0);
    assert.ok(preset.bloomScale >= 1, `${id}.bloomScale 必须 >= 1，避免泛光方块伪影`);
  }
  assert.ok(SCULPTURE_BOUNDS.maxX > SCULPTURE_BOUNDS.minX);
  assert.ok(SCULPTURE_BOUNDS.maxY > SCULPTURE_BOUNDS.minY);
  assert.ok(LAKE_BOUNDS.radius > 0);
});

test('mulberry32 确定性且输出在 [0,1)', () => {
  const a = mulberry32(123);
  const b = mulberry32(123);
  for (let i = 0; i < 100; i++) {
    const v = a();
    assert.equal(v, b());
    assert.ok(v >= 0 && v < 1);
  }
  assert.notEqual(mulberry32(1)(), mulberry32(2)());
  assert.ok(Math.abs(TAU - Math.PI * 2) < 1e-12);
});

test('generateYearLayout：数量、范围、确定性与散点不随文字变化', () => {
  const W = 60, H = 20;
  const mask = new Uint8Array(W * H);
  // 左半区点亮
  for (let y = 4; y < 16; y++) for (let x = 5; x < 28; x++) mask[y * W + x] = 255;
  const opts = { mask, width: W, height: H, worldWidth: 8, centerY: 5, depth: 0.5, seed: 7 };
  const a = generateYearLayout(800, opts);
  const b = generateYearLayout(800, opts);
  assert.equal(a.cluster.length, 800 * 3);
  assert.deepEqual(a.cluster, b.cluster);
  assert.deepEqual(a.scatter, b.scatter);
  assert.deepEqual(a.tint, b.tint);

  for (let i = 0; i < 800; i++) {
    const i3 = i * 3;
    assert.ok(Math.abs(a.cluster[i3]) <= 4.01, `x=${a.cluster[i3]}`);
    assert.ok(Math.abs(a.cluster[i3 + 2]) <= 0.5 + 1e-6, `z=${a.cluster[i3 + 2]}`);
    // 聚拢形态集中在文字区域（中心 y=5 上下）
    assert.ok(a.cluster[i3 + 1] > 1 && a.cluster[i3 + 1] < 9, `y=${a.cluster[i3 + 1]}`);
    assert.ok(a.tint[i] >= 0 && a.tint[i] <= 4);
    assert.ok(a.size[i] > 0);
    assert.ok(a.phase[i] >= 0 && a.phase[i] <= 1);
    assert.ok(a.delay[i] >= 0 && a.delay[i] <= 1);
  }

  // 无蒙版时聚拢形态退化为散点星云
  const empty = generateYearLayout(50, {});
  for (let i = 0; i < 50 * 3; i++) assert.equal(empty.cluster[i], empty.scatter[i]);
  // 不同年份的文字（不同蒙版）散点一致 → 变形时星云位置不跳变
  const maskB = new Uint8Array(W * H);
  for (let y = 4; y < 16; y++) for (let x = 30; x < 55; x++) maskB[y * W + x] = 255;
  const c = generateYearLayout(800, { ...opts, mask: maskB });
  assert.deepEqual(c.scatter, a.scatter);
  assert.notDeepEqual(c.cluster, a.cluster);
});

test('generateMountainRing：环形坐标、高度范围与确定性', () => {
  const opts = { seed: 2027, radius: 82, segments: 120, minHeight: 2.4, maxHeight: 15 };
  const a = generateMountainRing(opts);
  const b = generateMountainRing(opts);
  assert.deepEqual(a.heights, b.heights);
  assert.equal(a.xs.length, 121);
  assert.equal(a.zs.length, 121);
  for (let i = 0; i < a.xs.length; i++) {
    const r = Math.hypot(a.xs[i], a.zs[i]);
    assert.ok(Math.abs(r - 82) < 1e-3, `r=${r}`);
    assert.ok(a.heights[i] >= opts.minHeight - 1e-6 && a.heights[i] <= opts.maxHeight + 1e-6, `h=${a.heights[i]}`);
  }
  // 首尾闭合
  assert.ok(Math.abs(a.xs[0] - a.xs[120]) < 1e-3);
  assert.ok(Math.abs(a.zs[0] - a.zs[120]) < 1e-3);
  // 背面（a=π → -Z）整体高于正面（a=0 → +Z）
  const avg = (lo, hi) => {
    let s = 0;
    for (let i = lo; i < hi; i++) s += a.heights[i];
    return s / (hi - lo);
  };
  assert.ok(avg(50, 70) > avg(0, 10));
});

test('generateFootLights：数量范围与确定性', () => {
  const a = generateFootLights({ clusters: 10, radius: 55 });
  const b = generateFootLights({ clusters: 10, radius: 55 });
  assert.deepEqual(a, b);
  assert.ok(a.length >= 20 && a.length <= 40, `count=${a.length}`);
  for (const l of a) {
    assert.ok(Number.isFinite(l.x) && Number.isFinite(l.y) && Number.isFinite(l.z));
    assert.ok(l.size > 0 && l.phase >= 0 && l.phase <= 1);
    const r = Math.hypot(l.x, l.z);
    assert.ok(r > 45 && r < 65, `r=${r}`);
  }
});

test('sampleMask 从蒙版中采样出矩形区域内的点并计算包围盒', () => {
  const W = 40, H = 30;
  const mask = new Uint8Array(W * H);
  for (let y = 5; y <= 14; y++) for (let x = 10; x <= 19; x++) mask[y * W + x] = 255;
  const res = sampleMask(mask, W, H, { step: 2, threshold: 140, maxPoints: 500 });
  assert.ok(res.count > 0);
  for (let i = 0; i < res.count; i++) {
    const x = res.points[i * 2], y = res.points[i * 2 + 1];
    assert.ok(x >= 10 && x <= 19, `x=${x}`);
    assert.ok(y >= 5 && y <= 14, `y=${y}`);
  }
  assert.ok(Math.abs(res.cx - 14.5) <= 1);
  assert.ok(Math.abs(res.cy - 9.5) <= 1);
  assert.ok(res.width >= 8 && res.width <= 10);
  assert.ok(res.height >= 8 && res.height <= 10);
});

test('sampleMask 空蒙版返回 0 个点，超限时增大步长', () => {
  const empty = sampleMask(new Uint8Array(100), 10, 10);
  assert.equal(empty.count, 0);
  assert.equal(empty.width, 0);
  const W = 60, H = 60;
  const full = new Uint8Array(W * H).fill(255);
  const res = sampleMask(full, W, H, { step: 1, threshold: 140, maxPoints: 100 });
  assert.ok(res.count <= 100, `count=${res.count}`);
  assert.ok(res.count > 0);
});
