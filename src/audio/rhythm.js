/**
 * 烟花音阶与音乐踩点纯函数（不依赖 DOM / three / Web Audio）
 */

/** 烟花音阶：F 大调五声音阶（与《Auld Lang Syne》同调），从低到高 10 个音（MIDI） */
export const FIREWORK_SCALE_MIDI = Object.freeze([65, 67, 69, 72, 74, 77, 79, 81, 84, 86]);

/**
 * 屏幕高度（0 顶部 → 1 底部）→ 音阶下标（顶部为最高音，底部为最低音）
 * 非法输入按 0.5 处理；结果夹在 0 .. length - 1
 * @param {number} yFromTop
 * @returns {number}
 */
export function noteIndexForHeight(yFromTop) {
  const y = typeof yFromTop === 'number' && Number.isFinite(yFromTop) ? yFromTop : 0.5;
  if (y <= 0) return FIREWORK_SCALE_MIDI.length - 1;
  if (y >= 1) return 0;
  return Math.round((1 - y) * (FIREWORK_SCALE_MIDI.length - 1));
}

/**
 * 屏幕高度 → MIDI 音高（顶部最高音，底部最低音）
 * @param {number} yFromTop
 * @returns {number}
 */
export function noteMidiForHeight(yFromTop) {
  return FIREWORK_SCALE_MIDI[noteIndexForHeight(yFromTop)];
}

/**
 * MIDI → 频率（Hz，A4 = 69 → 440）；非有限输入回退 440
 * @param {number} midi
 * @returns {number}
 */
export function midiToFrequency(midi) {
  const m = typeof midi === 'number' && Number.isFinite(midi) ? midi : 69;
  return 440 * Math.pow(2, (m - 69) / 12);
}

/**
 * 音乐踩点计划（纯函数）：
 * - beatInBar === 0 → { kind: 'accent', side: -1 }（重拍，屏幕左侧）
 * - beatInBar === 2 → { kind: 'light', side: 1 }（次强拍，屏幕右侧）
 * - 其他拍 / 非法输入 → null
 * 每小节只发射重拍与次强拍两发，左右严格交替（左 → 右 → 左 → 右）
 * @param {{ beat?: number, beatInBar?: number, bar?: number }} [info]
 * @returns {{ kind: 'accent' | 'light', side: -1 | 1 } | null}
 */
export function beatFireworkPlan(info = {}) {
  const { beatInBar } = info && typeof info === 'object' ? info : {};
  if (!Number.isInteger(beatInBar) || beatInBar < 0 || beatInBar > 3) return null;
  if (beatInBar === 0) return { kind: 'accent', side: -1 };
  if (beatInBar === 2) return { kind: 'light', side: 1 };
  return null;
}
