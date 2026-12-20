import { sampleMask } from './textLayout.js';

export const FONT_STACK = `Georgia, 'Times New Roman', 'Songti SC', 'STSong', 'Noto Serif CJK SC', serif`;
export const FONT_WEIGHT = 700;
const MAX_W = 920;

/** 把一行文字栅格化成点阵采样（需要 DOM canvas） */
function rasterLine(text, fontSize, maxPoints, { color, step = 2, threshold = 130 }) {
  const measure = document.createElement('canvas').getContext('2d');
  const fit = (t, start, min) => {
    let size = start;
    while (size > min) {
      measure.font = `${FONT_WEIGHT} ${size}px ${FONT_STACK}`;
      if (measure.measureText(t).width <= MAX_W) break;
      size -= 4;
    }
    return size;
  };
  const size = fit(text, fontSize, 30);
  const pad = 24;
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d');
  const font = `${FONT_WEIGHT} ${size}px ${FONT_STACK}`;
  g.font = font;
  canvas.width = Math.max(8, Math.ceil(g.measureText(text).width) + pad * 2);
  canvas.height = Math.max(8, Math.ceil(size * 1.35) + pad * 2);
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff';
  g.fillText(text, canvas.width / 2, canvas.height / 2);
  const data = g.getImageData(0, 0, canvas.width, canvas.height).data;
  const mask = new Uint8Array(canvas.width * canvas.height);
  for (let i = 0, j = 3; i < mask.length; i++, j += 4) mask[i] = data[j];
  const raster = sampleMask(mask, canvas.width, canvas.height, { step, threshold, maxPoints });
  return { raster, color };
}

/** 把若干行点阵合并成 fireworks.launchText 可用的采样（最长边映射到 [-1, 1]） */
function packLines(lines) {
  if (lines.length === 0) {
    return { points: new Float32Array(0), colors: new Float32Array(0), count: 0, halfW: 1, halfH: 0.2 };
  }
  const gap = 30;
  const totalW = Math.max(...lines.map((l) => l.raster.width), 1);
  const totalH = lines.reduce((a, l) => a + l.raster.height, 0) + gap * (lines.length - 1);
  const maxDim = Math.max(totalW, totalH);
  const factor = 2 / maxDim;
  const halfW = totalW / maxDim;
  const halfH = totalH / maxDim;

  let count = 0;
  for (const l of lines) count += l.raster.count;
  const points = new Float32Array(count * 2);
  const colors = new Float32Array(count * 3);

  let cursor = 0;
  let top = totalH / 2;
  for (const { raster, color } of lines) {
    const centerY = top - raster.height / 2;
    top -= raster.height + gap;
    for (let i = 0; i < raster.count; i++) {
      points[cursor * 2] = (raster.points[i * 2] - raster.cx) * factor;
      points[cursor * 2 + 1] = (centerY - (raster.points[i * 2 + 1] - raster.cy)) * factor;
      colors[cursor * 3] = color[0];
      colors[cursor * 3 + 1] = color[1];
      colors[cursor * 3 + 2] = color[2];
      cursor++;
    }
  }
  return { points, colors, count, halfW, halfH };
}

/**
 * 愿望语 + 署名点阵（文字烟花与定格文字共用）
 */
export function rasterizeWishSample(message, from = '') {
  const msg = String(message || '').trim();
  const sig = String(from || '').trim();
  const lines = [];
  if (msg) lines.push(rasterLine(msg, 128, 3200, { color: [1.75, 1.5, 0.88] }));
  if (sig) lines.push(rasterLine(`—— ${sig}`, 78, 1100, { color: [1.6, 1.1, 0.5] }));
  return packLines(lines);
}

/** 年份大字点阵（跨年演出的「2027」造型烟花） */
export function rasterizeYearSample(text) {
  const str = String(text || '').trim();
  if (!str) return packLines([]);
  return packLines([rasterLine(str, 168, 2200, { color: [1.9, 1.6, 1.0], step: 2, threshold: 120 })]);
}
