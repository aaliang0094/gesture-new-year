import { FONT_STACK, FONT_WEIGHT } from './textRaster.js';

/**
 * 把年份文字栅格化成 alpha 蒙版（需要 DOM canvas）
 * 字体与粒子文字保持一致：衬线 700 字重
 */
export function rasterYearMask(text, { fontSize = 300, pad = 36, weight = FONT_WEIGHT } = {}) {
  const str = String(text ?? '').trim();
  const measure = document.createElement('canvas').getContext('2d');
  const font = `${weight} ${fontSize}px ${FONT_STACK}`;
  measure.font = font;
  const width = Math.max(8, Math.ceil(measure.measureText(str).width) + pad * 2);
  const height = Math.max(8, Math.ceil(fontSize * 1.2) + pad * 2);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d');
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff';
  g.fillText(str, width / 2, height / 2);

  const data = g.getImageData(0, 0, width, height).data;
  const mask = new Uint8Array(width * height);
  for (let i = 0, j = 3; i < mask.length; i++, j += 4) mask[i] = data[j];
  return { mask, width, height };
}
