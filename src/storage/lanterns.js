export const LANTERNS_KEY = 'newyear-lanterns';
export const MAX_LANTERNS = 24;
export const LANTERN_LIMITS = Object.freeze({ message: 24, from: 16 });

/** 去空白并限长（非字符串按空串处理） */
const clean = (value, max) =>
  String(typeof value === 'string' ? value : '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

let idCounter = 0;

/** 生成唯一 id：`${时间戳36进制}-${计数器+随机后缀}`，同毫秒多次调用也不重复 */
function makeId(stamp) {
  idCounter = (idCounter + 1) % 0x100000;
  const rand = Math.random().toString(36).slice(2, 6);
  return `${stamp.toString(36)}-${idCounter.toString(36)}${rand}`;
}

/**
 * 规范化单条天灯记录：{ id, message, from, at }
 * message 为空或 id 为空 → 返回 null；非法输入不抛错
 */
export function sanitizeLantern(input) {
  const src = input && typeof input === 'object' ? input : {};
  const id = typeof src.id === 'string' ? src.id.trim() : '';
  const message = clean(src.message, LANTERN_LIMITS.message);
  if (!id || !message) return null;
  return {
    id,
    message,
    from: clean(src.from, LANTERN_LIMITS.from),
    at: Number.isFinite(src.at) ? src.at : 0,
  };
}

/** 读取列表（最新在前），容忍损坏 JSON / 抛错 / 非数组 → 返回清洗后的数组 */
export function loadLanterns(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(LANTERNS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(sanitizeLantern).filter(Boolean).slice(0, MAX_LANTERNS);
  } catch {
    return [];
  }
}

/** 保存列表：清洗（过滤空项、按 MAX_LANTERNS 截断）并写入；写入失败不抛错；返回保存后的数组 */
export function saveLanterns(list, storage = globalThis.localStorage) {
  const cleaned = (Array.isArray(list) ? list : [])
    .map(sanitizeLantern)
    .filter(Boolean)
    .slice(0, MAX_LANTERNS);
  try {
    storage?.setItem(LANTERNS_KEY, JSON.stringify(cleaned));
  } catch {
    /* 隐私模式等场景下忽略存储失败 */
  }
  return cleaned;
}

/**
 * 追加一盏天灯记录：wish = { message, from }，now = 毫秒时间戳（默认 Date.now()）
 * - 已有相同 message + from 的记录时先移除旧记录再放到最前（去重）
 * - 生成唯一 id：`${now.toString(36)}-${随机后缀}`（保证同毫秒多次调用不重复）
 * - 截断到 MAX_LANTERNS；message 为空时原样返回新数组（不修改入参）
 */
export function addLantern(list, wish, now = Date.now()) {
  const base = Array.isArray(list) ? list.slice() : [];
  const src = wish && typeof wish === 'object' ? wish : {};
  const message = clean(src.message, LANTERN_LIMITS.message);
  if (!message) return base;

  const from = clean(src.from, LANTERN_LIMITS.from);
  const at = Number.isFinite(now) ? Math.trunc(now) : Date.now();
  const rest = base.filter((it) => {
    if (!it || typeof it !== 'object') return true;
    return !(clean(it.message, LANTERN_LIMITS.message) === message && clean(it.from, LANTERN_LIMITS.from) === from);
  });
  return [{ id: makeId(at), message, from, at }, ...rest].slice(0, MAX_LANTERNS);
}

/** 删除指定 id，返回新数组，不修改入参 */
export function removeLantern(list, id) {
  const arr = Array.isArray(list) ? list : [];
  return arr.filter((it) => it?.id !== id);
}

/** 格式化为「M月D日」，非法时间返回空字符串 */
export function formatLanternTime(at) {
  if (!Number.isFinite(at)) return '';
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}
