import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { CHARGE, chargePower, chargeScale, chargedStyle } from '../src/interaction/chargeMath.js';
import { ChargeFireworks } from '../src/interaction/chargeFireworks.js';

test('CHARGE 常量冻结且取值符合契约', () => {
  assert.ok(Object.isFrozen(CHARGE));
  assert.deepEqual({ ...CHARGE }, { startDelay: 0.25, fullTime: 1.4, moveCancel: 14 });
});

test('chargePower 按真实时间线性蓄力并夹到 0..1', () => {
  assert.equal(chargePower(0), 0);
  assert.equal(chargePower(0.1), 0);
  assert.equal(chargePower(CHARGE.startDelay), 0, '恰好 startDelay 仍为 0');
  assert.ok(Math.abs(chargePower(0.825) - 0.5) < 1e-9, '中间点线性');
  assert.ok(Math.abs(chargePower(1.0) - 0.75 / 1.15) < 1e-9);
  assert.equal(chargePower(CHARGE.fullTime), 1);
  assert.equal(chargePower(5), 1);

  // NaN / 负数 / undefined 等非法输入 → 0
  assert.equal(chargePower(NaN), 0);
  assert.equal(chargePower(-1), 0);
  assert.equal(chargePower(undefined), 0);
  assert.equal(chargePower('0.8'), 0);
  assert.equal(chargePower(Infinity), 0);

  // 自定义 cfg
  const cfg = { startDelay: 1, fullTime: 2 };
  assert.equal(chargePower(0.5, cfg), 0);
  assert.equal(chargePower(1, cfg), 0);
  assert.ok(Math.abs(chargePower(1.5, cfg) - 0.5) < 1e-9);
  assert.equal(chargePower(2, cfg), 1);
  assert.equal(chargePower(3, cfg), 1);
});

test('chargeScale 将蓄力值映射为 1..2.1，越界与非法输入夹到合法范围', () => {
  assert.equal(chargeScale(0), 1);
  assert.ok(Math.abs(chargeScale(1) - 2.1) < 1e-9);
  assert.ok(Math.abs(chargeScale(0.5) - 1.55) < 1e-9);
  assert.equal(chargeScale(-1), 1);
  assert.equal(chargeScale(2), chargeScale(1));
  assert.equal(chargeScale(NaN), 1);
  assert.equal(chargeScale(undefined), 1);
  assert.equal(chargeScale(Infinity), 1);
});

test('chargedStyle 按蓄力分档选择花型，非法输入回退 peony', () => {
  assert.equal(chargedStyle(0), 'peony');
  assert.equal(chargedStyle(0.33), 'peony');
  assert.equal(chargedStyle(1 / 3), 'double');
  assert.equal(chargedStyle(0.5), 'double');
  assert.equal(chargedStyle(0.66), 'double');
  assert.equal(chargedStyle(2 / 3), 'grand');
  assert.equal(chargedStyle(1), 'grand');
  assert.equal(chargedStyle(NaN), 'peony');
  assert.equal(chargedStyle(undefined), 'peony');
  assert.equal(chargedStyle('0.9'), 'peony');
});

test('chargeFireworks.js 静态回归：导出类、指针清理、蓄力环与 rAF', async () => {
  const src = await readFile(new URL('../src/interaction/chargeFireworks.js', import.meta.url), 'utf8');
  assert.match(src, /export class ChargeFireworks/);
  assert.match(src, /get isCharging\(\)/);
  assert.match(src, /get power\(\)/);
  assert.match(src, /cancel\(\)/);
  assert.match(src, /dispose\(\)/);
  assert.match(src, /pointercancel/);
  assert.match(src, /removeEventListener\('blur'/);
  assert.match(src, /charge-ring/);
  assert.match(src, /requestAnimationFrame/);
  // 不依赖 three
  assert.doesNotMatch(src, /from\s+['"]three['"]/);

  // 纯函数文件不访问 DOM 全局
  const mathSrc = await readFile(new URL('../src/interaction/chargeMath.js', import.meta.url), 'utf8');
  assert.doesNotMatch(mathSrc, /\b(document|window)\b/);
});

/** 行为测试用假环境：可控时间、rAF 队列与只收集监听器的假 canvas */
function withFakeEnv(fn) {
  const origPerf = globalThis.performance;
  const origRaf = globalThis.requestAnimationFrame;
  const origCancel = globalThis.cancelAnimationFrame;
  let now = 1000;
  let rafQueue = [];
  globalThis.performance = { now: () => now };
  globalThis.requestAnimationFrame = (cb) => {
    rafQueue.push(cb);
    return rafQueue.length;
  };
  globalThis.cancelAnimationFrame = () => {};
  const advance = (ms) => {
    now += ms;
  };
  const flushRaf = () => {
    const queue = rafQueue;
    rafQueue = [];
    for (const cb of queue) cb(now);
  };
  const canvas = makeCanvas();
  const restore = () => {
    globalThis.performance = origPerf;
    globalThis.requestAnimationFrame = origRaf;
    globalThis.cancelAnimationFrame = origCancel;
  };
  try {
    return fn({ canvas, advance, flushRaf });
  } finally {
    restore();
  }
}

function makeCanvas() {
  const map = new Map();
  return {
    addEventListener(type, fn) {
      if (!map.has(type)) map.set(type, []);
      map.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = map.get(type) || [];
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    },
    fire(type, event = {}) {
      for (const fn of [...(map.get(type) || [])]) fn(event);
    },
  };
}

const down = (canvas, extra = {}) =>
  canvas.fire('pointerdown', { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 100, clientY: 120, ...extra });
const up = (canvas, extra = {}) =>
  canvas.fire('pointerup', { pointerId: 1, pointerType: 'mouse', clientX: 100, clientY: 120, ...extra });

test('ChargeFireworks：250–400ms 松手只发射蓄力烟花，抑制同手势普通点击', () => {
  withFakeEnv(({ canvas, advance, flushRaf }) => {
    const calls = { start: 0, release: [], cancel: 0 };
    const charge = new ChargeFireworks(canvas, {
      onStart: () => calls.start++,
      onRelease: (info) => calls.release.push(info),
      onCancel: () => calls.cancel++,
    });

    down(canvas);
    advance(320);
    flushRaf();
    assert.equal(charge.isCharging, true);
    assert.equal(charge.blocksClick, true);
    assert.equal(calls.start, 1);

    // 监听器按真实注册顺序：ChargeFireworks 先处理 pointerup，PointerControls 随后读取 blocksClick
    up(canvas);
    assert.equal(calls.release.length, 1);
    assert.ok(Math.abs(calls.release[0].power - chargePower(0.32)) < 1e-9);
    assert.equal(calls.release[0].clientX, 100);
    assert.equal(calls.release[0].clientY, 120);
    assert.equal(charge.isCharging, false);
    assert.equal(charge.blocksClick, true, '松手当帧仍应抑制普通点击');

    // 下一次按下恢复普通点击
    down(canvas);
    assert.equal(charge.blocksClick, false);
    up(canvas);
    assert.equal(calls.release.length, 1, '短按不触发蓄力释放');
    assert.equal(calls.cancel, 0);
    charge.dispose();
  });
});

test('ChargeFireworks：低帧率下来不及 rAF 标记也会配对 start/release，不泄漏状态', () => {
  withFakeEnv(({ canvas, advance }) => {
    const calls = { start: 0, release: [], cancel: 0 };
    const charge = new ChargeFireworks(canvas, {
      onStart: () => calls.start++,
      onRelease: (info) => calls.release.push(info),
      onCancel: () => calls.cancel++,
    });

    down(canvas);
    advance(258); // 超过 startDelay，但 rAF 从未执行
    up(canvas);
    assert.equal(calls.start, 1);
    assert.equal(calls.release.length, 1);
    assert.ok(calls.release[0].power > 0);
    assert.equal(calls.cancel, 0);
    assert.equal(charge.isCharging, false);
    assert.equal(charge.blocksClick, true);
    charge.dispose();
  });
});

test('ChargeFireworks：短按不蓄力；蓄力中拖动 / 右键菜单取消并复位', () => {
  withFakeEnv(({ canvas, advance, flushRaf }) => {
    const calls = { start: 0, release: [], cancel: 0 };
    const charge = new ChargeFireworks(canvas, {
      onStart: () => calls.start++,
      onRelease: (info) => calls.release.push(info),
      onCancel: () => calls.cancel++,
    });

    // 短按：< startDelay
    down(canvas);
    advance(80);
    up(canvas);
    assert.equal(calls.start, 0);
    assert.equal(calls.release.length, 0);
    assert.equal(charge.blocksClick, false);

    // 蓄力中拖动超过 14px → 取消
    down(canvas);
    advance(400);
    flushRaf();
    assert.equal(charge.isCharging, true);
    canvas.fire('pointermove', { pointerId: 1, clientX: 130, clientY: 120 });
    assert.equal(calls.cancel, 1);
    assert.equal(charge.isCharging, false);
    assert.equal(charge.blocksClick, false);
    up(canvas);
    assert.equal(calls.release.length, 0);

    // 长按触发右键菜单：preventDefault 并取消
    down(canvas);
    advance(400);
    flushRaf();
    let prevented = false;
    canvas.fire('contextmenu', { preventDefault: () => (prevented = true) });
    assert.equal(prevented, true);
    assert.equal(calls.cancel, 2);
    assert.equal(calls.release.length, 0);
    charge.dispose();
  });
});
