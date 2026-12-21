import * as THREE from 'three';
import { TAU } from '../utils/random.js';

const DEFAULT_COLOR = [2.0, 1.4, 0.6]; // 默认暖金色（HDR >1 可触发泛光）
const START_Y = 0.5;
const FADE_IN = 0.8;
const FADE_OUT = 2.5;
const MAX_OPACITY = 0.9;
const BASE_WIDTH = 0.62;
const BASE_HEIGHT = 0.93;

/** 离屏绘制孔明灯纹理（64×96）：上宽下窄的灯笼轮廓 + 内部亮渐变 + 柔和外发光 */
function makeLanternTexture(width = 64, height = 96) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d');
  const cx = width / 2;

  // 柔和外发光
  const glow = g.createRadialGradient(cx, height * 0.52, 2, cx, height * 0.52, width * 0.74);
  glow.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
  glow.addColorStop(0.45, 'rgba(255, 255, 255, 0.16)');
  glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, width, height);

  // 灯笼轮廓：顶部圆拱较宽，向下收窄到灯口
  const top = height * 0.17;
  const bottom = height * 0.8;
  g.beginPath();
  g.moveTo(cx - 21, top + 6);
  g.bezierCurveTo(cx - 25, top + 26, cx - 16, height * 0.56, cx - 11, bottom);
  g.lineTo(cx + 11, bottom);
  g.bezierCurveTo(cx + 16, height * 0.56, cx + 25, top + 26, cx + 21, top + 6);
  g.quadraticCurveTo(cx, top - 8, cx - 21, top + 6);
  g.closePath();

  // 灯身：中部明亮、上下略收，底部灯口带暖色
  const body = g.createLinearGradient(0, top, 0, bottom);
  body.addColorStop(0, 'rgba(255, 244, 224, 0.62)');
  body.addColorStop(0.45, 'rgba(255, 255, 255, 0.9)');
  body.addColorStop(0.8, 'rgba(255, 244, 220, 0.95)');
  body.addColorStop(1, 'rgba(255, 226, 180, 0.85)');
  g.fillStyle = body;
  g.fill();

  // 灯口火光：在轮廓内叠一团亮光
  g.save();
  g.clip();
  const flame = g.createRadialGradient(cx, bottom, 0, cx, bottom, height * 0.36);
  flame.addColorStop(0, 'rgba(255, 255, 255, 1)');
  flame.addColorStop(0.4, 'rgba(255, 255, 255, 0.45)');
  flame.addColorStop(1, 'rgba(255, 255, 255, 0)');
  g.fillStyle = flame;
  g.fillRect(0, 0, width, height);
  g.restore();

  // 轮廓描边提亮边缘
  g.strokeStyle = 'rgba(255, 255, 255, 0.5)';
  g.lineWidth = 1.4;
  g.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

/**
 * 愿望天灯粒子/精灵群：从湖面升起的暖金孔明灯，挂 layer 1 供湖面倒影渲染
 */
export class WishLanterns {
  constructor(scene, { pixelRatio = 1, max = 12 } = {}) {
    this.scene = scene;
    this.max = Math.max(1, Math.floor(Number(max)) || 12);
    this.pixelRatio = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;
    this.disposed = false;
    this.time = 0;
    this.lanterns = [];
    this.color = new THREE.Color().setRGB(...DEFAULT_COLOR);

    this.texture = makeLanternTexture();
    // 基础材质只用于克隆（共享纹理），每盏灯持有自己的材质以便单独淡出
    this.baseMaterial = new THREE.SpriteMaterial({
      map: this.texture,
      color: this.color.clone(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
  }

  /** 放出一盏天灯。wish = { message?, from? }；返回 true / false（放出失败返回 false，不应抛错） */
  release(wish = {}) {
    if (this.disposed || !this.scene) return false;
    try {
      while (this.lanterns.length >= this.max) this._removeAt(0);
      const item = this._spawn();
      item.wish = {
        message: typeof wish?.message === 'string' ? wish.message : '',
        from: typeof wish?.from === 'string' ? wish.from : '',
      };
      this.lanterns.push(item);
      return true;
    } catch (err) {
      console.warn('放飞天灯失败：', err);
      return false;
    }
  }

  /** 按主题染色（使用 theme.palette[2] 暖金色；theme 为空时回退默认暖金） */
  setTheme(theme) {
    const c = theme?.palette?.[2];
    const rgb = Array.isArray(c) && c.length >= 3 && c.slice(0, 3).every(Number.isFinite) ? c : DEFAULT_COLOR;
    this.color.setRGB(rgb[0], rgb[1], rgb[2]);
    this.baseMaterial.color.copy(this.color);
    for (const item of this.lanterns) item.sprite.material.color.copy(this.color);
  }

  setPixelRatio(pr) {
    if (Number.isFinite(pr) && pr > 0) this.pixelRatio = pr;
  }

  /** 每帧更新：上升、摇摆、闪烁、淡入淡出，回收过期天灯（由 engine.add 调用 update(dt, time)） */
  update(dt, time) {
    const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
    this.time += step;
    for (let i = this.lanterns.length - 1; i >= 0; i--) {
      const it = this.lanterns[i];
      it.t += step;
      if (it.t >= it.life) {
        this._removeAt(i);
        continue;
      }
      const t = it.t;
      const p = Math.min(1, Math.max(0, t / it.life));
      const rise = 1 - (1 - p) * (1 - p); // 缓出：起步快、临近顶部放慢

      const x = it.x0 + Math.sin(it.swayFreq * t + it.phase) * it.swayAmp;
      const y = START_Y + (it.endY - START_Y) * rise;
      it.sprite.position.set(x, y, it.z0);

      const s = 0.9 + 0.45 * rise;
      it.sprite.scale.set(BASE_WIDTH * s, BASE_HEIGHT * s, 1);

      const fadeIn = Math.min(1, t / FADE_IN);
      const fadeOut = Math.min(1, (it.life - t) / FADE_OUT);
      const twinkle = 0.85 + 0.15 * (0.5 + 0.5 * Math.sin(t * it.twinkleFreq + it.twinklePhase));
      it.sprite.material.opacity = MAX_OPACITY * Math.min(fadeIn, fadeOut) * twinkle;
    }
  }

  /** 当前在空中的天灯数量 */
  get activeCount() {
    return this.lanterns.length;
  }

  /** 清空全部天灯 */
  clear() {
    for (let i = this.lanterns.length - 1; i >= 0; i--) this._removeAt(i);
  }

  dispose() {
    if (this.disposed) return;
    this.clear();
    this.baseMaterial.dispose();
    this.texture.dispose();
    this.disposed = true;
  }

  _spawn() {
    const rand = (a, b) => a + Math.random() * (b - a);
    const material = this.baseMaterial.clone();
    material.opacity = 0;
    const sprite = new THREE.Sprite(material);
    sprite.frustumCulled = false;
    sprite.renderOrder = 2;
    // layer 1：供湖面倒影单独渲染（见 FireworksReflection）
    sprite.layers.enable(1);
    sprite.position.set(rand(-4.5, 4.5), START_Y, rand(-4, 2));
    sprite.scale.set(BASE_WIDTH * 0.9, BASE_HEIGHT * 0.9, 1);
    this.scene.add(sprite);

    return {
      sprite,
      t: 0,
      life: rand(12, 16),
      x0: sprite.position.x,
      z0: sprite.position.z,
      endY: rand(9.5, 11.5),
      swayAmp: rand(0.35, 0.8),
      swayFreq: rand(0.6, 1.1),
      phase: rand(0, TAU),
      twinkleFreq: rand(2.2, 3.6),
      twinklePhase: rand(0, TAU),
    };
  }

  _removeAt(index) {
    const item = this.lanterns[index];
    if (!item) return;
    this.lanterns.splice(index, 1);
    this.scene?.remove(item.sprite);
    item.sprite.material.dispose();
  }
}
