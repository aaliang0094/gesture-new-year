import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeWish, loadWish, saveWish, DEFAULT_WISH, WISH_KEY, WISH_LIMITS } from '../src/storage/wish.js';
import { fitFormationScale } from '../src/scene/skyWish.js';

test('sanitizeWish 去空白、限长并回退默认值', () => {
  const s = sanitizeWish({ greeting: '  Happy   New Year  ', message: '', from: '  小明  ' });
  assert.equal(s.greeting, 'Happy New Year');
  assert.equal(s.message, DEFAULT_WISH.message);
  assert.equal(s.from, '小明');

  const long = sanitizeWish({ greeting: 'a'.repeat(50), message: '祝'.repeat(50), from: 'b'.repeat(50) });
  assert.equal(long.greeting.length, WISH_LIMITS.greeting);
  assert.equal(long.message.length, WISH_LIMITS.message);
  assert.equal(long.from.length, WISH_LIMITS.from);

  assert.deepEqual(sanitizeWish({}), { ...DEFAULT_WISH });
  assert.deepEqual(sanitizeWish(null), { ...DEFAULT_WISH });
  assert.deepEqual(sanitizeWish({ greeting: 123, message: undefined }), { ...DEFAULT_WISH });
});

test('loadWish / saveWish 读写存储并容忍损坏数据', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
  assert.deepEqual(loadWish(storage), { ...DEFAULT_WISH });

  const saved = saveWish({ greeting: '2027 新年快乐', message: '暴富暴瘦', from: '测试' }, storage);
  assert.equal(saved.message, '暴富暴瘦');
  assert.ok(store.get(WISH_KEY).includes('暴富暴瘦'));
  assert.deepEqual(loadWish(storage), saved);

  storage.setItem(WISH_KEY, '{broken json');
  assert.deepEqual(loadWish(storage), { ...DEFAULT_WISH });

  // 存储抛错时不崩溃
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.deepEqual(loadWish(broken), { ...DEFAULT_WISH });
  assert.equal(saveWish({ message: '平安' }, broken).message, '平安');
});

test('fitFormationScale 横屏取宽度上限，竖屏/远距自动缩小', () => {
  const sample = { halfW: 1, halfH: 0.2 };
  const landscape = fitFormationScale(sample, { aspect: 1.6, fov: 45, dist: 20 });
  assert.ok(Math.abs(landscape - 7.2) < 1e-6, `landscape=${landscape}`);

  const portrait = fitFormationScale(sample, { aspect: 9 / 16, fov: 45, dist: 20 });
  assert.ok(portrait < landscape, '竖屏应比横屏小');
  assert.ok(portrait > 1);

  const far = fitFormationScale(sample, { aspect: 1.6, fov: 45, dist: 40 });
  assert.ok(Math.abs(far - 7.2) < 1e-6, '距离足够远时仍受 widthCap 限制');

  const near = fitFormationScale(sample, { aspect: 1.6, fov: 45, dist: 6 });
  assert.ok(near < landscape, '距离很近时按视锥缩放');
});

test('fitFormationScale 高文字受高度上限约束，并容忍空采样', () => {
  const tall = fitFormationScale({ halfW: 0.2, halfH: 1 }, { aspect: 1.6, fov: 45, dist: 20 });
  assert.ok(Math.abs(tall - 3.2) < 1e-6, `tall=${tall}`);
  const fallback = fitFormationScale(null, { aspect: 1.6, fov: 45, dist: 20 });
  assert.ok(Number.isFinite(fallback) && fallback > 0);
});
