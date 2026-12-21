import { LAKE_BOUNDS, SCULPTURE_BOUNDS } from '../config/constants.js';

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/** 默认判定平面：雕塑正对 +Z 相机（center / right / up / halfW / halfH） */
const DEFAULT_SCULPTURE_FRAME = {
  center: {
    x: (SCULPTURE_BOUNDS.minX + SCULPTURE_BOUNDS.maxX) / 2,
    y: (SCULPTURE_BOUNDS.minY + SCULPTURE_BOUNDS.maxY) / 2,
    z: 0,
  },
  right: { x: 1, y: 0, z: 0 },
  up: { x: 0, y: 1, z: 0 },
  halfW: (SCULPTURE_BOUNDS.maxX - SCULPTURE_BOUNDS.minX) / 2,
  halfH: (SCULPTURE_BOUNDS.maxY - SCULPTURE_BOUNDS.minY) / 2,
};

/**
 * 点击射线 → 交互目标（纯函数，可单测）
 * 1) 命中年份雕塑的公告板平面（默认正对 +Z，可传相机基向量）→ sculpture：粒子被弹开
 * 2) 与湖面 y=0 相交且落在圆形湖面内 → lake：水波涟漪
 * 3) 其余 → sky：沿射线取视距处的点，横向按相机右向量夹到舞台宽度、高度夹到可见天空，烟花在点击处绽放
 *
 * @param {{x:number,y:number,z:number}} origin 射线起点（相机位置）
 * @param {{x:number,y:number,z:number}} dir 射线方向
 */
export function pickTarget(origin, dir, opts = {}) {
  const {
    sculptureFrame = DEFAULT_SCULPTURE_FRAME,
    lakeRadius = LAKE_BOUNDS.radius,
    skyHalfW = 8,
    skyMinY = 7.2,
    skyMaxY = 12.5,
    skyDist = 22,
    skyRight = { x: 1, y: 0, z: 0 },
  } = opts;

  // 1) 雕塑：公告板平面 = center + right * x + up * y（传 null 可跳过，直接按天空判定）
  if (sculptureFrame) {
    const { center, right, up, halfW, halfH } = sculptureFrame;
    const nx = right.y * up.z - right.z * up.y;
    const ny = right.z * up.x - right.x * up.z;
    const nz = right.x * up.y - right.y * up.x;
    const denom = dir.x * nx + dir.y * ny + dir.z * nz;
    if (Math.abs(denom) > 1e-6) {
      const t =
        ((center.x - origin.x) * nx + (center.y - origin.y) * ny + (center.z - origin.z) * nz) / denom;
      if (t > 0.01) {
        const px = origin.x + dir.x * t - center.x;
        const py = origin.y + dir.y * t - center.y;
        const pz = origin.z + dir.z * t - center.z;
        const dx = px * right.x + py * right.y + pz * right.z;
        const dy = px * up.x + py * up.y + pz * up.z;
        if (Math.abs(dx) <= halfW && Math.abs(dy) <= halfH) {
          return { kind: 'sculpture', point: { x: origin.x + dir.x * t, y: origin.y + dir.y * t, z: origin.z + dir.z * t } };
        }
      }
    }
  }

  // 2) 湖面
  if (dir.y < -1e-5) {
    const t = -origin.y / dir.y;
    if (t > 0.01) {
      const x = origin.x + dir.x * t;
      const z = origin.z + dir.z * t;
      if (Math.hypot(x, z) <= lakeRadius) {
        return { kind: 'lake', point: { x, y: 0, z } };
      }
    }
  }

  // 3) 天空：横向偏移相对相机视线轴计算，相机转到任意方位都能落在点击的那一侧
  const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
  const px = origin.x + (dir.x / len) * skyDist;
  const py = origin.y + (dir.y / len) * skyDist;
  const pz = origin.z + (dir.z / len) * skyDist;
  const lateral = (px - origin.x) * skyRight.x + (py - origin.y) * skyRight.y + (pz - origin.z) * skyRight.z;
  const shift = clamp(lateral, -skyHalfW, skyHalfW) - lateral;
  return {
    kind: 'sky',
    point: {
      x: px + skyRight.x * shift,
      y: clamp(py, skyMinY, skyMaxY),
      z: pz + skyRight.z * shift,
    },
  };
}
