import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  FIREWORK_SCALE_MIDI,
  noteIndexForHeight,
  noteMidiForHeight,
  midiToFrequency,
  beatFireworkPlan,
} from '../src/audio/rhythm.js';

test('烟花音阶：10 个音、严格升序、F 大调五声音阶、冻结', () => {
  assert.equal(FIREWORK_SCALE_MIDI.length, 10);
  assert.ok(Object.isFrozen(FIREWORK_SCALE_MIDI));
  for (let i = 0; i < FIREWORK_SCALE_MIDI.length; i++) {
    if (i > 0) assert.ok(FIREWORK_SCALE_MIDI[i] > FIREWORK_SCALE_MIDI[i - 1], '音阶必须严格升序');
    assert.ok([5, 7, 9, 0, 2].includes(FIREWORK_SCALE_MIDI[i] % 12), `非 F 大调五声音级：${FIREWORK_SCALE_MIDI[i]}`);
  }
});

test('noteIndexForHeight / noteMidiForHeight：顶部最高音、底部最低音、单调不增', () => {
  assert.equal(noteIndexForHeight(0), 9);
  assert.equal(noteIndexForHeight(1), 0);
  assert.equal(noteMidiForHeight(0), 86);
  assert.equal(noteMidiForHeight(1), 65);
  // 0.5 落在中间（下标 4 或 5）
  const mid = noteIndexForHeight(0.5);
  assert.ok(mid === 4 || mid === 5, `mid=${mid}`);
  assert.equal(noteMidiForHeight(0.5), FIREWORK_SCALE_MIDI[mid]);

  let prev = Infinity;
  for (let i = 0; i <= 100; i++) {
    const idx = noteIndexForHeight(i / 100);
    assert.ok(Number.isInteger(idx) && idx >= 0 && idx <= 9);
    assert.ok(idx <= prev, '越往下音越低');
    prev = idx;
    assert.equal(noteMidiForHeight(i / 100), FIREWORK_SCALE_MIDI[idx]);
  }

  // 越界与非法输入稳健
  assert.equal(noteIndexForHeight(-2), 9);
  assert.equal(noteIndexForHeight(2), 0);
  for (const bad of [NaN, undefined, null, Infinity, -Infinity, 'abc', {}]) {
    assert.equal(noteIndexForHeight(bad), noteIndexForHeight(0.5));
    assert.equal(noteMidiForHeight(bad), FIREWORK_SCALE_MIDI[noteIndexForHeight(0.5)]);
  }
});

test('midiToFrequency：A4 = 440，八度翻倍，非法输入回退 440', () => {
  assert.ok(Math.abs(midiToFrequency(69) - 440) < 1e-9);
  assert.ok(Math.abs(midiToFrequency(81) - 880) < 1e-9);
  assert.ok(Math.abs(midiToFrequency(60) - 261.6256) < 1e-3);
  for (const bad of [NaN, undefined, null, Infinity, -Infinity, 'x']) {
    assert.equal(midiToFrequency(bad), 440);
  }
});

test('beatFireworkPlan：重拍 accent 左、次强拍 light 右、其他拍 null、左右严格交替', () => {
  for (let beat = 0; beat < 8; beat++) {
    assert.deepEqual(beatFireworkPlan({ beat, beatInBar: 0, bar: 0 }), { kind: 'accent', side: -1 });
    assert.deepEqual(beatFireworkPlan({ beat, beatInBar: 2, bar: 1 }), { kind: 'light', side: 1 });
    assert.equal(beatFireworkPlan({ beat, beatInBar: 1 }), null);
    assert.equal(beatFireworkPlan({ beat, beatInBar: 3 }), null);
  }

  // 模拟一个小节内的顺序：重拍左 → 次强拍右（严格交替）
  const sides = [0, 1, 2, 3].map((beatInBar) => beatFireworkPlan({ beat: 1, beatInBar, bar: 0 })?.side ?? null);
  assert.deepEqual(sides, [-1, null, 1, null]);

  // 缺省 / 非有限 beat 不影响结果
  assert.deepEqual(beatFireworkPlan({ beatInBar: 0 }), { kind: 'accent', side: -1 });
  assert.deepEqual(beatFireworkPlan({ beat: NaN, beatInBar: 2 }), { kind: 'light', side: 1 });
  assert.deepEqual(beatFireworkPlan({ beat: Infinity, beatInBar: 0 }), { kind: 'accent', side: -1 });

  // beatInBar 非法 → null
  for (const beatInBar of [undefined, NaN, Infinity, -1, 4, 1.5, '0', null]) {
    assert.equal(beatFireworkPlan({ beat: 0, beatInBar }), null, `beatInBar=${beatInBar}`);
  }
  // 非法入参不抛错
  for (const bad of [undefined, null, 0, 'x', []]) {
    assert.equal(beatFireworkPlan(bad), null);
  }
});

test('静态回归：导出 5 个 API，不访问 DOM / three', () => {
  const src = readFileSync(new URL('../src/audio/rhythm.js', import.meta.url), 'utf8');
  for (const name of ['FIREWORK_SCALE_MIDI', 'noteIndexForHeight', 'noteMidiForHeight', 'midiToFrequency', 'beatFireworkPlan']) {
    assert.ok(src.includes(`export const ${name}`) || src.includes(`export function ${name}`), `缺少导出 ${name}`);
  }
  assert.ok(!/\bimport\b/.test(src), '不应有外部依赖');
  assert.ok(!/\b(document|window|THREE)\b/.test(src), '不应访问 DOM / three');
});
