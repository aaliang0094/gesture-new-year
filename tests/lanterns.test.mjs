import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { LANTERN_BLESSINGS, pickLanternBlessing } from '../src/config/lanternBlessings.js';

test('LANTERN_BLESSINGS：祝福语数量、唯一性、纯中文 4 字且冻结', () => {
  assert.ok(Object.isFrozen(LANTERN_BLESSINGS));
  assert.ok(LANTERN_BLESSINGS.length >= 10, `祝福语只有 ${LANTERN_BLESSINGS.length} 条`);
  assert.equal(new Set(LANTERN_BLESSINGS).size, LANTERN_BLESSINGS.length, '祝福语不应重复');
  for (const text of LANTERN_BLESSINGS) {
    assert.match(text, /^[\u4e00-\u9fa5]{4}$/, `祝福语不合法：${text}`);
  }
});

test('pickLanternBlessing：rng 边界稳健、尽量不与上一条重复', () => {
  assert.equal(pickLanternBlessing(() => 0), LANTERN_BLESSINGS[0]);
  assert.equal(pickLanternBlessing(() => 0.999), LANTERN_BLESSINGS[LANTERN_BLESSINGS.length - 1]);
  // 越界 / 非法 rng 仍返回合法祝福语
  for (const rng of [() => 1, () => 5, () => -1, () => NaN, () => 'x', null, undefined]) {
    assert.ok(LANTERN_BLESSINGS.includes(pickLanternBlessing(rng)));
  }
  // 排除上一条：即使 rng=0 也不会立刻重复
  const first = pickLanternBlessing(() => 0);
  const next = pickLanternBlessing(() => 0, first);
  assert.notEqual(next, first);
  assert.ok(LANTERN_BLESSINGS.includes(next));

  // 连续抽取多次不会连续重复
  let seed = 42;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  let last = '';
  for (let i = 0; i < 50; i++) {
    const picked = pickLanternBlessing(rng, last);
    assert.ok(LANTERN_BLESSINGS.includes(picked));
    if (last) assert.notEqual(picked, last, '不应连续抽到同一条祝福语');
    last = picked;
  }
});

test('wishLanterns.js 静态回归：布幡文字、飘动着色器、层 1 倒影与随机祝福', async () => {
  const src = await readFile(new URL('../src/scene/wishLanterns.js', import.meta.url), 'utf8');
  assert.match(src, /pickLanternBlessing/);
  assert.match(src, /fillText\(/);
  assert.match(src, /PlaneGeometry\(/);
  assert.match(src, /ShaderMaterial/);
  assert.match(src, /layers\.enable\(1\)/);
  assert.match(src, /AdditiveBlending/);
  assert.match(src, /uPhase/);
  assert.match(src, /release\(text = ''\)/);
  assert.match(src, /setTheme\(theme\)/);
});
