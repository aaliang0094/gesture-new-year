import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  LANTERNS_KEY,
  MAX_LANTERNS,
  LANTERN_LIMITS,
  sanitizeLantern,
  loadLanterns,
  saveLanterns,
  addLantern,
  removeLantern,
  formatLanternTime,
} from '../src/storage/lanterns.js';

/** 基于内存 Map 模拟 localStorage */
function memoryStorage() {
  const store = new Map();
  return {
    store,
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
}

test('sanitizeLantern 规范化字段、去空白限长并过滤空项', () => {
  const input = { id: ' a1 ', message: '  愿   新岁胜旧年  ', from: '  小明  ', at: 1700000000000 };
  const snapshot = { ...input };
  const ok = sanitizeLantern(input);
  assert.deepEqual(ok, { id: 'a1', message: '愿 新岁胜旧年', from: '小明', at: 1700000000000 });
  assert.deepEqual(input, snapshot, '不修改入参');

  const long = sanitizeLantern({ id: 'x', message: '祝'.repeat(50), from: 'b'.repeat(50), at: 1 });
  assert.equal(long.message.length, LANTERN_LIMITS.message);
  assert.equal(long.from.length, LANTERN_LIMITS.from);
  assert.equal(sanitizeLantern({ id: 'x', message: '平安', at: 1 }).from, '');

  // 空愿望 / 空 id / 缺少字段 / 非对象 → null，且不抛错
  assert.equal(sanitizeLantern({ id: 'x', message: '   ' }), null);
  assert.equal(sanitizeLantern({ id: 'x' }), null);
  assert.equal(sanitizeLantern({ id: '', message: '平安' }), null);
  assert.equal(sanitizeLantern({ id: '   ', message: '平安' }), null);
  assert.equal(sanitizeLantern({ message: '平安' }), null);
  assert.equal(sanitizeLantern({ id: 7, message: '平安' }), null);
  assert.equal(sanitizeLantern(null), null);
  assert.equal(sanitizeLantern(42), null);
  assert.equal(sanitizeLantern('str'), null);
  assert.equal(sanitizeLantern(undefined), null);

  // at 非有限数回退 0
  for (const bad of [NaN, Infinity, -Infinity, '123', null, undefined, {}]) {
    assert.equal(sanitizeLantern({ id: 'x', message: '平安', at: bad }).at, 0);
  }
  assert.equal(sanitizeLantern({ id: 'x', message: '平安', at: -5 }).at, -5);
});

test('addLantern 新记录置顶且不修改入参', () => {
  const list = [{ id: 'old', message: '旧愿望', from: '', at: 1 }];
  const snapshot = JSON.parse(JSON.stringify(list));
  const now = 1700000000000;
  const next = addLantern(list, { message: '  新年暴富  ', from: ' 小明 ' }, now);

  assert.deepEqual(list, snapshot, '不修改入参数组');
  assert.notEqual(next, list);
  assert.equal(next.length, 2);
  assert.equal(next[1].id, 'old');

  const top = next[0];
  assert.equal(top.message, '新年暴富');
  assert.equal(top.from, '小明');
  assert.equal(top.at, now);
  assert.ok(typeof top.id === 'string' && top.id.length > 0);
  assert.ok(top.id.startsWith(`${now.toString(36)}-`), `id=${top.id}`);
});

test('addLantern 相同 message + from 去重并置顶，更新 at', () => {
  const list = [
    { id: 'a', message: '平安喜乐', from: '小明', at: 100 },
    { id: 'b', message: '万事胜意', from: '小红', at: 200 },
    { id: 'c', message: '平安喜乐', from: '', at: 300 },
  ];
  const snapshot = JSON.parse(JSON.stringify(list));
  const next = addLantern(list, { message: ' 平安喜乐 ', from: ' 小明 ' }, 500);

  assert.deepEqual(list, snapshot, '不修改入参数组');
  assert.equal(next.length, 3);
  assert.equal(next[0].message, '平安喜乐');
  assert.equal(next[0].from, '小明');
  assert.equal(next[0].at, 500);
  assert.notEqual(next[0].id, 'a', '去重后生成新 id');
  assert.deepEqual(next.slice(1).map((it) => it.id), ['b', 'c']);

  // 署名不同不算重复
  const other = addLantern(list, { message: '平安喜乐', from: '小红' }, 600);
  assert.equal(other.length, 4);
});

test('addLantern 超过 MAX_LANTERNS 截断最旧，空愿望返回等价新数组', () => {
  let list = [];
  for (let i = 0; i < MAX_LANTERNS + 3; i++) {
    list = addLantern(list, { message: `愿望${i}`, from: '' }, 1000 + i);
  }
  assert.equal(list.length, MAX_LANTERNS);
  assert.equal(list[0].message, `愿望${MAX_LANTERNS + 2}`);
  assert.equal(list[list.length - 1].message, '愿望3');
  assert.equal(new Set(list.map((it) => it.id)).size, MAX_LANTERNS);

  const src = [{ id: 'x', message: '旧', from: '', at: 1 }];
  const empty = addLantern(src, { message: '   ', from: '小明' }, 999);
  assert.deepEqual(empty, src);
  assert.notEqual(empty, src, '返回新数组而非原引用');
  assert.deepEqual(addLantern(src, null, 999), src);
  assert.deepEqual(addLantern(src, undefined, 999), src);
});

test('addLantern 同毫秒多次调用生成不同 id', () => {
  const now = 1700000000000;
  const a = addLantern([], { message: '同毫秒', from: '' }, now);
  const b = addLantern([], { message: '同毫秒', from: '' }, now);
  const c = addLantern(a, { message: '另一条', from: '' }, now);
  assert.ok(a[0].id && b[0].id && c[0].id);
  assert.notEqual(a[0].id, b[0].id);
  assert.notEqual(c[0].id, a[0].id);
  assert.equal(new Set([a[0].id, b[0].id, c[0].id]).size, 3);
  assert.equal(c.length, 2);
});

test('removeLantern 删除指定 id 且不修改入参', () => {
  const list = [
    { id: 'a', message: 'A', from: '', at: 1 },
    { id: 'b', message: 'B', from: '', at: 2 },
  ];
  const snapshot = JSON.parse(JSON.stringify(list));
  const next = removeLantern(list, 'a');
  assert.deepEqual(next, [list[1]]);
  assert.equal(list.length, 2, '不修改入参');
  assert.deepEqual(list, snapshot);
  assert.notEqual(next, list);

  const unknown = removeLantern(list, 'zzz');
  assert.deepEqual(unknown, list);
  assert.notEqual(unknown, list, '未知 id 返回等价新数组');

  assert.deepEqual(removeLantern(null, 'a'), []);
  assert.deepEqual(removeLantern(undefined, 'a'), []);
});

test('loadLanterns / saveLanterns 往返、截断并容忍损坏数据', () => {
  const storage = memoryStorage();
  assert.deepEqual(loadLanterns(storage), []);

  const list = [
    { id: 'b', message: '暴富', from: '小明', at: 200 },
    { id: 'a', message: '平安', from: '', at: 100 },
  ];
  const listSnapshot = JSON.parse(JSON.stringify(list));
  const saved = saveLanterns(list, storage);
  assert.deepEqual(saved, list);
  assert.deepEqual(list, listSnapshot, '不修改入参');
  assert.ok(storage.store.get(LANTERNS_KEY).includes('暴富'));
  assert.deepEqual(loadLanterns(storage), list);

  // 保存时清洗空项并截断到 MAX_LANTERNS
  const many = [
    { id: 'bad', message: '  ' },
    null,
    ...Array.from({ length: MAX_LANTERNS + 5 }, (_, i) => ({ id: `id-${i}`, message: `愿望${i}`, from: '', at: i })),
  ];
  const truncated = saveLanterns(many, storage);
  assert.equal(truncated.length, MAX_LANTERNS);
  assert.ok(truncated.every((it) => it && it.id && it.message));
  assert.equal(loadLanterns(storage).length, MAX_LANTERNS);

  // 损坏 JSON / 非数组 → []
  storage.setItem(LANTERNS_KEY, '{broken json');
  assert.deepEqual(loadLanterns(storage), []);
  storage.setItem(LANTERNS_KEY, JSON.stringify({ message: '不是数组' }));
  assert.deepEqual(loadLanterns(storage), []);
  storage.setItem(LANTERNS_KEY, 'null');
  assert.deepEqual(loadLanterns(storage), []);

  // 列表内含非法项：过滤并清洗
  storage.setItem(
    LANTERNS_KEY,
    JSON.stringify([null, 3, { id: '', message: '旧记录' }, { id: 'ok', message: '有效', at: 'x' }])
  );
  assert.deepEqual(loadLanterns(storage), [{ id: 'ok', message: '有效', from: '', at: 0 }]);

  // 超出上限的已存数据读取时也截断
  storage.setItem(LANTERNS_KEY, JSON.stringify(truncated.concat(truncated)));
  assert.equal(loadLanterns(storage).length, MAX_LANTERNS);

  // 存储抛错时不崩溃
  const broken = {
    getItem() {
      throw new Error('denied');
    },
    setItem() {
      throw new Error('denied');
    },
  };
  assert.deepEqual(loadLanterns(broken), []);
  assert.deepEqual(saveLanterns(list, broken), list);
  assert.deepEqual(loadLanterns(null), []);
  assert.deepEqual(saveLanterns(null, memoryStorage()), []);
});

test('formatLanternTime 返回 M月D日，非法时间返回空串', () => {
  assert.equal(formatLanternTime(new Date(2027, 0, 5, 12).getTime()), '1月5日');
  assert.equal(formatLanternTime(new Date(2026, 11, 31, 23, 59).getTime()), '12月31日');
  assert.equal(formatLanternTime(new Date(2027, 9, 15).getTime()), '10月15日');
  for (const bad of [NaN, Infinity, -Infinity, undefined, null, '2027-01-01', 1e20, {}]) {
    assert.equal(formatLanternTime(bad), '', `bad=${String(bad)}`);
  }
});

test('静态回归：场景与面板模块保留契约中的关键实现', async () => {
  const scene = await readFile(new URL('../src/scene/wishLanterns.js', import.meta.url), 'utf8');
  assert.match(scene, /export class WishLanterns/);
  assert.match(scene, /layers\.enable\(1\)/);
  assert.match(scene, /AdditiveBlending/);
  assert.match(scene, /Sprite/);
  assert.match(scene, /setTheme\s*\(/);
  assert.match(scene, /CanvasTexture/);
  assert.match(scene, /SRGBColorSpace/);
  assert.match(scene, /depthWrite:\s*false/);
  assert.match(scene, /frustumCulled\s*=\s*false/);
  assert.match(scene, /renderOrder\s*=\s*2/);
  assert.match(scene, /activeCount/);

  const panel = await readFile(new URL('../src/ui/lanternPanel.js', import.meta.url), 'utf8');
  assert.match(panel, /export class LanternPanel/);
  assert.match(panel, /lantern-modal/);
  assert.match(panel, /lantern-list/);
  assert.match(panel, /lantern-empty/);
  assert.match(panel, /lantern-release/);
  assert.match(panel, /lantern-item/);
  assert.match(panel, /rerelease/);
  assert.match(panel, /remove/);
  assert.doesNotMatch(panel, /localStorage/);
});
