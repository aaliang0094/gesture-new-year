import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  P_KIND,
  clamp,
  streakLength,
  hotFlash,
  emberMix,
  brightnessAt,
  shouldSpawnEmber,
  splitSchedule,
  soundDelay,
} from '../src/scene/fireworksMath.js';
import { pickTarget } from '../src/scene/fireworkTarget.js';
import { RIPPLE } from '../src/interaction/rippleMath.js';
import { YEAR_LAYOUT } from '../src/config/constants.js';

test('fireworksMath 常量与 clamp', () => {
  assert.deepEqual(P_KIND, { normal: 0, ember: 1, strobe: 2, formation: 3 });
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(clamp(-1, 0, 3), 0);
  assert.equal(clamp(2, 0, 3), 2);
  assert.ok(RIPPLE.max > 0 && RIPPLE.life > 0 && RIPPLE.speed > 0);
});

test('streakLength 随速度增大并夹在 [0, maxLen]', () => {
  assert.equal(streakLength(0), 0);
  assert.ok(Math.abs(streakLength(10, { trailTime: 0.1, trailScale: 1, maxLen: 2 }) - 1) < 1e-9);
  assert.equal(streakLength(100, { trailTime: 0.1, trailScale: 1, maxLen: 2 }), 2);
  assert.equal(streakLength(-10, { trailTime: 0.1, trailScale: 1, maxLen: 2 }), 1);
  assert.ok(streakLength(10, { trailScale: 2 }) > streakLength(10, { trailScale: 1 }));
});

test('hotFlash 从 1 快速衰减到 0', () => {
  assert.equal(hotFlash(0), 1);
  assert.ok(hotFlash(0.05) < 1 && hotFlash(0.05) > 0);
  assert.ok(hotFlash(0.1) < hotFlash(0.05));
  assert.ok(hotFlash(1, 9) < 0.001);
  assert.equal(hotFlash(5, 9), hotFlash(1, 9), 'age 超过 1 后夹到 1');
});

test('emberMix 在寿命后段平滑过渡', () => {
  assert.equal(emberMix(0), 0);
  assert.equal(emberMix(0.5), 0);
  assert.equal(emberMix(0.6), 0);
  assert.ok(Math.abs(emberMix(0.8) - 0.5) < 1e-9);
  assert.equal(emberMix(1), 1);
  assert.equal(emberMix(2), 1);
});

test('brightnessAt 按剩余寿命比幂衰减', () => {
  assert.equal(brightnessAt(1), 1);
  assert.equal(brightnessAt(0), 0);
  assert.equal(brightnessAt(0.5, 2), 0.25);
  assert.equal(brightnessAt(-1), 0);
  assert.equal(brightnessAt(2), 1);
});

test('shouldSpawnEmber 仅在生命后 25% 且命中概率时返回 true', () => {
  assert.equal(shouldSpawnEmber(0.2, 0.5, 0.3), true);
  assert.equal(shouldSpawnEmber(0.2, 0.5, 0.6), false);
  assert.equal(shouldSpawnEmber(0.3, 0.5, 0.1), false);
  assert.equal(shouldSpawnEmber(0.1, 0, 0), false);
});

test('splitSchedule 围绕基准延迟小幅抖动', () => {
  assert.equal(splitSchedule(0.5), 0.82);
  assert.ok(Math.abs(splitSchedule(0) - 0.75) < 1e-9);
  assert.ok(Math.abs(splitSchedule(1) - 0.89) < 1e-9);
});

test('soundDelay 由距离决定并夹在 [min, max]', () => {
  assert.equal(soundDelay(0), 0.05);
  assert.ok(Math.abs(soundDelay(14) - 0.1) < 1e-9);
  assert.equal(soundDelay(1000), 0.25);
  assert.equal(soundDelay(100, { speed: 100, min: 0, max: 10 }), 1);
});

test('pickTarget：射线命中雕塑 / 湖面 / 天空', () => {
  // 正对雕塑平面 z=0（雕塑中心高度来自 YEAR_LAYOUT）
  const cy = YEAR_LAYOUT.centerY;
  const s = pickTarget({ x: 0, y: cy, z: 10 }, { x: 0, y: 0, z: -1 });
  assert.equal(s.kind, 'sculpture');
  assert.deepEqual(s.point, { x: 0, y: cy, z: 0 });

  // 雕塑右侧之外 → 湖面（向下射线）
  const l = pickTarget({ x: 0, y: 5, z: 10 }, { x: 0, y: -1, z: -0.2 });
  assert.equal(l.kind, 'lake');
  assert.equal(l.point.y, 0);
  assert.ok(Math.abs(l.point.z - 9) < 1e-9);

  // 向上射线 → 天空，高度夹到可见天空，水平位置沿射线（不再固定夹到湖心附近）
  const k = pickTarget({ x: 0, y: 5, z: 10 }, { x: 0, y: 1, z: 0.1 });
  assert.equal(k.kind, 'sky');
  assert.ok(k.point.y >= 7.2 && k.point.y <= 12.5);
  assert.ok(k.point.z > 10, `z=${k.point.z}`);
  assert.ok(Math.abs(k.point.x) <= 8);
});

test('pickTarget 支持自定义舞台范围', () => {
  const k = pickTarget({ x: 0, y: 5, z: 10 }, { x: 1, y: 0.2, z: 0 }, { skyHalfW: 2, skyMinY: 9, skyMaxY: 10, skyDist: 50 });
  assert.equal(k.kind, 'sky');
  assert.equal(k.point.x, 2);
  assert.equal(k.point.y, 10);
});

test('pickTarget 天空目标按相机右向量夹取：转到侧面后点击左上仍在画面左侧绽放', () => {
  // 相机在 +X 侧看向 -X：相机右向量 (0,0,-1)，屏幕左侧 = 世界 +Z
  const origin = { x: 18.5, y: 8, z: 0 };
  const skyRight = { x: 0, y: 0, z: -1 };
  const left = pickTarget(origin, { x: -1, y: 0.2, z: 0.35 }, { skyRight, skyHalfW: 7.2 });
  assert.equal(left.kind, 'sky');
  assert.ok(left.point.z > 5, `左侧点击应落在世界 +Z，z=${left.point.z}`);
  assert.ok(left.point.y >= 7.2 && left.point.y <= 12.5);

  const right = pickTarget(origin, { x: -1, y: 0.2, z: -0.35 }, { skyRight, skyHalfW: 7.2 });
  assert.equal(right.kind, 'sky');
  assert.ok(right.point.z < -5, `右侧点击应落在世界 -Z，z=${right.point.z}`);

  // 横向超出舞台宽度时按相机右向量夹到 ±skyHalfW
  const far = pickTarget(origin, { x: -1, y: 0.2, z: 0.8 }, { skyRight, skyHalfW: 7.2 });
  assert.ok(Math.abs(far.point.z - 7.2) < 1e-6, `z=${far.point.z}`);
});

test('pickTarget 支持朝向相机的公告板雕塑平面', () => {
  // 相机在 +X 侧看向 -X：右向量 (0,0,-1)，上向量 (0,1,0)，雕塑平面垂直于 X 轴
  const sculptureFrame = {
    center: { x: 0, y: 5, z: 0 },
    right: { x: 0, y: 0, z: -1 },
    up: { x: 0, y: 1, z: 0 },
    halfW: 4.4,
    halfH: 1.3,
  };
  const hit = pickTarget({ x: 10, y: 5, z: 0 }, { x: -1, y: 0, z: 0 }, { sculptureFrame });
  assert.equal(hit.kind, 'sculpture');
  assert.ok(Math.abs(hit.point.x) < 1e-9 && Math.abs(hit.point.y - 5) < 1e-9 && Math.abs(hit.point.z) < 1e-9);

  // 横向偏离超过半宽 → 不命中雕塑
  const side = pickTarget({ x: 10, y: 5, z: 6 }, { x: -1, y: 0, z: 0 }, { sculptureFrame });
  assert.equal(side.kind, 'sky');

  // 纵向偏离超过半高 → 不命中雕塑
  const above = pickTarget({ x: 10, y: 8, z: 0 }, { x: -1, y: 0, z: 0 }, { sculptureFrame });
  assert.equal(above.kind, 'sky');
});

test('pickTarget 传 sculptureFrame: null 时跳过雕塑，直接按天空判定', () => {
  // 正对雕塑中心也会被当作天空舞台点（长按蓄力在雕塑上松手时仍朝天空发射）
  const k = pickTarget({ x: 0, y: YEAR_LAYOUT.centerY, z: 10 }, { x: 0, y: 0, z: -1 }, { sculptureFrame: null, lakeRadius: 0 });
  assert.equal(k.kind, 'sky');
  assert.ok(k.point.y >= 7.2 && k.point.y <= 12.5);
});
