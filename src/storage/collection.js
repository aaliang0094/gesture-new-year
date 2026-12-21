import { sanitizeOwned } from '../config/fireworkBox.js';

export const COLLECTION_KEY = 'newyear-box-collection';

/** 读取已拥有 id 列表，损坏 JSON / 抛错 / 非数组 → []，并 sanitizeOwned */
export function loadOwned(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(COLLECTION_KEY);
    if (!raw) return [];
    return sanitizeOwned(JSON.parse(raw));
  } catch {
    return [];
  }
}

/** 保存已拥有 id 列表（先 sanitizeOwned）；写入失败不抛错；返回保存后的数组 */
export function saveOwned(ids, storage = globalThis.localStorage) {
  const next = sanitizeOwned(ids);
  try {
    storage?.setItem(COLLECTION_KEY, JSON.stringify(next));
  } catch {
    /* 隐私模式等场景下忽略存储失败 */
  }
  return next;
}

/** 标记获得某款：无效 id 或已存在时返回等价新数组；否则追加到末尾返回新数组（不修改入参） */
export function markOwned(ids, id) {
  const next = sanitizeOwned(ids);
  if (sanitizeOwned([id]).length && !next.includes(id)) next.push(id);
  return next;
}
