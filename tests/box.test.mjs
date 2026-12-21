import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { RARITY, FIREWORK_BOX, pickBoxItem, sanitizeOwned, boxProgress } from '../src/config/fireworkBox.js';
import { COLLECTION_KEY, loadOwned, saveOwned, markOwned } from '../src/storage/collection.js';

const KNOWN_STYLES = [
  'peony', 'ring', 'willow', 'double', 'crackle', 'strobe',
  'crossette', 'palm', 'heart', 'rainbow', 'grand', 'golden',
];

test('配置完整性：12 款、id 唯一、稀有度与花型合法', () => {
  assert.equal(FIREWORK_BOX.length, 12);
  const ids = new Set();
  for (const item of FIREWORK_BOX) {
    assert.ok(typeof item.id === 'string' && item.id && !ids.has(item.id), `id 非法或重复：${item.id}`);
    ids.add(item.id);
    assert.ok(RARITY[item.rarity], `非法稀有度：${item.rarity}`);
    assert.ok(typeof item.name === 'string' && item.name.trim(), `${item.id}.name`);
    assert.ok(typeof item.desc === 'string' && item.desc.trim(), `${item.id}.desc`);
    assert.ok(item.desc.length <= 20, `${item.id}.desc 超过 20 字`);
    assert.ok(KNOWN_STYLES.includes(item.style), `${item.id}.style=${item.style}`);
  }
  for (const rarity of Object.keys(RARITY)) {
    assert.ok(FIREWORK_BOX.some((item) => item.rarity === rarity), `缺少稀有度款式：${rarity}`);
  }
  assert.equal(RARITY.common.weight, 55);
  assert.equal(RARITY.rare.weight, 32);
  assert.equal(RARITY.ssr.weight, 13);
});

test('pickBoxItem 边界：最小 rng 抽到普通，接近 1 抽到传说', () => {
  assert.equal(pickBoxItem(() => 0).rarity, 'common');
  assert.equal(pickBoxItem(() => 0.999).rarity, 'ssr');
  assert.equal(pickBoxItem(() => 0.5).rarity, 'common');
  assert.equal(pickBoxItem(() => 0.6).rarity, 'rare');
  // 越界 / 非法 rng 不抛错且仍在图鉴内
  for (const rng of [() => 1, () => -1, () => NaN, () => Infinity, null, undefined]) {
    const picked = pickBoxItem(rng);
    assert.ok(FIREWORK_BOX.includes(picked));
  }
});

test('pickBoxItem 权重分布接近 55 / 32 / 13', () => {
  const counts = { common: 0, rare: 0, ssr: 0 };
  const N = 10000;
  for (let i = 0; i < N; i++) counts[pickBoxItem(Math.random).rarity]++;
  assert.ok(Math.abs(counts.common / N - 0.55) <= 0.04, `common=${counts.common / N}`);
  assert.ok(Math.abs(counts.rare / N - 0.32) <= 0.04, `rare=${counts.rare / N}`);
  assert.ok(Math.abs(counts.ssr / N - 0.13) <= 0.04, `ssr=${counts.ssr / N}`);
});

test('pickBoxItem 同一稀有度内可抽到不同款式且返回图鉴中的对象', () => {
  const commonA = pickBoxItem(() => 0);
  const commonB = pickBoxItem(() => 0.54);
  assert.equal(commonA.rarity, 'common');
  assert.equal(commonB.rarity, 'common');
  assert.notEqual(commonA.style, commonB.style);

  const rareA = pickBoxItem(() => 0.56);
  const rareB = pickBoxItem(() => 0.86);
  assert.equal(rareA.rarity, 'rare');
  assert.equal(rareB.rarity, 'rare');
  assert.notEqual(rareA.style, rareB.style);

  const ssrA = pickBoxItem(() => 0.88);
  const ssrB = pickBoxItem(() => 0.999);
  assert.equal(ssrA.rarity, 'ssr');
  assert.equal(ssrB.rarity, 'ssr');
  assert.notEqual(ssrA.style, ssrB.style);

  assert.ok(FIREWORK_BOX.includes(commonA));
});

test('sanitizeOwned 过滤未知 id、去重保序、非数组返回空数组', () => {
  assert.deepEqual(sanitizeOwned(['ring', 'unknown', 'peony', 'ring', 123, null, 'golden']), ['ring', 'peony', 'golden']);
  assert.deepEqual(sanitizeOwned(['bad', undefined]), []);
  for (const bad of [null, undefined, 'peony', 42, { 0: 'peony', length: 1 }]) {
    assert.deepEqual(sanitizeOwned(bad), []);
  }
  // 不修改入参
  const input = ['ring', 'ring', 'unknown'];
  sanitizeOwned(input);
  assert.deepEqual(input, ['ring', 'ring', 'unknown']);
});

test('boxProgress 统计有效且不重复的 id', () => {
  assert.deepEqual(boxProgress([]), { owned: 0, total: 12, complete: false });
  assert.deepEqual(boxProgress(null), { owned: 0, total: 12, complete: false });
  assert.deepEqual(boxProgress(['peony', 'ring', 'unknown', 'peony']), { owned: 2, total: 12, complete: false });
  assert.deepEqual(boxProgress(FIREWORK_BOX.map((item) => item.id)), { owned: 12, total: 12, complete: true });
  const almost = FIREWORK_BOX.slice(0, 11).map((item) => item.id);
  assert.equal(boxProgress(almost).complete, false);
  assert.deepEqual(boxProgress([...almost, 'peony', 'unknown']), { owned: 11, total: 12, complete: false });
});

test('loadOwned / saveOwned 读写存储并容忍损坏数据', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
  assert.deepEqual(loadOwned(storage), []);

  const saved = saveOwned(['ring', 'ring', 'unknown', 'heart'], storage);
  assert.deepEqual(saved, ['ring', 'heart']);
  assert.equal(store.get(COLLECTION_KEY), JSON.stringify(['ring', 'heart']));
  assert.deepEqual(loadOwned(storage), ['ring', 'heart']);

  store.set(COLLECTION_KEY, '{broken json');
  assert.deepEqual(loadOwned(storage), []);

  store.set(COLLECTION_KEY, JSON.stringify({ id: 'peony' }));
  assert.deepEqual(loadOwned(storage), []);

  store.set(COLLECTION_KEY, JSON.stringify(['unknown', 'golden', 'golden']));
  assert.deepEqual(loadOwned(storage), ['golden']);

  // 存储抛错时不崩溃
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.deepEqual(loadOwned(broken), []);
  assert.deepEqual(saveOwned(['peony', 'unknown'], broken), ['peony']);
});

test('markOwned 追加新 id、不修改入参、无效或重复不增长', () => {
  const base = ['peony'];
  const added = markOwned(base, 'golden');
  assert.deepEqual(added, ['peony', 'golden']);
  assert.deepEqual(base, ['peony']);

  const dup = markOwned(added, 'golden');
  assert.deepEqual(dup, ['peony', 'golden']);
  assert.notEqual(dup, added);

  for (const bad of ['unknown', '', null, undefined, 123, {}]) {
    const res = markOwned(added, bad);
    assert.deepEqual(res, ['peony', 'golden']);
    assert.notEqual(res, added);
  }

  // 入参含脏数据时先清洗再追加
  assert.deepEqual(markOwned(['unknown', 'ring', 'ring'], 'palm'), ['ring', 'palm']);
  assert.deepEqual(markOwned(null, 'ring'), ['ring']);
});

test('静态回归：boxPanel.js 依赖约定的弹窗元素 id', async () => {
  const src = await readFile(new URL('../src/ui/boxPanel.js', import.meta.url), 'utf8');
  for (const id of ['box-modal', 'box-grid', 'box-draw', 'box-progress', 'box-result']) {
    assert.ok(src.includes(id), `boxPanel.js 缺少 ${id}`);
  }
});
