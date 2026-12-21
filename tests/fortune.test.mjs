import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FORTUNE_TAGS,
  FORTUNE_KEYWORDS,
  FORTUNES,
  sanitizeKeyword,
  matchFortuneTag,
  drawFortune,
  drawRandomFortune,
} from '../src/config/fortune.js';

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

test('drawRandomFortune：全签库随机、排除上一条且边界稳健', () => {
  // 确定性 rng 分布在全部签库（不局限于 general）
  assert.equal(drawRandomFortune({ rng: () => 0 }).id, FORTUNES[0].id);
  assert.equal(drawRandomFortune({ rng: () => 0.999 }).id, FORTUNES[FORTUNES.length - 1].id);
  const tags = new Set();
  let seed = 7;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  let last = null;
  for (let i = 0; i < 120; i++) {
    const next = drawRandomFortune({ excludeId: last?.id ?? null, rng });
    assert.ok(FORTUNES.includes(next));
    if (last) assert.notEqual(next.id, last.id, '不应连续抽到同一签');
    tags.add(next.tag);
    last = next;
  }
  assert.ok(tags.size >= 4, `随机抽签应覆盖多个签类，实际 ${[...tags].join(',')}`);

  // 排除上一条：rng=0 跳过第一条
  assert.equal(drawRandomFortune({ excludeId: FORTUNES[0].id, rng: () => 0 }).id, FORTUNES[1].id);
  // 单签签池即使被排除也返回它
  const only = { id: 'only', tag: 'general', title: '独一份签' };
  assert.equal(drawRandomFortune({ excludeId: 'only', pool: [only], rng: () => 0 }), only);
  // 非法输入不抛错
  for (const rng of [() => 1, () => 5, () => -1, () => NaN, () => 'x', null, undefined]) {
    assert.ok(FORTUNES.includes(drawRandomFortune({ rng })));
  }
  assert.ok(FORTUNES.includes(drawRandomFortune()));
  assert.ok(FORTUNES.includes(drawRandomFortune(null)));
  assert.ok(FORTUNES.includes(drawRandomFortune({ pool: [], rng: () => 0.5 })));
});
