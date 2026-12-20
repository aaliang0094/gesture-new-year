/**
 * 跨年倒计时纯函数（不依赖 DOM，可单测）
 */

/** 下一个元旦 0 点（本地时区），若已是 1 月 1 日之后则自然滚到下一年 */
export function nextMidnight(now = new Date()) {
  return new Date(now.getFullYear() + 1, 0, 1, 0, 0, 0, 0);
}

/** 距离目标时间的毫秒数（负数夹到 0） */
export function remainingMs(now, target = nextMidnight(now)) {
  const t = target instanceof Date ? target.getTime() : Number(target);
  return Math.max(0, t - now.getTime());
}

/**
 * 把剩余毫秒格式化为倒计时
 * @param {number} ms
 * @returns {{ days:number, hours:number, minutes:number, seconds:number, text:string }}
 */
export function formatCountdown(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  const hms = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  return { days, hours, minutes, seconds, text: days > 0 ? `${days} 天 ${hms}` : hms };
}
