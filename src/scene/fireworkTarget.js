import { LAKE_BOUNDS, SCULPTURE_BOUNDS } from '../config/constants.js';

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/**
 * 点击射线 → 交互目标（纯函数，可单测）
 * 1) 命中年份雕塑包围盒（与 z=0 平面求交）→ sculpture：粒子被弹开
 * 2) 与湖面 y=0 相交且落在圆形湖面内 → lake：水波涟漪
 * 3) 其余 → sky：沿射线取视距处的点并夹到烟花舞台范围，烟花在点击处绽放
 *
 * @param {{x:number,y:number,z:number}} origin 射线起点（相机位置）
 * @param {{x:number,y:number,z:number}} dir 射线方向
 */
export function pickTarget(origin, dir, opts = {}) {
  const {
    sculpture = SCULPTURE_BOUNDS,
    lakeRadius = LAKE_BOUNDS.radius,
    skyHalfW = 8,
    skyMinY = 7.2,
    skyMaxY = 12.5,
    skyMinZ = -6,
    skyMaxZ = 2,
    skyDist = 22,
  } = opts;

  // 1) 雕塑
  if (Math.abs(dir.z) > 1e-6) {
    const t = -origin.z / dir.z;
    if (t > 0.01) {
      const x = origin.x + dir.x * t;
      const y = origin.y + dir.y * t;
      if (x >= sculpture.minX && x <= sculpture.maxX && y >= sculpture.minY && y <= sculpture.maxY) {
        return { kind: 'sculpture', point: { x, y, z: 0 } };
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

  // 3) 天空
  const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
  const x = clamp(origin.x + (dir.x / len) * skyDist, -skyHalfW, skyHalfW);
  const y = clamp(origin.y + (dir.y / len) * skyDist, skyMinY, skyMaxY);
  const z = clamp(origin.z + (dir.z / len) * skyDist, skyMinZ, skyMaxZ);
  return { kind: 'sky', point: { x, y, z } };
}
