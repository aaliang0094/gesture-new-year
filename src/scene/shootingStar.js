import * as THREE from 'three';
import { mulberry32 } from '../utils/random.js';

/** 屏幕像素命中检测（纯函数，可单测） */
export function isMeteorHit(screenX, screenY, clickX, clickY, radius = 48) {
  return Math.hypot(screenX - clickX, screenY - clickY) <= radius;
}

function makeStreakTexture(width = 256, height = 32) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d');

  // 横向渐变：尾部透明 → 头部明亮
  const grad = g.createLinearGradient(0, 0, width, 0);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.22)');
  grad.addColorStop(0.9, 'rgba(255,255,255,0.9)');
  grad.addColorStop(1, 'rgba(255,255,255,1)');
  g.fillStyle = grad;
  g.fillRect(0, 0, width, height);

  // 头部亮斑
  g.globalCompositeOperation = 'lighter';
  const head = g.createRadialGradient(width - 10, height / 2, 0, width - 10, height / 2, height * 0.9);
  head.addColorStop(0, 'rgba(255,255,255,1)');
  head.addColorStop(0.4, 'rgba(255,255,255,0.45)');
  head.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = head;
  g.fillRect(0, 0, width, height);

  // 纵向柔化：上下边缘渐隐
  g.globalCompositeOperation = 'destination-in';
  const vGrad = g.createLinearGradient(0, 0, 0, height);
  vGrad.addColorStop(0, 'rgba(255,255,255,0)');
  vGrad.addColorStop(0.5, 'rgba(255,255,255,1)');
  vGrad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = vGrad;
  g.fillRect(0, 0, width, height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 偶尔划过夜空的流星（可点击许愿） */
export class ShootingStars {
  constructor(scene, { poolSize = 3 } = {}) {
    this.rand = mulberry32(6060);
    this.texture = makeStreakTexture();
    this.geometry = new THREE.PlaneGeometry(1, 1);
    this.items = [];
    this.nextSpawn = 2.5;
    this._v = new THREE.Vector3();

    for (let i = 0; i < poolSize; i++) {
      const material = new THREE.MeshBasicMaterial({
        map: this.texture,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0,
      });
      const mesh = new THREE.Mesh(this.geometry, material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      // layer 1：供湖面倒影单独渲染（见 FireworksReflection）
      mesh.layers.enable(1);
      scene.add(mesh);
      this.items.push({
        mesh,
        active: false,
        t: 0,
        duration: 1,
        start: new THREE.Vector3(),
        head: new THREE.Vector3(),
        dir: new THREE.Vector3(),
        length: 9,
        distance: 34,
      });
    }
  }

  setColors(theme) {
    for (const item of this.items) {
      item.mesh.material.color.setRGB(...theme.star).multiplyScalar(0.85);
    }
  }

  _spawn() {
    const item = this.items.find((it) => !it.active);
    if (!item) return;
    const r = this.rand;
    item.active = true;
    item.t = 0;
    item.duration = 0.9 + r() * 0.5;
    item.length = 7 + r() * 6;
    item.distance = 26 + r() * 16;
    const side = r() < 0.5 ? 1 : -1;
    item.start.set(-side * (14 + r() * 12), 15 + r() * 9, -14 - r() * 14);
    item.dir.set(side * 0.85, -0.42 - r() * 0.12, 0.08).normalize();
    item.mesh.visible = true;
    item.mesh.rotation.z = Math.atan2(item.dir.y, item.dir.x);
  }

  /** 立即生成一颗流星（调试 / 测试用） */
  spawn() {
    this._spawn();
  }

  /**
   * 点击命中检测：返回被点中的流星头部世界坐标，未命中返回 null
   */
  pick(clientX, clientY, canvas, camera, radius = 48) {
    if (!canvas || !camera) return null;
    const rect = canvas.getBoundingClientRect();
    const v = this._v;
    for (const item of this.items) {
      if (!item.active) continue;
      v.copy(item.head).project(camera);
      if (v.z < -1 || v.z > 1) continue;
      const sx = rect.left + (v.x * 0.5 + 0.5) * rect.width;
      const sy = rect.top + (-v.y * 0.5 + 0.5) * rect.height;
      if (isMeteorHit(sx, sy, clientX, clientY, radius)) {
        return { x: item.head.x, y: item.head.y, z: item.head.z };
      }
    }
    return null;
  }

  update(dt, time) {
    if (time > this.nextSpawn) {
      this._spawn();
      this.nextSpawn = time + 3.5 + this.rand() * 6;
    }
    for (const item of this.items) {
      if (!item.active) continue;
      item.t += dt;
      const p = item.t / item.duration;
      if (p >= 1) {
        item.active = false;
        item.mesh.visible = false;
        continue;
      }
      item.head.copy(item.start).addScaledVector(item.dir, item.distance * p);
      const center = this._v.copy(item.head).addScaledVector(item.dir, -item.length / 2);
      item.mesh.position.copy(center);
      item.mesh.scale.set(item.length, 0.42, 1);
      item.mesh.material.opacity = Math.sin(Math.PI * p) * 0.95;
    }
  }

  dispose() {
    this.texture.dispose();
    this.geometry.dispose();
    for (const item of this.items) item.mesh.material.dispose();
  }
}
