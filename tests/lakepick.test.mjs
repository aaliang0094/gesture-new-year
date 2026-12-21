import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  WATER_BAND,
  screenToPhoto,
  readBackgroundView,
  waterAt,
  waterPointFromRay,
  LakePicker,
} from '../src/scene/lakePick.js';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

test('WATER_BAND 常量冻结且数值合理', () => {
  assert.ok(Object.isFrozen(WATER_BAND));
  assert.equal(WATER_BAND.min, 0.02);
  assert.equal(WATER_BAND.max, 0.18);
  assert.equal(WATER_BAND.threshold, 0.35);
});

test('screenToPhoto：中心点映射到照片中心 (0.5, 0.5)', () => {
  const p = screenToPhoto(0.5, 0.5);
  assert.ok(near(p.px, 0.5));
  assert.ok(near(p.stY, 0.5));
});

test('screenToPhoto：水平镜像平铺按公式计算（含负数 t）', () => {
  // hfov = photoAngle = 1.2、vUv.x = 0.5 时，t = yaw / 1.2 + 0.5
  const at = (t) => screenToPhoto(0.5, 0.5, { yaw: (t - 0.5) * 1.2 }).px;
  assert.ok(near(at(0), 0));   // mod(0,2)=0 → 1-|0-1|=0
  assert.ok(near(at(1), 1));   // mod(1,2)=1 → 1-|1-1|=1
  assert.ok(near(at(2), 0));   // mod(2,2)=0 → 0
  assert.ok(near(at(3), 1));   // mod(3,2)=1 → 1
  // 负数 t 同样按正模处理：t=-1 → mod=1 → px=1
  assert.ok(near(at(-1), 1));
  assert.ok(near(at(-2), 0));
  // 屏幕左右边缘（默认 view）：vUv.x=0 → t=0 → px=0；vUv.x=1 → t=1 → px=1
  assert.ok(near(screenToPhoto(0, 0.5).px, 0));
  assert.ok(near(screenToPhoto(1, 0.5).px, 1));
});

test('screenToPhoto：px、stY 始终夹在 0..1', () => {
  const views = [
    undefined,
    null,
    { yaw: 100, zoom: 0.1, shiftY: 5 },
    { yaw: -100, zoom: 100, shiftY: -5 },
    { photoAngle: 0, hfov: 1e6 },
    { photoAngle: -1, zoom: -3 },
  ];
  const uvs = [-5, 0, 0.25, 0.5, 0.75, 1, 5, NaN, undefined];
  for (const v of views) {
    for (const x of uvs) {
      for (const y of uvs) {
        const p = screenToPhoto(x, y, v);
        assert.ok(Number.isFinite(p.px) && p.px >= 0 && p.px <= 1, `px=${p.px}`);
        assert.ok(Number.isFinite(p.stY) && p.stY >= 0 && p.stY <= 1, `stY=${p.stY}`);
      }
    }
  }
});

test('screenToPhoto：zoom 放大时照片坐标偏移按 1/zoom 收缩（屏幕偏移变大）', () => {
  // 同一屏幕位置：zoom 越大，px 偏移越靠中心（背景放大）
  const p1 = screenToPhoto(0.75, 0.5, { zoom: 1 });
  const p2 = screenToPhoto(0.75, 0.5, { zoom: 2 });
  // zoom=1：t=0.75 → px=0.75；zoom=2：t=0.625 → px=0.625
  assert.ok(near(p1.px, 0.75));
  assert.ok(near(p2.px, 0.625));
  // 等效地：同一照片特征（固定 px 偏移）在 zoom=2 时需要更大的屏幕偏移
  const feat = (zoom) => Math.abs(screenToPhoto(0.5 + 0.2 * zoom, 0.5, { zoom }).px - 0.5);
  assert.ok(near(feat(1), 0.2));
  assert.ok(near(feat(2), 0.2));
  // 垂直方向同样 /zoom
  assert.ok(near(screenToPhoto(0.5, 0.8, { zoom: 1 }).stY, 0.5 + 0.3 * 0.94));
  assert.ok(near(screenToPhoto(0.5, 0.8, { zoom: 2 }).stY, 0.5 + 0.3 * 0.94 / 2));
  // zoom 下限保护 0.1
  assert.ok(Number.isFinite(screenToPhoto(0.5, 0.8, { zoom: 0 }).stY));
});

test('screenToPhoto：shiftY 平移 stY', () => {
  const base = screenToPhoto(0.5, 0.8, { shiftY: 0 }).stY;
  const shifted = screenToPhoto(0.5, 0.8, { shiftY: 0.05 }).stY;
  assert.ok(near(base, 0.5 + 0.3 * 0.94));
  assert.ok(near(shifted, base + 0.05));
  assert.ok(near(screenToPhoto(0.5, 0.5, { shiftY: -0.1 }).stY, 0.4));
});

test('screenToPhoto：横屏宽于照片时 scaleY=imageAspect/screenAspect，竖屏时 scaleY=1', () => {
  const imageAspect = 16 / 9;
  // screenAspect > imageAspect：生效缩放
  const wide = screenToPhoto(0.5, 1, { imageAspect, screenAspect: 2, zoom: 1 });
  const expectWide = 0.5 * ((imageAspect / 2) * 0.94) + 0.5;
  assert.ok(near(wide.stY, expectWide));
  // screenAspect < imageAspect（竖屏）：scaleY = 1
  const tall = screenToPhoto(0.5, 0.8, { imageAspect, screenAspect: 0.5, zoom: 1 });
  assert.ok(near(tall.stY, 0.5 + 0.3 * 0.94));
});

test('screenToPhoto：非法 view / UV 回退默认值或中心点', () => {
  const p = screenToPhoto(0.5, 0.5, {
    yaw: NaN, hfov: undefined, photoAngle: NaN, zoom: NaN,
    imageAspect: null, screenAspect: Infinity, shiftY: 'x',
  });
  assert.deepEqual(p, screenToPhoto(0.5, 0.5));
  // 非有限 UV 回退中心
  assert.deepEqual(screenToPhoto(NaN, undefined), screenToPhoto(0.5, 0.5));
});

test('readBackgroundView：从 uniform 对象读取视图参数', () => {
  const bg = {
    uYaw: { value: 0.3 },
    uHfov: { value: 1.1 },
    uPhotoAngle: { value: 1.25 },
    uZoom: { value: 1.5 },
    uImageAspect: { value: 1.5 },
    uScreenAspect: { value: 0.6 },
    uShift: { value: { x: 0, y: -0.02 } },
  };
  assert.deepEqual(readBackgroundView(bg), {
    yaw: 0.3, hfov: 1.1, photoAngle: 1.25, zoom: 1.5,
    imageAspect: 1.5, screenAspect: 0.6, shiftY: -0.02,
  });
  // 读取结果可直接传给 screenToPhoto
  assert.deepEqual(screenToPhoto(0.4, 0.6, readBackgroundView(bg)), screenToPhoto(0.4, 0.6, readBackgroundView(bg)));
});

test('readBackgroundView：空对象 / 缺字段 / 非有限数回退默认值', () => {
  const defaults = readBackgroundView({});
  assert.deepEqual(defaults, {
    yaw: 0, hfov: 1.2, photoAngle: 1.2, zoom: 1,
    imageAspect: 16 / 9, screenAspect: 1.6, shiftY: 0,
  });
  assert.deepEqual(readBackgroundView(), defaults);
  assert.deepEqual(readBackgroundView(null), defaults);
  assert.deepEqual(readBackgroundView({ uYaw: { value: 0.4 } }), { ...defaults, yaw: 0.4 });
  assert.deepEqual(
    readBackgroundView({
      uYaw: { value: NaN }, uHfov: {}, uPhotoAngle: { value: Infinity },
      uZoom: { value: '2' }, uImageAspect: { value: undefined },
      uScreenAspect: { value: NaN }, uShift: { value: { y: NaN } },
    }),
    defaults
  );
});

/** 构造 4×4 假蒙版：红色通道 = (行 * 4 + 列) * 16，其余通道置满用于检验只读红色 */
function makeMask() {
  const width = 4, height = 4;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      data[i] = (y * width + x) * 16;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = 255;
    }
  }
  return { data, width, height };
}

test('waterAt：stY=0 取底行、stY=1 取顶行，只读红色通道', () => {
  const mask = makeMask();
  // stY=0 → imageY=3（底行），px=0.5 → 列 2 → 红值 (3*4+2)*16=224
  assert.equal(waterAt(mask, 0.5, 0), 224 / 255);
  // stY=1 → imageY=0（顶行），px=0.25 → 列 1 → 红值 16
  assert.equal(waterAt(mask, 0.25, 1), 16 / 255);
  // 中间：stY=0.5 → imageY=round(1.5)=2，px=0 → 列 0 → 红值 128
  assert.equal(waterAt(mask, 0, 0.5), 128 / 255);
  // 绿色 / 蓝色为 255 不影响结果（由红色通道决定）
  assert.equal(waterAt(mask, 0.5, 0), 224 / 255);
});

test('waterAt：px / stY 边界夹取', () => {
  const mask = makeMask();
  assert.equal(waterAt(mask, -1, 1), waterAt(mask, 0, 1));       // 左边界 → 列 0，顶行红值 0
  assert.equal(waterAt(mask, 5, 1), waterAt(mask, 1, 1));        // 右边界 → 列 3，顶行红值 48/255
  assert.equal(waterAt(mask, 1, 1), 48 / 255);
  assert.equal(waterAt(mask, 1, -1), waterAt(mask, 1, 0));       // stY 越界夹到底行 → (3*4+3)*16=240
  assert.equal(waterAt(mask, 1, 2), waterAt(mask, 1, 1));
  assert.equal(waterAt(mask, 1, 0), 240 / 255);
});

test('waterAt：无效蒙版或非法坐标返回 0', () => {
  assert.equal(waterAt(null, 0.5, 0.5), 0);
  assert.equal(waterAt(undefined, 0.5, 0.5), 0);
  assert.equal(waterAt({}, 0.5, 0.5), 0);
  assert.equal(waterAt({ data: [], width: 4, height: 4 }, 0.5, 0.5), 0);
  assert.equal(waterAt({ data: new Uint8Array(10), width: 4, height: 4 }, 0.5, 0.5), 0);
  assert.equal(waterAt({ data: new Uint8Array(64), width: 0, height: 4 }, 0.5, 0.5), 0);
  assert.equal(waterAt({ data: new Uint8Array(64), width: NaN, height: 4 }, 0.5, 0.5), 0);
  const mask = makeMask();
  assert.equal(waterAt(mask, NaN, 0.5), 0);
  assert.equal(waterAt(mask, 0.5, undefined), 0);
});

test('waterPointFromRay：已知交点', () => {
  const p = waterPointFromRay({ x: 0, y: 8, z: 10 }, { x: 0, y: -0.5, z: -1 });
  // t = -8 / -0.5 = 16 → z = 10 - 16 = -6
  assert.ok(near(p.x, 0));
  assert.equal(p.y, 0);
  assert.ok(near(p.z, -6));
  // 方向向量长度不影响结果（等比缩放）
  const q = waterPointFromRay({ x: 2, y: 4, z: 0 }, { x: 1, y: -1, z: 0 });
  assert.ok(near(q.x, 6));
  assert.equal(q.y, 0);
  assert.ok(near(q.z, 0));
});

test('waterPointFromRay：向上 / 水平射线与过近交点返回 null', () => {
  assert.equal(waterPointFromRay({ x: 0, y: 8, z: 0 }, { x: 0, y: 1, z: 0 }), null);
  assert.equal(waterPointFromRay({ x: 0, y: 8, z: 0 }, { x: 0, y: 0, z: -1 }), null);
  assert.equal(waterPointFromRay({ x: 0, y: 8, z: 0 }, { x: 0, y: 0, z: 0 }), null);
  assert.equal(waterPointFromRay({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }), null);
  assert.equal(waterPointFromRay({ x: 0, y: -1, z: 0 }, { x: 0, y: -1, z: 0 }), null);
  assert.equal(waterPointFromRay({ x: 0, y: 1e-5, z: 0 }, { x: 0, y: -1, z: 0 }), null);
});

test('waterPointFromRay：超出 maxRadius 时 x/z 等比夹到半径内', () => {
  const p = waterPointFromRay({ x: 0, y: 10, z: 0 }, { x: 1, y: -1, z: 0 }, { maxRadius: 5 });
  assert.ok(near(p.x, 5));
  assert.ok(near(p.z, 0));
  assert.equal(p.y, 0);

  const q = waterPointFromRay({ x: 0, y: 10, z: 0 }, { x: 1, y: -1, z: 1 }, { maxRadius: 5 });
  assert.ok(near(Math.hypot(q.x, q.z), 5));
  assert.ok(near(q.x, q.z));
  const k = 5 / Math.hypot(10, 10);
  assert.ok(near(q.x, 10 * k) && near(q.z, 10 * k));

  // 默认 maxRadius = 34
  const d = waterPointFromRay({ x: 0, y: 100, z: 0 }, { x: 1, y: -1, z: 0 });
  assert.ok(near(d.x, 34));
  // 半径内不夹取
  const inner = waterPointFromRay({ x: 0, y: 10, z: 0 }, { x: 3, y: -1, z: 4 }, { maxRadius: 100 });
  assert.ok(near(inner.x, 30) && near(inner.z, 40));
});

test('waterPointFromRay：非法参数不抛错并返回 null', () => {
  assert.equal(waterPointFromRay(null, { x: 0, y: -1, z: 0 }), null);
  assert.equal(waterPointFromRay({ x: 0, y: 1, z: 0 }, null), null);
  assert.equal(waterPointFromRay(undefined, undefined), null);
  assert.equal(waterPointFromRay({ x: NaN, y: 1, z: 0 }, { x: 0, y: -1, z: 0 }), null);
  assert.equal(waterPointFromRay({ x: 0, y: 1, z: 0 }, { x: 0, y: -Infinity, z: 0 }), null);
  assert.equal(waterPointFromRay({ x: 0, y: '1', z: 0 }, { x: 0, y: -1, z: 0 }), null);
  // 非法 options 回退默认半径，不抛错
  const p = waterPointFromRay({ x: 0, y: 10, z: 0 }, { x: 1, y: -1, z: 0 }, { maxRadius: -5 });
  assert.ok(near(p.x, 10));
  assert.equal(waterPointFromRay({ x: 0, y: 10, z: 0 }, { x: 1, y: -1, z: 0 }, null).x, 10);
});

test('LakePicker：无 DOM 环境构造不抛错且 ready 恒为 false', () => {
  const picker = new LakePicker('/assets/aurora-water-mask.png');
  assert.equal(picker.ready, false);
  assert.equal(picker.mask, null);
  // 无 maskUrl / 非法阈值也不抛错
  const p2 = new LakePicker(undefined, { threshold: NaN });
  assert.equal(p2.ready, false);
  assert.equal(p2.threshold, WATER_BAND.threshold);
});

test('LakePicker：蒙版未就绪时按水带回退判定', () => {
  const picker = new LakePicker('/mask.png');
  const rect = { left: 0, top: 0, width: 1000, height: 800 };
  const bg = {};

  // clientY=724 → vUvY=0.095 → stY=(0.095-0.5)*0.94+0.5≈0.1193，落在水带 [0.02, 0.18]
  const hit = picker.pick(500, 724, rect, bg);
  assert.ok(hit, '水带内应命中');
  assert.ok(near(hit.px, 0.5));
  assert.ok(near(hit.stY, (0.095 - 0.5) * 0.94 + 0.5));
  assert.ok(hit.stY >= WATER_BAND.min && hit.stY <= WATER_BAND.max);

  // 高空：clientY=160 → vUvY=0.8 → stY≈0.782 → null
  assert.equal(picker.pick(500, 160, rect, bg), null);
  // 岸线上方：clientY=670 → vUvY=0.1625 → stY≈0.1826 > 0.18 → null
  assert.equal(picker.pick(500, 670, rect, bg), null);
  // 近处地面（俯角偏移让 stY 落到 0.02 以下）：clientY=790 → stY≈0.0418-0.04≈0.0018 → null
  const lowBg = { uShift: { value: { y: -0.04 } } };
  assert.equal(picker.pick(500, 790, rect, lowBg), null);

  // 带视口偏移的 rect 同样按相对坐标计算
  const shifted = { left: 100, top: 50, width: 1000, height: 800 };
  const hit2 = picker.pick(600, 774, shifted, bg);
  assert.ok(hit2 && near(hit2.stY, hit.stY));
});

test('LakePicker：rect 缺失或宽高非正返回 null', () => {
  const picker = new LakePicker('/mask.png');
  assert.equal(picker.pick(500, 724, null, {}), null);
  assert.equal(picker.pick(500, 724, undefined, {}), null);
  assert.equal(picker.pick(500, 724, { left: 0, top: 0, width: 0, height: 800 }, {}), null);
  assert.equal(picker.pick(500, 724, { left: 0, top: 0, width: 1000, height: -1 }, {}), null);
  assert.equal(picker.pick(500, 724, { left: NaN, top: 0, width: 1000, height: 800 }, {}), null);
  assert.equal(picker.pick(NaN, 724, { left: 0, top: 0, width: 1000, height: 800 }, {}), null);
});

test('LakePicker：蒙版就绪时按阈值判定水体', () => {
  const rect = { left: 0, top: 0, width: 1000, height: 800 };
  const picker = new LakePicker('/mask.png');
  // 注入均匀蒙版模拟加载完成
  const makeUniform = (v) => {
    const data = new Uint8ClampedArray(4 * 4 * 4);
    for (let i = 0; i < data.length; i += 4) data[i] = v;
    return { data, width: 4, height: 4 };
  };
  picker.mask = makeUniform(0);
  picker._ready = true;
  assert.equal(picker.pick(500, 724, rect, {}), null); // 全黑：即使在水带也不算湖面
  picker.mask = makeUniform(255);
  const hit = picker.pick(500, 160, rect, {}); // 全白：高空也命中
  assert.ok(hit && near(hit.px, 0.5));

  // 自定义阈值
  const strict = new LakePicker('/mask.png', { threshold: 0.8 });
  strict.mask = makeUniform(128); // 128/255 ≈ 0.502 < 0.8
  strict._ready = true;
  assert.equal(strict.pick(500, 724, rect, {}), null);
});

test('LakePicker：dispose 安全且可重复调用', () => {
  const picker = new LakePicker('/mask.png');
  assert.doesNotThrow(() => picker.dispose());
  assert.doesNotThrow(() => picker.dispose());
  assert.equal(picker.ready, false);
  assert.equal(picker.mask, null);
  const bare = new LakePicker(undefined);
  assert.doesNotThrow(() => bare.dispose());
});

test('静态回归：源码导出约定 API 且不依赖 three', () => {
  const src = readFileSync(new URL('../src/scene/lakePick.js', import.meta.url), 'utf8');
  for (const name of ['WATER_BAND', 'screenToPhoto', 'readBackgroundView', 'waterAt', 'waterPointFromRay', 'LakePicker']) {
    assert.ok(src.includes(name), `缺少 ${name}`);
  }
  assert.ok(/export\s+const\s+WATER_BAND/.test(src));
  assert.ok(/export\s+function\s+screenToPhoto/.test(src));
  assert.ok(/export\s+function\s+readBackgroundView/.test(src));
  assert.ok(/export\s+function\s+waterAt/.test(src));
  assert.ok(/export\s+function\s+waterPointFromRay/.test(src));
  assert.ok(/export\s+class\s+LakePicker/.test(src));
  assert.ok(!/from\s+['"]three['"]/.test(src), '不应依赖 three');
  assert.ok(!/^\s*import\s/m.test(src), '应为无依赖模块');
});
