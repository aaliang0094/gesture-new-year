import * as THREE from 'three';
import { TAU } from '../utils/random.js';
import { pickLanternBlessing } from '../config/lanternBlessings.js';

const DEFAULT_COLOR = [2.0, 1.4, 0.6]; // 默认暖金色（HDR >1 可触发泛光）
const START_Y = 0.5;
const FADE_IN = 0.8;
const FADE_OUT = 2.5;
const MAX_OPACITY = 0.9;
const BASE_WIDTH = 0.62;
const BASE_HEIGHT = 0.93;
const BANNER_WIDTH = 0.54;
const BANNER_HEIGHT = 1.34;
const BANNER_GAP = 0.05;
const FONT_STACK = `Georgia, 'Songti SC', 'STSong', 'Noto Serif CJK SC', serif`;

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
  flame.addColorStop(1, 'rgba(255, 200, 130, 0)');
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

/** 离屏绘制挂在灯下的布幡纹理：暖色布面 + 竖排祝福文字 + 底部燕尾 */
function makeBannerTexture(text, width = 128, height = 320) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d');
  const w = width;
  const h = height;
  const half = w * 0.36;

  const traceCloth = () => {
    g.beginPath();
    g.moveTo(w / 2 - half, 10);
    g.lineTo(w / 2 + half, 10);
    g.lineTo(w * 0.9, h - 14);
    g.lineTo(w / 2, h * 0.93);
    g.lineTo(w * 0.1, h - 14);
    g.closePath();
  };

  // 布面暖色渐变
  const cloth = g.createLinearGradient(0, 0, 0, h);
  cloth.addColorStop(0, 'rgba(255, 238, 202, 0.97)');
  cloth.addColorStop(0.55, 'rgba(248, 207, 142, 0.95)');
  cloth.addColorStop(1, 'rgba(226, 166, 92, 0.93)');
  traceCloth();
  g.fillStyle = cloth;
  g.fill();

  // 细织纹
  g.save();
  traceCloth();
  g.clip();
  g.strokeStyle = 'rgba(120, 60, 20, 0.12)';
  g.lineWidth = 1;
  for (let y = 14; y < h; y += 8) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(w, y);
    g.stroke();
  }
  g.restore();

  // 描边
  traceCloth();
  g.strokeStyle = 'rgba(146, 44, 26, 0.75)';
  g.lineWidth = 3;
  g.stroke();

  // 顶部挂杆
  g.fillStyle = 'rgba(120, 52, 22, 0.9)';
  g.fillRect(w / 2 - half - 6, 2, half * 2 + 12, 7);

  // 竖排祝福文字
  const chars = [...String(text || '').trim()].filter((ch) => ch.trim());
  const n = Math.max(1, chars.length);
  const top = 34;
  const bottom = h - 36;
  const step = (bottom - top) / n;
  const size = Math.min(62, step * 0.86, w * 0.56);
  g.font = `700 ${size}px ${FONT_STACK}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#5c180f';
  for (let i = 0; i < chars.length; i++) {
    g.fillText(chars[i], w / 2, top + step * (i + 0.5));
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

const bannerVertex = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 p = position;
    float hang = 1.0 - uv.y; // 顶部挂点 0 → 底部 1
    float wave = sin(uv.y * 7.0 - uTime * 2.4 + uPhase) * 0.7
               + sin(uv.y * 13.0 + uv.x * 4.0 - uTime * 3.4 + uPhase * 1.6) * 0.3;
    p.z += wave * 0.14 * hang;
    p.x += sin(uTime * 1.5 + uPhase + uv.y * 5.0) * 0.06 * hang;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const bannerFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    vec4 tex = texture2D(uMap, vUv);
    if (tex.a < 0.02) discard;
    gl_FragColor = vec4(tex.rgb * 1.08, tex.a * uOpacity);
  }
`;

/**
 * 愿望天灯群：从湖面升起的暖金孔明灯，灯下挂着写有祝福语的飘扬布幡并缓缓飘向上空淡出；
 * 灯笼与布幡均挂 layer 1 供湖面倒影渲染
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
    this._lastBlessing = '';

    this.texture = makeLanternTexture();
    // 基础材质只用于克隆（共享纹理），每盏灯持有自己的材质以便单独淡出
    this.baseMaterial = new THREE.SpriteMaterial({
      map: this.texture,
      color: this.color.clone(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.bannerGeometry = new THREE.PlaneGeometry(BANNER_WIDTH, BANNER_HEIGHT, 10, 6);
    this.bannerTextures = new Map();
  }

  /**
   * 放出一盏天灯：不传 text 时随机取一条祝福语（尽量不与上一盏重复）
   * @param {string} [text] 布幡文字
   * @returns {string|null} 实际写在布幡上的祝福语；失败返回 null
   */
  release(text = '') {
    if (this.disposed || !this.scene) return null;
    try {
      const chosen =
        typeof text === 'string' && text.trim()
          ? text.trim().slice(0, 8)
          : pickLanternBlessing(Math.random, this._lastBlessing);
      this._lastBlessing = chosen;
      while (this.lanterns.length >= this.max) this._removeAt(0);
      const item = this._spawn(chosen);
      this.lanterns.push(item);
      return chosen;
    } catch (err) {
      console.warn('放飞天灯失败：', err);
      return null;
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

  /** 每帧更新：上升、摇摆、布幡飘动、闪烁、淡入淡出，回收过期天灯 */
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
      it.group.position.set(x, y, it.z0);
      it.group.rotation.z = Math.sin(it.tiltFreq * t + it.phase) * it.tiltAmp;

      const s = 0.9 + 0.45 * rise;
      it.group.scale.setScalar(s);

      const fadeIn = Math.min(1, t / FADE_IN);
      const fadeOut = Math.min(1, (it.life - t) / FADE_OUT);
      const fade = Math.min(fadeIn, fadeOut);
      const twinkle = 0.85 + 0.15 * (0.5 + 0.5 * Math.sin(t * it.twinkleFreq + it.twinklePhase));
      it.sprite.material.opacity = MAX_OPACITY * fade * twinkle;
      it.bannerMat.uniforms.uOpacity.value = fade;
      it.bannerMat.uniforms.uTime.value = t;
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
    this.bannerGeometry.dispose();
    for (const tex of this.bannerTextures.values()) tex.dispose();
    this.bannerTextures.clear();
    this.disposed = true;
  }

  _getBannerTexture(text) {
    let tex = this.bannerTextures.get(text);
    if (!tex) {
      tex = makeBannerTexture(text);
      this.bannerTextures.set(text, tex);
    }
    return tex;
  }

  _spawn(text) {
    const rand = (a, b) => a + Math.random() * (b - a);
    const group = new THREE.Group();

    const material = this.baseMaterial.clone();
    material.opacity = 0;
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(BASE_WIDTH, BASE_HEIGHT, 1);
    sprite.renderOrder = 2;
    group.add(sprite);

    const bannerMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: this._getBannerTexture(text) },
        uOpacity: { value: 0 },
        uTime: { value: 0 },
        uPhase: { value: rand(0, TAU) },
      },
      vertexShader: bannerVertex,
      fragmentShader: bannerFragment,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const banner = new THREE.Mesh(this.bannerGeometry, bannerMat);
    banner.position.set(0, -BASE_HEIGHT / 2 - BANNER_HEIGHT / 2 - BANNER_GAP, 0.01);
    banner.renderOrder = 2;
    banner.frustumCulled = false;
    group.add(banner);

    group.position.set(rand(-4.5, 4.5), START_Y, rand(-4, 2));
    // layer 1：灯笼与布幡都进入湖面倒影渲染（见 FireworksReflection）
    group.traverse((obj) => obj.layers.enable(1));
    this.scene.add(group);

    return {
      group,
      sprite,
      banner,
      bannerMat,
      text,
      t: 0,
      life: rand(12, 16),
      x0: group.position.x,
      z0: group.position.z,
      endY: rand(9.5, 11.5),
      swayAmp: rand(0.35, 0.8),
      swayFreq: rand(0.6, 1.1),
      phase: rand(0, TAU),
      tiltAmp: rand(0.04, 0.09),
      tiltFreq: rand(0.5, 0.9),
      twinkleFreq: rand(2.2, 3.6),
      twinklePhase: rand(0, TAU),
    };
  }

  _removeAt(index) {
    const item = this.lanterns[index];
    if (!item) return;
    this.lanterns.splice(index, 1);
    this.scene?.remove(item.group);
    item.sprite.material.dispose();
    item.bannerMat.dispose();
  }
}
