export const WISH_KEY = 'newyear-wish';

export const DEFAULT_WISH = Object.freeze({
  greeting: '2027 新年快乐',
  message: '愿新岁胜旧年',
  from: '',
});

export const WISH_LIMITS = Object.freeze({
  greeting: 24,
  message: 24,
  from: 16,
});

const clean = (value, max) =>
  String(typeof value === 'string' ? value : '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

/** 规范化愿望内容（去空白、限长、空标题/愿望语回退默认值） */
export function sanitizeWish(input) {
  const src = input && typeof input === 'object' ? input : {};
  return {
    greeting: clean(src.greeting, WISH_LIMITS.greeting) || DEFAULT_WISH.greeting,
    message: clean(src.message, WISH_LIMITS.message) || DEFAULT_WISH.message,
    from: clean(src.from, WISH_LIMITS.from),
  };
}

export function loadWish(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(WISH_KEY);
    if (!raw) return { ...DEFAULT_WISH };
    return sanitizeWish(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_WISH };
  }
}

export function saveWish(wish, storage = globalThis.localStorage) {
  const next = sanitizeWish(wish);
  try {
    storage?.setItem(WISH_KEY, JSON.stringify(next));
  } catch {
    /* 隐私模式等场景下忽略存储失败 */
  }
  return next;
}
