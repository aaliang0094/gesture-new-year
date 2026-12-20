import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextMidnight, remainingMs, formatCountdown } from '../src/time/clock.js';
import { targetYear, previousYear } from '../src/config/year.js';

test('nextMidnight 返回下一个本地元旦 0 点', () => {
  const now = new Date(2026, 11, 20, 15, 30, 0);
  const t = nextMidnight(now);
  assert.equal(t.getFullYear(), 2027);
  assert.equal(t.getMonth(), 0);
  assert.equal(t.getDate(), 1);
  assert.equal(t.getHours(), 0);
  assert.equal(t.getMinutes(), 0);
  assert.equal(t.getSeconds(), 0);
  assert.equal(t.getMilliseconds(), 0);

  // 1 月 1 日当天也滚到下一年
  const jan1 = new Date(2027, 0, 1, 0, 30, 0);
  assert.equal(nextMidnight(jan1).getFullYear(), 2028);
});

test('remainingMs 返回毫秒差，负数夹到 0', () => {
  const now = new Date(2026, 11, 31, 23, 59, 0);
  const target = new Date(2027, 0, 1, 0, 0, 0);
  assert.equal(remainingMs(now, target), 60000);
  assert.equal(remainingMs(target, now), 0);
  assert.equal(remainingMs(now, target.getTime()), 60000);
  // 默认目标为下一个元旦
  const r = remainingMs(now);
  assert.ok(r > 0 && r <= 86400000);
});

test('formatCountdown 格式化天/时/分/秒', () => {
  assert.deepEqual(formatCountdown(0), { days: 0, hours: 0, minutes: 0, seconds: 0, text: '00:00:00' });
  assert.deepEqual(formatCountdown(-500), { days: 0, hours: 0, minutes: 0, seconds: 0, text: '00:00:00' });

  const r = formatCountdown(((1 * 24 + 1) * 3600 + 1 * 60 + 1) * 1000 + 999);
  assert.equal(r.days, 1);
  assert.equal(r.hours, 1);
  assert.equal(r.minutes, 1);
  assert.equal(r.seconds, 1);
  assert.equal(r.text, '1 天 01:01:01');

  const short = formatCountdown((2 * 3600 + 3 * 60 + 4) * 1000);
  assert.equal(short.days, 0);
  assert.equal(short.text, '02:03:04');
});

test('targetYear / previousYear 计算跨年雕塑年份', () => {
  assert.equal(targetYear(new Date(2026, 11, 20)), 2027);
  assert.equal(targetYear(new Date(2027, 0, 1)), 2028);
  assert.equal(previousYear(2027), 2026);
  assert.equal(previousYear(targetYear(new Date(2026, 5, 1))), 2026);
});
