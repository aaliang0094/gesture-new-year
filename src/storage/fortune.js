import { sanitizeKeyword } from '../config/fortune.js';

export const FORTUNE_KEY = 'newyear-fortune';

/**
 * 规范化抽签记录：{ id, keyword, at }；id 非空字符串，keyword 清洗截断 12，
 * at 有限数默认当前时间；非法输入返回 null
 */
function sanitizeRecord(input, now = Date.now()) {
  if (!input || typeof input !== 'object') return null;
  const id = typeof input.id === 'string' ? input.id.trim() : '';
  if (!id) return null;
  const at = Number.isFinite(input.at) ? input.at : now;
  return { id, keyword: sanitizeKeyword(input.keyword), at };
}

/** 读取上次抽签记录：{ id: string, keyword: string, at: number } 或 null；容忍损坏数据与抛错 */
export function loadLastFortune(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(FORTUNE_KEY);
    if (!raw) return null;
    return sanitizeRecord(JSON.parse(raw));
  } catch {
    return null;
  }
}

/**
 * 保存上次抽签记录（规范化：id 非空字符串，keyword 清洗截断 12，at 有限数默认 Date.now()）；
 * 失败不抛错；返回保存后的记录或 null
 */
export function saveLastFortune(record, storage = globalThis.localStorage) {
  const next = sanitizeRecord(record);
  if (!next) return null;
  try {
    storage?.setItem(FORTUNE_KEY, JSON.stringify(next));
  } catch {
    /* 隐私模式等场景下忽略存储失败 */
  }
  return next;
}
