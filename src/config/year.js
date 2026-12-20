/** 下一个元旦的年份（纯函数） */
export function targetYear(now = new Date()) {
  return now.getFullYear() + 1;
}

/** 跨年雕塑在 "跨年" 之前显示的年份（纯函数） */
export function previousYear(year) {
  return year - 1;
}
