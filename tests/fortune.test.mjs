import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  FORTUNE_TAGS,
  FORTUNE_KEYWORDS,
  FORTUNES,
  sanitizeKeyword,
  matchFortuneTag,
  drawFortune,
} from '../src/config/fortune.js';
import { FORTUNE_KEY, loadLastFortune, saveLastFortune } from '../src/storage/fortune.js';
import { FortunePanel } from '../src/ui/fortunePanel.js';

const LEVELS = new Set(['上上签', '上签', '吉签']);
const PHRASE_RE = /^[\u4e00-\u9fa5]{4,8}$/;
const POEM_RE = /^[^，。]+，[^，。]+。$/;

test('签库完整性：数量、唯一 id、签类覆盖、签级、phrase、签诗与祝福语', () => {
  assert.ok(FORTUNES.length >= 18, `签库只有 ${FORTUNES.length} 条`);
  const ids = new Set();
  const counts = {};
  for (const f of FORTUNES) {
    assert.equal(typeof f.id, 'string', 'id 类型');
    assert.ok(f.id.length > 0, 'id 非空');
    assert.ok(!ids.has(f.id), `id 重复：${f.id}`);
    ids.add(f.id);

    assert.ok(f.tag in FORTUNE_TAGS, `${f.id} tag 非法：${f.tag}`);
    counts[f.tag] = (counts[f.tag] || 0) + 1;

    assert.ok(LEVELS.has(f.level), `${f.id} level 非法：${f.level}`);
    assert.ok(typeof f.title === 'string' && f.title.length > 0, `${f.id} 缺签名`);
    assert.match(f.phrase, PHRASE_RE, `${f.id} phrase 不合法：${f.phrase}`);
    assert.match(f.poem, POEM_RE, `${f.id} poem 格式不合法：${f.poem}`);
    assert.ok(typeof f.blessing === 'string' && f.blessing.length > 0, `${f.id} 缺祝福语`);
    assert.ok([...f.blessing].length <= 40, `${f.id} 祝福语超过 40 字`);
  }

  for (const tag of Object.keys(FORTUNE_TAGS)) {
    const min = tag === 'general' ? 4 : 3;
    assert.ok((counts[tag] || 0) >= min, `${tag} 签数不足 ${min}：${counts[tag] || 0}`);
  }
  assert.equal(Object.keys(FORTUNE_KEYWORDS).length, 5);
  for (const f of FORTUNES) assert.ok(f.phrase.length >= 4 && f.phrase.length <= 8);
});

test('sanitizeKeyword：非字符串、去空白、小写、截断 12', () => {
  assert.equal(sanitizeKeyword(null), '');
  assert.equal(sanitizeKeyword(undefined), '');
  assert.equal(sanitizeKeyword(123), '');
  assert.equal(sanitizeKeyword({}), '');
  assert.equal(sanitizeKeyword(''), '');
  assert.equal(sanitizeKeyword('  暴富  '), '暴富');
  assert.equal(sanitizeKeyword('CP'), 'cp');
  assert.equal(sanitizeKeyword('  Offer '), 'offer');
  assert.equal(sanitizeKeyword('我要 上岸'), '我要上岸');
  assert.equal(sanitizeKeyword('a'.repeat(30)).length, 12);
  assert.equal(sanitizeKeyword('一二三四五六七八九十十一十二十三'), '一二三四五六七八九十十一');
});

test('matchFortuneTag：关键词命中对应签类，无命中回退 general', () => {
  assert.equal(matchFortuneTag('暴富'), 'wealth');
  assert.equal(matchFortuneTag('我要上岸'), 'study');
  assert.equal(matchFortuneTag('offer'), 'study');
  assert.equal(matchFortuneTag('Offer'), 'study');
  assert.equal(matchFortuneTag('  OFFER  '), 'study');
  assert.equal(matchFortuneTag('脱单'), 'love');
  assert.equal(matchFortuneTag('CP'), 'love');
  assert.equal(matchFortuneTag('平安'), 'health');
  assert.equal(matchFortuneTag('升职'), 'career');
  assert.equal(matchFortuneTag('加薪'), 'career');
  assert.equal(matchFortuneTag(''), 'general');
  assert.equal(matchFortuneTag('   '), 'general');
  assert.equal(matchFortuneTag('随便写点什么'), 'general');
  assert.equal(matchFortuneTag(null), 'general');
  assert.equal(matchFortuneTag(42), 'general');
});

test('drawFortune：关键词决定签池，rng 边界稳健', () => {
  for (const rng of [() => 0, () => 0.5, () => 0.999, () => 1, () => 5, () => -1, () => NaN]) {
    const f = drawFortune({ keyword: '暴富', rng });
    assert.equal(f.tag, 'wealth', `rng 边界应仍在财运签池，得到 ${f.id}`);
  }
  const low = drawFortune({ keyword: '暴富', rng: () => 0 });
  const high = drawFortune({ keyword: '暴富', rng: () => 0.999 });
  const wealth = FORTUNES.filter((f) => f.tag === 'wealth');
  assert.equal(low.id, wealth[0].id);
  assert.equal(high.id, wealth[wealth.length - 1].id);

  assert.equal(drawFortune({ keyword: '我要上岸', rng: () => 0.999 }).tag, 'study');
  assert.equal(drawFortune({ keyword: '脱单', rng: () => 0.3 }).tag, 'love');
  assert.equal(drawFortune({ keyword: '平安', rng: () => 0.7 }).tag, 'health');
  assert.equal(drawFortune({ keyword: '升职', rng: () => 0.4 }).tag, 'career');

  // keyword 为空 / 无命中：走 general 福签池（属于全库）
  const generalPool = FORTUNES.filter((f) => f.tag === 'general');
  const all = drawFortune({ keyword: '', rng: () => 0.999 });
  assert.ok(FORTUNES.includes(all));
  assert.equal(all.tag, 'general');
  assert.equal(drawFortune({ keyword: '', rng: () => 0 }).id, generalPool[0].id);
  const unmatched = drawFortune({ keyword: '无关键词命中', rng: () => 0.42 });
  assert.ok(FORTUNES.includes(unmatched));
  assert.equal(unmatched.tag, 'general');
});

test('drawFortune：excludeId 不连续重复，单签签池直接返回', () => {
  // 同一签池多次抽取（变化 rng）不连续重复
  let seed = 12345;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  let last = null;
  for (let i = 0; i < 60; i++) {
    const next = drawFortune({ keyword: '暴富', excludeId: last?.id ?? null, rng });
    assert.equal(next.tag, 'wealth');
    if (last) assert.notEqual(next.id, last.id, '不应连续抽到同一签');
    last = next;
  }

  // 确定性地排除上一次
  const wealth = FORTUNES.filter((f) => f.tag === 'wealth');
  const excluded = drawFortune({ keyword: '暴富', excludeId: wealth[0].id, rng: () => 0 });
  assert.equal(excluded.id, wealth[1].id);

  // excludeId 不在当前签池时不影响结果
  assert.equal(drawFortune({ keyword: '暴富', excludeId: 'love-single', rng: () => 0 }).id, wealth[0].id);

  // 只有一个签的自定义签池：即使被排除也直接返回它
  const only = { id: 'only', tag: 'love', title: '独一份签' };
  assert.equal(drawFortune({ keyword: '脱单', excludeId: 'only', pool: [only], rng: () => 0 }), only);
  assert.equal(drawFortune({ keyword: '脱单', excludeId: 'other', pool: [only], rng: () => 0.999 }), only);

  // 签池无匹配 tag / 签池为空时回退
  const tiny = [
    { id: 'a', tag: 'health' },
    { id: 'b', tag: 'health' },
  ];
  assert.equal(drawFortune({ keyword: '暴富', pool: tiny, rng: () => 0.999 }).id, 'b');
  assert.ok(FORTUNES.includes(drawFortune({ keyword: '暴富', pool: [], rng: () => 0.5 })));
});

test('drawFortune：非法参数不抛错', () => {
  assert.ok(FORTUNES.includes(drawFortune()));
  assert.ok(FORTUNES.includes(drawFortune(null)));
  assert.ok(FORTUNES.includes(drawFortune(undefined)));
  assert.ok(FORTUNES.includes(drawFortune('暴富')));
  assert.ok(FORTUNES.includes(drawFortune({ keyword: 123, excludeId: 456, rng: 'not-a-fn' })));
  assert.equal(drawFortune({ keyword: '暴富', rng: null }).tag, 'wealth');
});

function memoryStorage() {
  const store = new Map();
  return {
    store,
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
  };
}

test('loadLastFortune / saveLastFortune：往返、规范化与容错', () => {
  const storage = memoryStorage();
  assert.equal(loadLastFortune(storage), null);
  assert.equal(loadLastFortune({}), null);
  assert.equal(loadLastFortune(undefined), null);

  const saved = saveLastFortune({ id: 'wealth-koi', keyword: '  暴富  ', at: 1700000000000 }, storage);
  assert.deepEqual(saved, { id: 'wealth-koi', keyword: '暴富', at: 1700000000000 });
  assert.deepEqual(loadLastFortune(storage), saved);
  assert.ok(storage.store.get(FORTUNE_KEY).includes('wealth-koi'));

  // keyword 清洗截断 12、at 非有限数回退当前时间
  const long = saveLastFortune({ id: 'general-wish', keyword: 'a'.repeat(30), at: 'bad' }, storage);
  assert.equal(long.keyword.length, 12);
  assert.ok(Number.isFinite(long.at));
  assert.ok(Math.abs(long.at - Date.now()) < 5000);
  const nanAt = saveLastFortune({ id: 'x', keyword: '', at: NaN }, storage);
  assert.ok(Number.isFinite(nanAt.at));

  // 空记录 / 非法记录返回 null 且不覆盖已有记录
  for (const bad of [null, undefined, {}, { id: '' }, { id: '   ' }, { id: 123 }, 'str', 42]) {
    assert.equal(saveLastFortune(bad, storage), null);
  }
  assert.equal(loadLastFortune(storage).id, 'x');

  // 损坏 JSON / 非对象 / 非字符串 id / 非法 at
  storage.setItem(FORTUNE_KEY, '{broken json');
  assert.equal(loadLastFortune(storage), null);
  storage.setItem(FORTUNE_KEY, '"just a string"');
  assert.equal(loadLastFortune(storage), null);
  storage.setItem(FORTUNE_KEY, JSON.stringify({ id: '', keyword: '暴富', at: 1 }));
  assert.equal(loadLastFortune(storage), null);
  storage.setItem(FORTUNE_KEY, JSON.stringify({ id: '  idle  ', keyword: 'Offer', at: 'oops' }));
  const loaded = loadLastFortune(storage);
  assert.equal(loaded.id, 'idle');
  assert.equal(loaded.keyword, 'offer');
  assert.ok(Number.isFinite(loaded.at));

  // 存储抛错时不崩溃
  const broken = {
    getItem() {
      throw new Error('denied');
    },
    setItem() {
      throw new Error('denied');
    },
  };
  assert.equal(loadLastFortune(broken), null);
  const fallback = saveLastFortune({ id: 'career-fly', keyword: '升职', at: 5 }, broken);
  assert.deepEqual(fallback, { id: 'career-fly', keyword: '升职', at: 5 });
});

test('FortunePanel 在无 DOM 环境可安全构造与调用', () => {
  const panel = new FortunePanel({
    last: FORTUNES[0],
    onDraw: () => FORTUNES[1],
  });
  assert.equal(panel.isOpen, false);
  panel.open();
  panel.toggle();
  panel.close();
  panel.setResult({ ...FORTUNES[0], title: '测试签' });
  panel.setResult(null);
  panel.setResult({});
  panel.dispose();

  const empty = new FortunePanel();
  empty.open();
  empty.setResult(FORTUNES[0]);
  empty.dispose();
});

test('静态回归：fortunePanel.js 使用契约约定的 id', () => {
  const src = readFileSync(new URL('../src/ui/fortunePanel.js', import.meta.url), 'utf8');
  for (const id of [
    'fortune-modal',
    'fortune-close',
    'fortune-keyword',
    'fortune-result',
    'fortune-tag',
    'fortune-level',
    'fortune-result-title',
    'fortune-poem',
    'fortune-blessing',
    'fortune-draw',
  ]) {
    assert.ok(src.includes(id), `fortunePanel.js 缺少 ${id}`);
  }
  assert.ok(src.includes('再抽一签'), '缺少按钮文案切换');
  assert.ok(src.includes('Escape'), '缺少 Escape 关闭');
  assert.ok(src.includes('setAttribute') && src.includes('data-tag'), '缺少 data-tag 设置');
});
