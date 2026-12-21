/** 湖面水带回退范围与蒙版阈值 */
export const WATER_BAND = Object.freeze({ min: 0.02, max: 0.18, threshold: 0.35 });

/** 视图参数默认值（与背景 / 倒影着色器保持一致） */
const VIEW_DEFAULTS = Object.freeze({
  yaw: 0,
  hfov: 1.2,
  photoAngle: 1.2,
  zoom: 1,
  imageAspect: 16 / 9,
  screenAspect: 1.6,
  shiftY: 0,
});

/** 有限数取值，否则回退默认值 */
function finiteOr(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

/** 夹在 [min, max] 区间 */
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * 屏幕 UV → 照片全景坐标，与 background / reflection 着色器逐项一致
 * @param {number} vUvX 0 左 → 1 右
 * @param {number} vUvY 0 底 → 1 顶
 * @param {{ yaw?: number, hfov?: number, photoAngle?: number, zoom?: number,
 *           imageAspect?: number, screenAspect?: number, shiftY?: number }} [view]
 * @returns {{ px: number, stY: number }} px、stY 均在 0..1（极端输入夹取）
 */
export function screenToPhoto(vUvX, vUvY, view = {}) {
  const v = view && typeof view === 'object' ? view : {};
  const yaw = finiteOr(v.yaw, VIEW_DEFAULTS.yaw);
  const hfov = finiteOr(v.hfov, VIEW_DEFAULTS.hfov);
  const photoAngle = Math.max(1e-4, finiteOr(v.photoAngle, VIEW_DEFAULTS.photoAngle));
  const zoom = Math.max(0.1, finiteOr(v.zoom, VIEW_DEFAULTS.zoom));
  const imageAspect = finiteOr(v.imageAspect, VIEW_DEFAULTS.imageAspect);
  const screenAspect = finiteOr(v.screenAspect, VIEW_DEFAULTS.screenAspect);
  const shiftY = finiteOr(v.shiftY, VIEW_DEFAULTS.shiftY);

  // 非法 UV 回退中心点，越界 UV 夹取
  const uvX = clamp(finiteOr(vUvX, 0.5), 0, 1);
  const uvY = clamp(finiteOr(vUvY, 0.5), 0, 1);

  const scaleY = screenAspect > imageAspect ? imageAspect / screenAspect : 1.0;
  const az = yaw + (uvX - 0.5) * hfov / zoom;
  const t = az / photoAngle + 0.5;
  // 正模 2：JS 的 % 对负数结果为负，需再补一次
  const m = ((t % 2) + 2) % 2;
  const px = clamp(1 - Math.abs(m - 1), 0, 1);
  const stY = clamp((uvY - 0.5) * scaleY * 0.94 / zoom + 0.5 + shiftY, 0, 1);
  return { px, stY };
}

/**
 * 从背景 uniform 对象读取视图参数（容错：缺失 / 非有限数回退默认值）
 * @param {object} bgUniforms PhotoBackground.uniforms
 */
export function readBackgroundView(bgUniforms) {
  const u = bgUniforms && typeof bgUniforms === 'object' ? bgUniforms : {};
  const pick = (name, key) => finiteOr(u[name]?.value, VIEW_DEFAULTS[key]);
  return {
    yaw: pick('uYaw', 'yaw'),
    hfov: pick('uHfov', 'hfov'),
    photoAngle: pick('uPhotoAngle', 'photoAngle'),
    zoom: pick('uZoom', 'zoom'),
    imageAspect: pick('uImageAspect', 'imageAspect'),
    screenAspect: pick('uScreenAspect', 'screenAspect'),
    shiftY: finiteOr(u.uShift?.value?.y, VIEW_DEFAULTS.shiftY),
  };
}

/**
 * 采样水体蒙版：mask = { data: Uint8ClampedArray|Uint8Array, width, height }
 * @returns {number} 0..1（红色通道 / 255；无有效蒙版返回 0）
 */
export function waterAt(mask, px, stY) {
  if (!mask || typeof mask !== 'object') return 0;
  const { data, width, height } = mask;
  if (!data || !Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) return 0;
  if (data.length < width * height * 4) return 0;
  if (!Number.isFinite(px) || !Number.isFinite(stY)) return 0;

  // px、stY 夹到 0..1 后映射到像素索引
  const x = clamp(Math.floor(clamp(px, 0, 1) * width), 0, width - 1);
  // 纹理默认 flipY：stY = 0 对应图像底行
  const imageY = clamp(Math.round((1 - clamp(stY, 0, 1)) * (height - 1)), 0, height - 1);
  const value = data[(imageY * width + x) * 4];
  return Number.isFinite(value) ? value / 255 : 0;
}

/**
 * 点击射线与湖面平面 y=0 求交（纯函数）
 * @param {{x:number,y:number,z:number}} origin
 * @param {{x:number,y:number,z:number}} dir 任意长度方向向量
 * @param {{ maxRadius?: number }} [options] 超出半径时把 x/z 等比夹到半径内（默认 34）
 * @returns {{x:number,y:0,z:number} | null} 射线不向下 / 交点过近 / 非法输入 → null
 */
export function waterPointFromRay(origin, dir, options = {}) {
  if (!origin || !dir || typeof origin !== 'object' || typeof dir !== 'object') return null;
  const { x: ox, y: oy, z: oz } = origin;
  const { x: dx, y: dy, z: dz } = dir;
  if (![ox, oy, oz, dx, dy, dz].every(Number.isFinite)) return null;
  // 必须向下射向湖面
  if (dy >= 0) return null;

  const t = -oy / dy;
  // 交点过近（含起点已在平面以下）视为无效
  if (!Number.isFinite(t) || t <= 1e-4) return null;

  let x = ox + t * dx;
  let z = oz + t * dz;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;

  const maxRadius = options && Number.isFinite(options.maxRadius) && options.maxRadius > 0
    ? options.maxRadius
    : 34;
  const r = Math.hypot(x, z);
  if (r > maxRadius) {
    const k = maxRadius / r;
    x *= k;
    z *= k;
  }
  return { x, y: 0, z };
}

/**
 * 湖面点击判定器：加载 aurora-water-mask.png 到离屏 canvas 缓存像素；无 DOM 环境安全构造（ready 恒为 false）
 */
export class LakePicker {
  constructor(maskUrl, { threshold = WATER_BAND.threshold } = {}) {
    this.threshold = finiteOr(threshold, WATER_BAND.threshold);
    this.mask = null;
    this._ready = false;
    this._image = null;
    this._disposed = false;

    if (typeof document !== 'undefined' && typeof Image !== 'undefined' && maskUrl) {
      try {
        const img = new Image();
        this._image = img;
        img.onload = () => this._buildMask(img);
        img.onerror = () => {
          this.mask = null;
          this._ready = false;
        };
        img.src = maskUrl;
      } catch {
        this._image = null;
        this.mask = null;
        this._ready = false;
      }
    }
  }

  get ready() {
    return this._ready;
  }

  /** 图片加载完成后绘制到离屏 canvas 并缓存像素；失败保持未就绪 */
  _buildMask(img) {
    if (this._disposed) return;
    try {
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;
      if (!(width > 0 && height > 0)) return;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, width, height);
      const data = ctx.getImageData(0, 0, width, height).data;
      this.mask = { data, width, height };
      this._ready = true;
    } catch {
      this.mask = null;
      this._ready = false;
    }
  }

  /**
   * @param {number} clientX
   * @param {number} clientY
   * @param {{ left: number, top: number, width: number, height: number }} rect 画布视口矩形
   * @param {object} bgUniforms PhotoBackground.uniforms
   * @returns {{ px: number, stY: number } | null} 命中湖面返回照片坐标，否则 null
   */
  pick(clientX, clientY, rect, bgUniforms) {
    if (!rect || typeof rect !== 'object') return null;
    const { left, top, width, height } = rect;
    if (![left, top, width, height, clientX, clientY].every(Number.isFinite)) return null;
    if (width <= 0 || height <= 0) return null;

    const vUvX = (clientX - left) / width;
    const vUvY = 1 - (clientY - top) / height;
    const photo = screenToPhoto(vUvX, vUvY, readBackgroundView(bgUniforms));

    if (this._ready && this.mask) {
      return waterAt(this.mask, photo.px, photo.stY) >= this.threshold ? photo : null;
    }
    // 蒙版未就绪：按水带回退判定
    return photo.stY >= WATER_BAND.min && photo.stY <= WATER_BAND.max ? photo : null;
  }

  dispose() {
    this._disposed = true;
    if (this._image) {
      this._image.onload = null;
      this._image.onerror = null;
    }
    this._image = null;
    this.mask = null;
    this._ready = false;
  }
}
