import * as THREE from 'three';
import { TAU, mulberry32 } from '../utils/random.js';
import { P_KIND, shouldSpawnEmber, splitSchedule } from './fireworksMath.js';
import { WATERFALL, waterfallEmit, waterfallParticle } from './waterfallConfig.js';

const MAX = 12000;
const FX_MAX = 12;

/** 氛围 / 点击烟花轮换的花型 */
export const STYLE_LIST = ['peony', 'ring', 'willow', 'double', 'crackle', 'strobe', 'crossette', 'palm'];
const AMBIENT_STYLES = ['peony', 'peony', 'ring', 'willow', 'double', 'crackle', 'strobe', 'crossette', 'palm'];

/** HSL → RGB（h 0..1），盲盒七彩款逐粒子上色用 */
function hslToRgb(h, s, l) {
  const k = (n) => (n + h * 12) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
}

const vertexShader = /* glsl */ `
  uniform float uPixelRatio;
  uniform float uSize;
  uniform float uTrailTime;
  uniform float uMaxTrail;
  uniform vec2 uResolution;

  attribute vec3 iPos;
  attribute vec3 iVel;
  attribute vec3 iColor;
  attribute vec4 iData;   // size, alpha, ratio(剩余寿命比), seed
  attribute vec3 iExtra;  // kind, trailScale, fadePow

  varying vec2 vLocal;
  varying float vSegLen;
  varying float vHalfW;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vRatio;
  varying float vSeed;
  varying float vKind;
  varying float vFadePow;

  void main() {
    float kind = iExtra.x;
    float trailScale = iExtra.y;
    float size = iData.x;
    float alpha = iData.y;
    float ratio = iData.z;
    float seed = iData.w;

    if (alpha <= 0.001 || size <= 0.001) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    vec4 mvH = viewMatrix * vec4(iPos, 1.0);
    vec4 clipH = projectionMatrix * mvH;
    float depth = max(0.1, -mvH.z);

    // 世界单位 → 像素
    float pxPerWorldY = projectionMatrix[1][1] * uResolution.y * 0.5 / depth;

    float speed = length(iVel);
    float segWorld = 0.0;
    if (kind < 0.5 || abs(kind - 2.0) < 0.5) {
      segWorld = min(speed * uTrailTime * trailScale, uMaxTrail);
    } else if (kind > 0.5 && kind < 1.5) {
      // 余烬：短拖尾
      segWorld = min(speed * uTrailTime * trailScale * 0.55, uMaxTrail * 0.45);
    }
    float segPx = segWorld * pxPerWorldY;

    float halfW = max(0.8, 0.5 * uSize * size * uPixelRatio / depth);

    // 速度方向投影到屏幕像素
    vec3 dir3 = speed > 1e-4 ? iVel / speed : vec3(0.0);
    vec4 clipT = projectionMatrix * (viewMatrix * vec4(iPos - dir3 * segWorld, 1.0));
    vec2 ndcH = clipH.xy / max(0.0001, clipH.w);
    vec2 ndcT = clipT.xy / max(0.0001, clipT.w);
    vec2 dirPx = (ndcH - ndcT) * uResolution * 0.5;
    float pxLen = length(dirPx);
    if (pxLen > 260.0) pxLen = 260.0;
    vec2 dirN = pxLen > 1e-3 ? dirPx / max(length(dirPx), 1e-6) : vec2(1.0, 0.0);
    vec2 perp = vec2(-dirN.y, dirN.x);

    float totalLen = pxLen + 2.0 * halfW;
    float lx = position.y * totalLen;
    float ly = position.x * halfW;

    // 相对头中心：尾部端帽 → 尾中心 → 头中心 → 头部端帽
    vec2 offsetPx = dirN * (lx - halfW - pxLen) + perp * ly;
    vec2 ndc = ndcH + offsetPx * (2.0 / uResolution);

    gl_Position = vec4(ndc * clipH.w, clipH.z, clipH.w);

    vLocal = vec2(lx, ly);
    vSegLen = pxLen;
    vHalfW = halfW;
    vColor = iColor;
    vAlpha = alpha;
    vRatio = ratio;
    vSeed = seed;
    vKind = kind;
    vFadePow = iExtra.z;
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uHotBoost;

  varying vec2 vLocal;
  varying float vSegLen;
  varying float vHalfW;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vRatio;
  varying float vSeed;
  varying float vKind;
  varying float vFadePow;

  void main() {
    float halfW = max(vHalfW, 0.5);
    float cx = clamp(vLocal.x, halfW, halfW + vSegLen);
    float d = length(vec2(vLocal.x - cx, vLocal.y)) / halfW;
    if (d > 1.0) discard;
    float shape = pow(1.0 - smoothstep(0.0, 1.0, d), 2.0);

    // 造型文字 / 定格焰火：柔和圆点 + 呼吸闪烁
    if (vKind > 2.5) {
      float twinkle = 0.86 + 0.14 * sin(uTime * 8.0 + vSeed * 40.0);
      float g = shape * twinkle * vAlpha;
      gl_FragColor = vec4(vColor * g, g);
      return;
    }

    float along = vSegLen > 0.5 ? clamp((vLocal.x - halfW) / vSegLen, 0.0, 1.0) : 1.0;
    float age = 1.0 - vRatio;
    float hot = exp(-age * 9.0);
    float ember = smoothstep(0.58, 1.0, age);
    float fade = pow(clamp(vRatio, 0.0, 1.0), vFadePow);
    float tail = mix(0.07, 1.0, pow(along, 1.4));

    // 高频闪烁：余烬 / 频闪
    float fl = 0.5 + 0.5 * sin(uTime * 43.0 + vSeed * 91.7) * sin(uTime * 17.0 + vSeed * 37.3);
    float flicker;
    if (vKind > 1.5) {
      flicker = 0.15 + 0.85 * smoothstep(0.25, 0.8, fl);
    } else if (vKind > 0.5) {
      flicker = 0.3 + 0.7 * smoothstep(0.12, 0.72, fl);
    } else {
      flicker = mix(1.0, 0.52 + 0.48 * fl, ember * 0.78);
    }

    // 由亮到灭：白热 → 本色 → 暗红余烬
    float lum = max(vColor.r, max(vColor.g, vColor.b));
    vec3 emberCol = vec3(1.0, 0.3, 0.07) * (0.65 + 0.5 * lum);
    vec3 col = mix(vColor, emberCol, ember * 0.82);
    vec3 hotCol = mix(col, vec3(1.0, 0.95, 0.86) * max(lum, 1.0) * 0.85 + col * 0.35, 0.45);
    col = mix(col, hotCol, hot);

    float intensity = shape * tail * fade * flicker * vAlpha * (1.0 + hot * 2.3 * uHotBoost);
    // 头部亮核
    float core = smoothstep(0.5, 1.0, along) * pow(max(0.0, 1.0 - d), 3.0);
    intensity += core * fade * flicker * vAlpha * (0.85 + hot * 2.6 * uHotBoost);

    gl_FragColor = vec4(col * intensity, 1.0);
  }
`;

const fxVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fxFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uAlpha;
  uniform float uMode; // 0 闪光，1 冲击环
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float d = length(p);
    if (d > 1.0) discard;
    float a;
    if (uMode < 0.5) {
      a = pow(max(0.0, 1.0 - d), 2.6);
    } else {
      float ring = smoothstep(0.16, 0.0, abs(d - 0.84));
      float inner = smoothstep(0.72, 0.0, abs(d - 0.84)) * 0.22;
      a = (ring + inner) * smoothstep(1.0, 0.93, d);
    }
    gl_FragColor = vec4(uColor * a * uAlpha, a * uAlpha);
  }
`;

/**
 * 烟花粒子系统：
 * 火箭升空（轻微摆动 + 火星拖尾）→ 空中爆开 → 光丝拖尾残影、白热 → 本色 → 暗红余烬闪烁、余烬飘落。
 * 渲染用 InstancedBufferGeometry：每颗粒子是一条沿速度拉伸的屏幕空间光带。
 */
export class Fireworks {
  constructor(scene, { pixelRatio = 1, onLaunch, onExplode, onWaterfall, smoke = null } = {}) {
    this.onLaunch = onLaunch || null;
    this.onExplode = onExplode || null;
    this.onWaterfall = onWaterfall || null;
    this.smoke = smoke;
    this.camera = null;
    this.rand = mulberry32(8181);
    this.time = 0;
    this.rockets = [];
    this.fountains = [];
    this.waterfalls = [];
    this.palette = [
      [1.6, 1.2, 0.5],
      [0.8, 0.3, 0.2],
      [1.2, 1.0, 0.6],
      [1.8, 0.9, 0.5],
      [2.2, 1.9, 1.1],
    ];
    this.star = [2.6, 2.1, 1.1];
    // 单发烟花规模倍率（蓄力发射 / 稀有款），爆炸时生效
    this.burstScale = 1;

    // 粒子池数组
    this.positions = new Float32Array(MAX * 3);
    this.vel = new Float32Array(MAX * 3);
    this.colors = new Float32Array(MAX * 3);
    this.sizes = new Float32Array(MAX);
    this.alphas = new Float32Array(MAX);
    this.ratios = new Float32Array(MAX);
    this.seeds = new Float32Array(MAX);
    this.kinds = new Float32Array(MAX);
    this.trailScales = new Float32Array(MAX);
    this.fadePows = new Float32Array(MAX);
    this.emberChances = new Float32Array(MAX);
    this.life = new Float32Array(MAX);
    this.maxLife = new Float32Array(MAX);
    this.baseSize = new Float32Array(MAX);
    this.drag = new Float32Array(MAX);
    this.gravity = new Float32Array(MAX);
    this.hold = new Float32Array(MAX);
    this.outVel = new Float32Array(MAX * 3);
    this.follow = new Uint8Array(MAX);
    this.localX = new Float32Array(MAX);
    this.localY = new Float32Array(MAX);
    this.splitInArr = new Float32Array(MAX);
    this.splitNumArr = new Uint8Array(MAX);
    this.splitColors = new Float32Array(MAX * 3);
    this.emberDone = new Uint8Array(MAX);
    this.cursor = 0;

    // 实例属性
    this.data = new Float32Array(MAX * 4);
    this.extra = new Float32Array(MAX * 3);

    const corners = new Float32Array([-1, 0, 1, 0, 1, 1, -1, 0, 1, 1, -1, 1]);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(corners, 2));
    this.posAttr = new THREE.InstancedBufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage);
    this.velAttr = new THREE.InstancedBufferAttribute(this.vel, 3).setUsage(THREE.DynamicDrawUsage);
    this.colorAttr = new THREE.InstancedBufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage);
    this.dataAttr = new THREE.InstancedBufferAttribute(this.data, 4).setUsage(THREE.DynamicDrawUsage);
    this.extraAttr = new THREE.InstancedBufferAttribute(this.extra, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iPos', this.posAttr);
    geo.setAttribute('iVel', this.velAttr);
    geo.setAttribute('iColor', this.colorAttr);
    geo.setAttribute('iData', this.dataAttr);
    geo.setAttribute('iExtra', this.extraAttr);
    geo.instanceCount = MAX;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 8, 0), 90);

    this.uniforms = {
      uPixelRatio: { value: pixelRatio },
      uSize: { value: 62 },
      uTrailTime: { value: 0.085 },
      uMaxTrail: { value: 2.4 },
      uResolution: { value: new THREE.Vector2(1280, 720) },
      uTime: { value: 0 },
      uHotBoost: { value: 0.3 },
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    // layer 1：供湖面倒影单独渲染（见 FireworksReflection）
    this.mesh.layers.enable(1);
    this.geometry = geo;
    scene.add(this.mesh);

    // 爆心闪光 + 冲击环小池
    this.fx = [];
    this.fxGeo = new THREE.PlaneGeometry(1, 1);
    for (let k = 0; k < FX_MAX; k++) {
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Vector3(1, 1, 1) },
          uAlpha: { value: 0 },
          uMode: { value: 0 },
        },
        vertexShader: fxVertex,
        fragmentShader: fxFragment,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.fxGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 4;
      mesh.layers.enable(1);
      scene.add(mesh);
      this.fx.push({ mesh, mat, active: false, age: 0, life: 1, mode: 0, size: 1, alpha: 1 });
    }
    this.colorDirty = false;
    this.extraDirty = false;
  }

  setPalette(palette, star) {
    this.palette = palette;
    if (star) this.star = star;
  }

  setPixelRatio(pr) {
    this.uniforms.uPixelRatio.value = pr;
  }

  /** 画布绘制缓冲尺寸（CSS 尺寸 × 像素比），用于光带像素换算 */
  setViewport(width, height, pixelRatio = this.uniforms.uPixelRatio.value) {
    this.uniforms.uResolution.value.set(Math.max(1, width * pixelRatio), Math.max(1, height * pixelRatio));
  }

  _alloc() {
    for (let k = 0; k < MAX; k++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % MAX;
      if (this.life[i] <= 0) return i;
    }
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % MAX;
    return i;
  }

  _spawn({
    x = 0,
    y = 0,
    z = 0,
    vx = 0,
    vy = 0,
    vz = 0,
    color = [1, 1, 1],
    life = 1,
    size = 2,
    drag = 1.6,
    gravity = -3.2,
    fadePow = 1.35,
    hold = 0,
    outVel = null,
    kind = P_KIND.normal,
    trailScale = 1,
    emberChance = null,
    splitIn = 0,
    splitNum = 0,
    splitColor = null,
  } = {}) {
    const i = this._alloc();
    const i3 = i * 3;
    this.positions[i3] = x;
    this.positions[i3 + 1] = y;
    this.positions[i3 + 2] = z;
    this.vel[i3] = vx;
    this.vel[i3 + 1] = vy;
    this.vel[i3 + 2] = vz;
    this.colors[i3] = color[0];
    this.colors[i3 + 1] = color[1];
    this.colors[i3 + 2] = color[2];
    this.life[i] = life;
    this.maxLife[i] = life;
    this.baseSize[i] = size;
    this.sizes[i] = size;
    this.alphas[i] = 1;
    this.ratios[i] = 1;
    this.seeds[i] = this.rand();
    this.kinds[i] = kind;
    this.trailScales[i] = trailScale;
    this.fadePows[i] = fadePow;
    this.emberChances[i] =
      emberChance ?? (kind === P_KIND.ember ? 0 : kind === P_KIND.strobe ? 0.45 : 0.18);
    this.emberDone[i] = kind === P_KIND.ember || kind === P_KIND.formation ? 1 : 0;
    this.drag[i] = drag;
    this.gravity[i] = gravity;
    this.hold[i] = hold;
    this.follow[i] = 0;
    this.splitInArr[i] = splitIn;
    this.splitNumArr[i] = splitNum;
    if (splitColor) {
      this.splitColors[i3] = splitColor[0];
      this.splitColors[i3 + 1] = splitColor[1];
      this.splitColors[i3 + 2] = splitColor[2];
    }
    if (outVel) {
      this.outVel[i3] = outVel[0];
      this.outVel[i3 + 1] = outVel[1];
      this.outVel[i3 + 2] = outVel[2];
    } else {
      this.outVel[i3] = 0;
      this.outVel[i3 + 1] = 0;
      this.outVel[i3 + 2] = 0;
    }
    // 立即写入实例数据，避免新粒子在本帧内显示旧值
    const d4 = i * 4;
    this.data[d4] = size;
    this.data[d4 + 1] = 1;
    this.data[d4 + 2] = 1;
    this.data[d4 + 3] = this.seeds[i];
    const e3 = i * 3;
    this.extra[e3] = kind;
    this.extra[e3 + 1] = trailScale;
    this.extra[e3 + 2] = fadePow;
    this.colorDirty = true;
    this.extraDirty = true;
    return i;
  }

  _pickColor() {
    const r = this.rand();
    const p = this.palette;
    if (r < 0.34) return p[2];
    if (r < 0.58) return p[3];
    if (r < 0.8) return p[0];
    if (r < 0.93) return p[4];
    return this.star;
  }

  // ---------- 发射接口 ----------

  /** 单独发射一发普通烟花；style 指定花型，side 为 -1 左 / 0 随机 / 1 右 */
  launch(style = null, side = 0) {
    this._launchRocket({ style, side });
  }

  /** 在指定坐标爆炸（点击天空 / 压轴 / 流星许愿 / 蓄力发射）；scale 为规模倍率 */
  launchAt(target, style = null, { scale = 1 } = {}) {
    if (!target) return;
    const safeScale = Number.isFinite(scale) ? Math.min(2.4, Math.max(0.5, scale)) : 1;
    this._launchRocket({ style, side: 0, target: { x: target.x, y: target.y, z: target.z ?? 0 }, scale: safeScale });
  }

  /** 发射一发「照片烟花」（保留接口，本项目未用） */
  launchPhoto(sample) {
    if (!sample || sample.count < 1) {
      this._launchRocket();
      return;
    }
    this._launchRocket({ type: 'photo', sample });
  }

  /** 发射一发「文字烟花」：升空后聚成文字图案，停留片刻再散开 */
  launchText(sample) {
    if (!sample || sample.count < 1) {
      this._launchRocket();
      return;
    }
    this._launchRocket({ type: 'text', sample });
  }

  /** 湖面烟花喷泉：从水面持续向上喷出金色光丝，最多同时 4 处（超出移除最旧） */
  launchFountain(target, { duration = 1.9, rate = 90 } = {}) {
    if (!target) return false;
    const x = Number.isFinite(target.x) ? target.x : 0;
    const z = Number.isFinite(target.z) ? target.z : 0;
    const y = Number.isFinite(target.y) ? Math.max(0, target.y) : 0.08;
    while (this.fountains.length >= 4) this.fountains.shift();
    this.fountains.push({
      x,
      y,
      z,
      t: 0,
      dur: Number.isFinite(duration) ? Math.max(0.3, duration) : 1.9,
      acc: 0,
      rate: Number.isFinite(rate) ? Math.max(10, rate) : 90,
    });
    this._spawnFx(0, x, y + 0.12, z, this.palette[2], 1.8, 0.24, 0.5);
    return true;
  }

  /** 压轴金色烟花瀑布：从高空横向铺开向下倾泻的粒子幕（同时只存在一道） */
  launchWaterfall(overrides = {}) {
    if (this.waterfalls.length > 0) return false;
    const cfg = { ...WATERFALL };
    if (overrides && typeof overrides === 'object') {
      for (const key of Object.keys(WATERFALL)) {
        const v = overrides[key];
        if (typeof v === 'number' && Number.isFinite(v)) cfg[key] = v;
      }
    }
    cfg.duration = Math.max(0.1, cfg.duration);
    cfg.rate = Math.max(0, cfg.rate);
    cfg.t = 0;
    cfg.acc = 0;
    cfg.fxAcc = 0;
    this.waterfalls.push(cfg);
    this.onWaterfall?.();
    return true;
  }

  /** 文字造型的爆点：沿相机视线方向、画面正中 */
  _centeredFormationPoint() {
    const cam = this.camera;
    if (!cam) return null;
    cam.updateMatrixWorld();
    const e = cam.matrixWorld.elements;
    const p = cam.position;
    const distToCenter = Math.hypot(p.x, p.y - 5.6, p.z);
    const d = Math.max(6, distToCenter * 0.62);
    return { x: p.x - e[8] * d, y: p.y - e[9] * d, z: p.z - e[10] * d };
  }

  _launchRocket(payload = null) {
    const r = this.rand;
    const isFormation = Boolean(payload && payload.sample && payload.sample.count > 0);
    const aspect = this.camera?.aspect || 1.6;
    let tx;
    let ty;
    let tz;
    let dur;
    if (isFormation) {
      if (payload.type === 'text') {
        const c = this._centeredFormationPoint();
        if (c) {
          tx = c.x;
          ty = c.y;
          tz = c.z;
        } else {
          tx = 0;
          ty = 10.5;
          tz = 0;
        }
      } else {
        const spread = Math.min(2.75, 1.8 * aspect);
        tx = (r() - 0.5) * 2 * spread;
        tz = -1.0 + r() * 2.5;
        ty = 9.5 + r() * 0.4;
      }
      dur = 0.85 + r() * 0.15;
    } else if (payload?.target) {
      // 点击 / 指定位置：火箭从湖面升到目标点正下方
      tx = payload.target.x;
      ty = payload.target.y;
      tz = payload.target.z;
      const h = Math.hypot(tx, ty - 0.6, tz);
      dur = Math.min(1.05, Math.max(0.5, 0.42 + h * 0.032));
    } else {
      // 爆炸高度控制在画面可见天空范围内
      const halfW = Math.min(11.5, Math.max(2.6, 7.2 * aspect));
      const side = payload?.side || 0;
      tx = side ? side * halfW * (0.62 + r() * 0.26) : (r() - 0.5) * 2 * halfW * 0.92;
      tz = -5 + r() * 8;
      ty = 7.6 + r() * 3.6;
      dur = 0.7 + r() * 0.25;
    }
    const style = payload?.style || AMBIENT_STYLES[Math.floor(r() * AMBIENT_STYLES.length)];
    this.onLaunch?.();
    this.rockets.push({
      x: tx * 0.3,
      y: 0.6,
      z: tz * 0.35 + 2,
      tx,
      ty,
      tz,
      t: 0,
      dur,
      trailColor: this.palette[2],
      phase: r() * TAU,
      trailAcc: 0,
      type: isFormation ? payload.type : 'ambient',
      style,
      sample: isFormation ? payload.sample : null,
      scale: payload?.scale ?? 1,
    });
  }

  // ---------- 爆心特效：白热闪光 + 冲击环 + 轻烟 ----------

  _spawnFx(mode, x, y, z, color, size, life, intensity = 1) {
    const item = this.fx.find((f) => !f.active) || this.fx[0];
    item.active = true;
    item.mode = mode;
    item.age = 0;
    item.life = life;
    item.size = size;
    item.alpha = intensity;
    item.x = x;
    item.y = y;
    item.z = z;
    item.mat.uniforms.uMode.value = mode;
    item.mat.uniforms.uColor.value.set(color[0], color[1], color[2]);
    item.mesh.position.set(x, y, z);
    item.mesh.visible = true;
  }

  _emitBurstFx(x, y, z, color, scale = 1) {
    const s = scale * this.burstScale;
    const flashColor = [1.7 + color[0] * 0.3, 1.6 + color[1] * 0.3, 1.45 + color[2] * 0.3];
    this._spawnFx(0, x, y, z, flashColor, 2.0 * s, 0.16, 0.55);
    this._spawnFx(1, x, y, z, [color[0], color[1], color[2]], 6.4 * s, 0.44, 0.45);
    this.smoke?.puff(x, y, z, color, Math.round(10 * s));
  }

  _updateFx(dt) {
    const cam = this.camera;
    for (const f of this.fx) {
      if (!f.active) continue;
      f.age += dt;
      const t = f.age / f.life;
      if (t >= 1) {
        f.active = false;
        f.mesh.visible = false;
        continue;
      }
      if (cam) f.mesh.quaternion.copy(cam.quaternion);
      const u = f.mat.uniforms;
      if (f.mode === 0) {
        const s = f.size * (0.35 + 0.85 * Math.sqrt(t));
        f.mesh.scale.set(s, s, 1);
        u.uAlpha.value = f.alpha * Math.pow(1 - t, 2.2);
      } else {
        const ease = 1 - Math.pow(1 - t, 3);
        const s = f.size * (0.12 + 0.88 * ease);
        f.mesh.scale.set(s, s, 1);
        u.uAlpha.value = f.alpha * Math.pow(1 - t, 1.7);
      }
    }
  }

  // ---------- 花型 ----------

  _sphereBurst(x, y, z, { count, speed, colors, sizeMin, sizeMax, lifeMin, lifeMax, drag = 1.55, gravity = -3.2, fadePow = 1.35, biasUp = 0, kind = P_KIND.normal, trailScale = 1, emberChance = null, shell = 0.22 }) {
    const r = this.rand;
    const bs = Math.max(0.5, Math.min(2.4, this.burstScale));
    const n = Math.min(760, Math.round(count * (0.62 + 0.38 * bs)));
    const speedMul = 0.78 + 0.22 * bs;
    const sizeMul = 0.8 + 0.2 * bs;
    const lifeMul = 0.85 + 0.15 * bs;
    for (let i = 0; i < n; i++) {
      const u = r() * 2 - 1;
      const phi = r() * TAU;
      const s = Math.sqrt(1 - u * u);
      // 球壳厚薄抖动：大部分接近同一壳速，少数偏离
      const shellR = r() < 0.72 ? 1 - shell * 0.45 * r() : 1 - shell * (0.4 + 0.6 * r());
      const sp = speed * speedMul * shellR;
      const base = colors[Math.floor(r() * colors.length)];
      const k = 1.08 + r() * 0.16;
      const color = [base[0] * k, base[1] * k, base[2] * k];
      const life = (lifeMin + r() * (lifeMax - lifeMin)) * lifeMul;
      this._spawn({
        x,
        y,
        z,
        vx: Math.cos(phi) * s * sp,
        vy: u * sp + biasUp,
        vz: Math.sin(phi) * s * sp,
        color,
        life,
        size: (sizeMin + r() * (sizeMax - sizeMin)) * sizeMul,
        drag,
        gravity,
        fadePow,
        kind,
        trailScale,
        emberChance,
      });
    }
  }

  _burstPeony(x, y, z) {
    const r = this.rand;
    const cA = this._pickColor();
    const cB = this._pickColor();
    this._sphereBurst(x, y, z, {
      count: 380 + Math.floor(r() * 120),
      speed: 6.2 + r() * 2.8,
      colors: [cA, cA, cA, cA, cB, cB, this.star],
      sizeMin: 2.2,
      sizeMax: 4.0,
      lifeMin: 1.35,
      lifeMax: 2.3,
      trailScale: 1.0,
    });
    // 少量长寿命流光
    this._sphereBurst(x, y, z, {
      count: 26,
      speed: 5.2 + r() * 1.6,
      colors: [this.star, cB],
      sizeMin: 1.8,
      sizeMax: 2.8,
      lifeMin: 2.3,
      lifeMax: 3.1,
      drag: 1.3,
      gravity: -3.0,
      trailScale: 1.45,
      fadePow: 1.05,
    });
    this._emitBurstFx(x, y, z, cA, 1);
    return cA;
  }

  _burstDouble(x, y, z) {
    const r = this.rand;
    const cA = this._pickColor();
    const cB = this._pickColor();
    this._sphereBurst(x, y, z, {
      count: 270 + Math.floor(r() * 70),
      speed: 7.0 + r() * 2.0,
      colors: [cA, cA, cA, this.star],
      sizeMin: 2.3,
      sizeMax: 3.9,
      lifeMin: 1.5,
      lifeMax: 2.2,
      trailScale: 1.05,
    });
    this._sphereBurst(x, y, z, {
      count: 180 + Math.floor(r() * 50),
      speed: 3.0 + r() * 1.2,
      colors: [cB, cB, this.star],
      sizeMin: 2.3,
      sizeMax: 3.7,
      lifeMin: 1.2,
      lifeMax: 1.8,
      gravity: -2.4,
      trailScale: 0.95,
    });
    this._emitBurstFx(x, y, z, cA, 1);
    return cA;
  }

  _burstWillow(x, y, z) {
    const r = this.rand;
    const gold = this.palette[2];
    this._sphereBurst(x, y, z, {
      count: 360 + Math.floor(r() * 70),
      speed: 5.0 + r() * 1.8,
      colors: [gold, gold, gold, this.star],
      sizeMin: 2.0,
      sizeMax: 3.4,
      lifeMin: 2.4,
      lifeMax: 3.3,
      drag: 0.85,
      gravity: -4.6,
      fadePow: 0.95,
      biasUp: 0.7,
      trailScale: 1.7,
      emberChance: 0.55,
    });
    this._emitBurstFx(x, y, z, gold, 1.05);
    return gold;
  }

  _burstCrackle(x, y, z) {
    const r = this.rand;
    const cA = this._pickColor();
    this._sphereBurst(x, y, z, {
      count: 230 + Math.floor(r() * 60),
      speed: 5.4 + r() * 2.4,
      colors: [cA, cA, this.star],
      sizeMin: 2.2,
      sizeMax: 3.6,
      lifeMin: 1.3,
      lifeMax: 2.0,
      trailScale: 1.0,
    });
    // 细碎闪烁的星屑
    this._sphereBurst(x, y, z, {
      count: 260 + Math.floor(r() * 60),
      speed: 2.2 + r() * 3.2,
      colors: [this.star, this.star, this.palette[2]],
      sizeMin: 1.3,
      sizeMax: 2.4,
      lifeMin: 1.8,
      lifeMax: 2.8,
      drag: 2.2,
      gravity: -1.8,
      fadePow: 0.85,
      kind: P_KIND.strobe,
      trailScale: 0.5,
      emberChance: 0.4,
    });
    this._emitBurstFx(x, y, z, cA, 0.95);
    return cA;
  }

  _burstStrobe(x, y, z) {
    const r = this.rand;
    const silver = [1.85, 1.9, 2.1];
    this._sphereBurst(x, y, z, {
      count: 420 + Math.floor(r() * 90),
      speed: 4.4 + r() * 3.0,
      colors: [silver, silver, this.star],
      sizeMin: 1.5,
      sizeMax: 2.6,
      lifeMin: 1.9,
      lifeMax: 2.9,
      drag: 1.5,
      gravity: -2.0,
      fadePow: 0.85,
      kind: P_KIND.strobe,
      trailScale: 0.55,
      emberChance: 0.4,
    });
    this._sphereBurst(x, y, z, {
      count: 70,
      speed: 1.8 + r() * 1.2,
      colors: [silver],
      sizeMin: 1.4,
      sizeMax: 2.2,
      lifeMin: 1.6,
      lifeMax: 2.4,
      kind: P_KIND.strobe,
      trailScale: 0.4,
    });
    this._emitBurstFx(x, y, z, silver, 0.85);
    return silver;
  }

  _ringBurst(x, y, z, count, speed, cA, cB) {
    const r = this.rand;
    let fx = 0;
    let fy = 0;
    let fz = -1;
    let rx = 1;
    let ry = 0;
    let rz = 0;
    let ux = 0;
    let uy = 1;
    let uz = 0;
    if (this.camera) {
      this.camera.updateMatrixWorld();
      const e = this.camera.matrixWorld.elements;
      rx = e[0];
      ry = e[1];
      rz = e[2];
      ux = e[4];
      uy = e[5];
      uz = e[6];
      fx = -e[8];
      fy = -e[9];
      fz = -e[10];
    }
    let nx = fx + rx * (r() - 0.5) * 1.4 + ux * (r() - 0.5) * 1.4;
    let ny = fy + ry * (r() - 0.5) * 1.4 + uy * (r() - 0.5) * 1.4;
    let nz = fz + rz * (r() - 0.5) * 1.4 + uz * (r() - 0.5) * 1.4;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    let e1x = -nz;
    let e1y = 0;
    let e1z = nx;
    let l1 = Math.hypot(e1x, e1y, e1z);
    if (l1 < 0.15) {
      e1x = 0;
      e1y = nz;
      e1z = -ny;
      l1 = Math.hypot(e1x, e1y, e1z) || 1;
    }
    e1x /= l1;
    e1y /= l1;
    e1z /= l1;
    const e2x = ny * e1z - nz * e1y;
    const e2y = nz * e1x - nx * e1z;
    const e2z = nx * e1y - ny * e1x;

    const rot = r() * TAU;
    const bs = Math.max(0.5, Math.min(2.4, this.burstScale));
    const n = Math.min(600, Math.round(count * (0.62 + 0.38 * bs)));
    const speedMul = 0.78 + 0.22 * bs;
    const sizeMul = 0.8 + 0.2 * bs;
    const lifeMul = 0.85 + 0.15 * bs;
    for (let i = 0; i < n; i++) {
      const a = rot + (i / n) * TAU;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const dx = e1x * ca + e2x * sa;
      const dy = e1y * ca + e2y * sa;
      const dz = e1z * ca + e2z * sa;
      const sp = speed * speedMul * (0.93 + r() * 0.14);
      const base = i % 4 === 0 ? cB : cA;
      const color = [base[0] * 1.15, base[1] * 1.15, base[2] * 1.15];
      this._spawn({
        x,
        y,
        z,
        vx: dx * sp,
        vy: dy * sp,
        vz: dz * sp,
        color,
        life: (1.5 + r() * 0.6) * lifeMul,
        size: (2.3 + r() * 1.3) * sizeMul,
        drag: 1.6,
        gravity: -2.0,
        fadePow: 1.25,
        trailScale: 1.1,
      });
    }
  }

  _burstRing(x, y, z) {
    const r = this.rand;
    const cA = this._pickColor();
    const cB = this._pickColor();
    this._ringBurst(x, y, z, 300 + Math.floor(r() * 60), 6.2 + r() * 1.4, cA, cB);
    this._sphereBurst(x, y, z, {
      count: 70,
      speed: 2.2,
      colors: [this.star, this.star, cB],
      sizeMin: 2.0,
      sizeMax: 3.2,
      lifeMin: 1.0,
      lifeMax: 1.5,
      drag: 2.0,
      gravity: -2.2,
    });
    this._emitBurstFx(x, y, z, cA, 1);
    return cA;
  }

  _crossetteLayer(x, y, z, count, speed, cA, cB) {
    const r = this.rand;
    const bs = Math.max(0.5, Math.min(2.4, this.burstScale));
    const n = Math.min(60, Math.round(count * (0.62 + 0.38 * bs)));
    const speedMul = 0.78 + 0.22 * bs;
    const sizeMul = 0.8 + 0.2 * bs;
    const lifeMul = 0.85 + 0.15 * bs;
    for (let i = 0; i < n; i++) {
      const u = r() * 2 - 1;
      const phi = r() * TAU;
      const s = Math.sqrt(1 - u * u);
      const sp = speed * speedMul * (0.92 + r() * 0.16);
      const color = i % 3 === 0 ? this.star : cA;
      this._spawn({
        x,
        y,
        z,
        vx: Math.cos(phi) * s * sp,
        vy: u * sp + 0.4,
        vz: Math.sin(phi) * s * sp,
        color: [color[0] * 1.1, color[1] * 1.1, color[2] * 1.1],
        life: 2.4 * lifeMul,
        size: (2.6 + r() * 0.7) * sizeMul,
        drag: 2.0,
        gravity: -2.0,
        fadePow: 1.2,
        trailScale: 1.35,
        splitIn: splitSchedule(r()),
        splitNum: 4,
        splitColor: cB,
      });
    }
  }

  _burstCrossette(x, y, z) {
    const r = this.rand;
    const cA = this._pickColor();
    const cB = this._pickColor();
    this._crossetteLayer(x, y, z, 26 + Math.floor(r() * 10), 3.9 + r() * 0.9, cA, cB);
    this._sphereBurst(x, y, z, {
      count: 60,
      speed: 1.8 + r() * 1.0,
      colors: [this.star, cB],
      sizeMin: 1.4,
      sizeMax: 2.2,
      lifeMin: 1.2,
      lifeMax: 1.8,
      kind: P_KIND.strobe,
      trailScale: 0.5,
    });
    this._emitBurstFx(x, y, z, cA, 0.9);
    return cA;
  }

  _burstPalm(x, y, z) {
    const r = this.rand;
    const cA = this._pickColor();
    const gold = this.palette[2];
    const bs = Math.max(0.5, Math.min(2.4, this.burstScale));
    const sizeMul = 0.8 + 0.2 * bs;
    const lifeMul = 0.85 + 0.15 * bs;
    const branches = 7 + Math.floor(r() * 2);
    const baseAz = r() * TAU;
    for (let b = 0; b < branches; b++) {
      const az = baseAz + (b / branches) * TAU + (r() - 0.5) * 0.35;
      const el = 0.75 + r() * 0.5;
      const dx = Math.cos(az) * Math.cos(el);
      const dy = Math.sin(el);
      const dz = Math.sin(az) * Math.cos(el);
      const speed = (6.2 + r() * 1.0) * (0.78 + 0.22 * bs);
      const base = b % 2 ? gold : cA;
      const color = [base[0] * 1.12, base[1] * 1.12, base[2] * 1.12];
      const n = Math.round((12 + Math.floor(r() * 5)) * (0.62 + 0.38 * bs));
      for (let k = 0; k < n; k++) {
        const j = 0.07;
        const sp = speed * (0.94 + r() * 0.12);
        this._spawn({
          x,
          y,
          z,
          vx: (dx + (r() - 0.5) * j) * sp,
          vy: (dy + (r() - 0.5) * j) * sp,
          vz: (dz + (r() - 0.5) * j) * sp,
          color,
          life: (1.7 + r() * 0.8) * lifeMul,
          size: (2.5 + r() * 1.1) * sizeMul,
          drag: 1.05,
          gravity: -3.9,
          fadePow: 1.15,
          trailScale: 1.6,
          emberChance: 0.3,
        });
      }
    }
    this._sphereBurst(x, y, z, {
      count: 40,
      speed: 2.4 + r() * 2.2,
      colors: [this.star, gold],
      sizeMin: 1.3,
      sizeMax: 2.2,
      lifeMin: 1.6,
      lifeMax: 2.4,
      drag: 1.9,
      gravity: -2.2,
      kind: P_KIND.strobe,
      trailScale: 0.5,
    });
    this._emitBurstFx(x, y, z, cA, 1);
    return cA;
  }

  _burstGrand(x, y, z) {
    const r = this.rand;
    const cA = this._pickColor();
    const cB = this._pickColor();
    const cC = this._pickColor();
    this._sphereBurst(x, y, z, {
      count: 520 + Math.floor(r() * 90),
      speed: 8.0 + r() * 2.2,
      colors: [cA, cA, cA, cB, this.star],
      sizeMin: 2.4,
      sizeMax: 4.4,
      lifeMin: 1.7,
      lifeMax: 2.7,
      trailScale: 1.1,
    });
    this._sphereBurst(x, y, z, {
      count: 260,
      speed: 3.8 + r() * 1.0,
      colors: [cB, cB, cC, this.star],
      sizeMin: 2.3,
      sizeMax: 3.8,
      lifeMin: 1.4,
      lifeMax: 2.1,
      gravity: -2.6,
      trailScale: 1.0,
    });
    this._ringBurst(x, y, z, 210, 6.0 + r() * 1.0, cC, this.star);
    this._sphereBurst(x, y, z, {
      count: 240,
      speed: 4.5 + r() * 3.2,
      colors: [[1.9, 1.9, 2.1], this.star, cB],
      sizeMin: 1.4,
      sizeMax: 2.4,
      lifeMin: 2.0,
      lifeMax: 3.0,
      drag: 1.5,
      gravity: -2.0,
      fadePow: 0.9,
      kind: P_KIND.strobe,
      trailScale: 0.55,
      emberChance: 0.35,
    });
    this._crossetteLayer(x, y, z, 14, 3.4 + r() * 0.6, cB, cA);
    this._emitBurstFx(x, y, z, cA, 1.5);
    return cA;
  }

  /** 心动玫瑰（盲盒稀有款）：相机平面上的心形曲线 + 中心星屑 */
  _burstHeart(x, y, z) {
    const r = this.rand;
    const cA = [2.0, 0.36, 0.55];
    const cB = [2.1, 0.82, 0.95];
    let rx = 1;
    let ry = 0;
    let rz = 0;
    let ux = 0;
    let uy = 1;
    let uz = 0;
    if (this.camera) {
      this.camera.updateMatrixWorld();
      const e = this.camera.matrixWorld.elements;
      rx = e[0];
      ry = e[1];
      rz = e[2];
      ux = e[4];
      uy = e[5];
      uz = e[6];
    }
    const count = 180;
    const rot = r() * TAU;
    const bs = Math.max(0.5, Math.min(2.4, this.burstScale));
    const sizeMul = 0.8 + 0.2 * bs;
    const lifeMul = 0.85 + 0.15 * bs;
    for (let i = 0; i < count; i++) {
      const t = rot + (i / count) * TAU;
      // 经典心形参数方程，归一化到半径约 1
      const hx = (16 * Math.pow(Math.sin(t), 3)) / 17;
      const hy = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17;
      const sp = 8.0 * (0.78 + 0.22 * bs) * (0.94 + r() * 0.12);
      const color = i % 5 === 0 ? [2.4, 1.9, 2.0] : i % 2 ? cB : cA;
      this._spawn({
        x,
        y,
        z,
        vx: (rx * hx + ux * hy) * sp,
        vy: (ry * hx + uy * hy) * sp + 0.3,
        vz: (rz * hx + uz * hy) * sp,
        color,
        life: (1.5 + r() * 0.7) * lifeMul,
        size: (2.3 + r() * 1.0) * sizeMul,
        drag: 1.75,
        gravity: -1.7,
        fadePow: 1.2,
        trailScale: 1.25,
        emberChance: 0.45,
      });
    }
    this._sphereBurst(x, y, z, {
      count: 80,
      speed: 2.2 + r() * 1.2,
      colors: [cB, [2.3, 1.8, 1.9]],
      sizeMin: 1.4,
      sizeMax: 2.4,
      lifeMin: 1.2,
      lifeMax: 1.9,
      drag: 2.0,
      gravity: -2.0,
      kind: P_KIND.strobe,
      trailScale: 0.5,
    });
    this._emitBurstFx(x, y, z, cA, 1.05);
    return cA;
  }

  /** 七彩祥云（盲盒稀有款）：整球按色相环上色 */
  _burstRainbow(x, y, z) {
    const r = this.rand;
    const count = 440;
    const bs = Math.max(0.5, Math.min(2.4, this.burstScale));
    const sizeMul = 0.8 + 0.2 * bs;
    const lifeMul = 0.85 + 0.15 * bs;
    for (let i = 0; i < count; i++) {
      const u = r() * 2 - 1;
      const phi = r() * TAU;
      const s = Math.sqrt(1 - u * u);
      const hue = (i / count + r() * 0.03) % 1;
      const c = hslToRgb(hue, 1, 0.55);
      const color = [c[0] * 1.55, c[1] * 1.55, c[2] * 1.55];
      const shell = r() < 0.7 ? 0.96 + r() * 0.04 : 0.82 + r() * 0.14;
      const sp = (6.4 + r() * 1.8) * shell * (0.78 + 0.22 * bs);
      this._spawn({
        x,
        y,
        z,
        vx: Math.cos(phi) * s * sp,
        vy: u * sp,
        vz: Math.sin(phi) * s * sp,
        color,
        life: (1.7 + r() * 0.9) * lifeMul,
        size: (2.3 + r() * 1.1) * sizeMul,
        drag: 1.55,
        gravity: -2.4,
        fadePow: 1.25,
        trailScale: 1.15,
        emberChance: 0.3,
      });
    }
    this._sphereBurst(x, y, z, {
      count: 130,
      speed: 3.0 + r() * 1.4,
      colors: [[2.0, 1.95, 2.1], this.star, this.palette[2]],
      sizeMin: 1.5,
      sizeMax: 2.5,
      lifeMin: 1.4,
      lifeMax: 2.2,
      drag: 2.0,
      gravity: -2.0,
      kind: P_KIND.strobe,
      trailScale: 0.55,
    });
    this._emitBurstFx(x, y, z, [1.7, 1.6, 1.9], 1.1);
    return [1.7, 1.6, 1.9];
  }

  /** 金龙献瑞（盲盒传说款）：全金色组合礼花 */
  _burstGolden(x, y, z) {
    const r = this.rand;
    const gold = [1.95, 1.35, 0.42];
    const deep = [1.55, 0.82, 0.16];
    const bright = [2.45, 2.05, 1.15];
    this._sphereBurst(x, y, z, {
      count: 360,
      speed: 6.8 + r() * 2.0,
      colors: [gold, gold, deep, bright],
      sizeMin: 2.3,
      sizeMax: 4.0,
      lifeMin: 1.6,
      lifeMax: 2.5,
      trailScale: 1.1,
    });
    this._sphereBurst(x, y, z, {
      count: 260,
      speed: 4.8 + r() * 1.2,
      colors: [gold, bright],
      sizeMin: 2.0,
      sizeMax: 3.3,
      lifeMin: 2.4,
      lifeMax: 3.2,
      drag: 0.9,
      gravity: -4.4,
      fadePow: 0.95,
      biasUp: 0.6,
      trailScale: 1.7,
      emberChance: 0.5,
    });
    this._ringBurst(x, y, z, 190, 6.0 + r() * 1.0, gold, bright);
    this._sphereBurst(x, y, z, {
      count: 140,
      speed: 4.2 + r() * 2.6,
      colors: [[2.2, 2.05, 1.7], bright],
      sizeMin: 1.4,
      sizeMax: 2.3,
      lifeMin: 1.8,
      lifeMax: 2.6,
      drag: 1.5,
      gravity: -2.0,
      fadePow: 0.9,
      kind: P_KIND.strobe,
      trailScale: 0.55,
    });
    this._emitBurstFx(x, y, z, gold, 1.35);
    return gold;
  }

  _explode(x, y, z, style = 'peony') {
    let color;
    if (style === 'ring') color = this._burstRing(x, y, z);
    else if (style === 'willow') color = this._burstWillow(x, y, z);
    else if (style === 'double') color = this._burstDouble(x, y, z);
    else if (style === 'crackle') color = this._burstCrackle(x, y, z);
    else if (style === 'strobe') color = this._burstStrobe(x, y, z);
    else if (style === 'crossette') color = this._burstCrossette(x, y, z);
    else if (style === 'palm') color = this._burstPalm(x, y, z);
    else if (style === 'heart') color = this._burstHeart(x, y, z);
    else if (style === 'rainbow') color = this._burstRainbow(x, y, z);
    else if (style === 'golden') color = this._burstGolden(x, y, z);
    else if (style === 'grand') color = this._burstGrand(x, y, z);
    else color = this._burstPeony(x, y, z);
    this.onExplode?.(color || this.star, { x, y, z, style });
  }

  // ---------- 造型烟花（文字点阵定格后散开） ----------

  _explodeFormation(x, y, z, sample, hold, scatter, dotSize = 2.3, followCenter = false) {
    this.onExplode?.(this.star, { x, y, z, style: 'formation' });
    this.smoke?.puff(x, y, z, this.star, 6);
    this._spawnFx(0, x, y, z, [2.4, 2.2, 1.9], 3.0, 0.16, 0.9);

    const r = this.rand;
    for (let k = 0; k < 8; k++) {
      this._spawn({
        x: x + (r() - 0.5) * 0.6,
        y: y + (r() - 0.5) * 0.6,
        z: z + (r() - 0.5) * 0.6,
        vx: (r() - 0.5) * 2.2,
        vy: (r() - 0.5) * 2.2,
        vz: (r() - 0.5) * 1.5,
        color: this.star,
        life: 0.35,
        size: 3.2 + r() * 2.0,
        drag: 2.4,
        gravity: -0.4,
        fadePow: 1.8,
      });
    }
    const aspect = this.camera?.aspect || 1.6;
    let widthCap = Math.min(4.6, 6.1 * aspect);
    let heightCap = 2.3;
    if (this.camera) {
      const tanV = Math.tan((this.camera.fov * Math.PI) / 360);
      const dist = Math.hypot(this.camera.position.x - x, this.camera.position.y - y, this.camera.position.z - z);
      widthCap = Math.min(widthCap, tanV * aspect * dist * 0.55);
      heightCap = Math.min(heightCap, tanV * dist * 0.3);
    }
    const S = Math.min(widthCap / Math.max(0.05, sample.halfW), heightCap / Math.max(0.05, sample.halfH));
    const dotScale = followCenter ? Math.min(1.2, Math.max(0.25, S / 4.2)) : 1;

    let rx = 1;
    let ry = 0;
    let rz = 0;
    let ux = 0;
    let uy = 1;
    let uz = 0;
    if (this.camera) {
      this.camera.updateMatrixWorld();
      const e = this.camera.matrixWorld.elements;
      rx = e[0];
      ry = e[1];
      rz = e[2];
      ux = e[4];
      uy = e[5];
      uz = e[6];
    }

    // 外圈光环
    const haloR = Math.min(3.6, Math.max(sample.halfW * S, sample.halfH * S) + 0.45);
    const haloCount = 84;
    const haloStart = r() * TAU;
    for (let i = 0; i < haloCount; i++) {
      const a = haloStart + (i / haloCount) * TAU;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const hx = rx * ca + ux * sa;
      const hy = ry * ca + uy * sa;
      const hz = rz * ca + uz * sa;
      const gold = i % 3 === 0 ? this.star : this.palette[2];
      const sp = 1.4 + r() * 1.2;
      const idx = this._spawn({
        x: x + hx * haloR,
        y: y + hy * haloR,
        z: z + hz * haloR,
        color: [gold[0] * 1.15, gold[1] * 1.15, gold[2] * 1.15],
        life: hold + 1.5 + r() * 0.5,
        size: (1.7 + r() * 1.2) * dotScale,
        drag: 0,
        gravity: 0,
        fadePow: 0.95,
        hold,
        outVel: [hx * sp + (r() - 0.5) * 0.6, hy * sp + 0.4, hz * sp + (r() - 0.5) * 0.6],
        kind: P_KIND.formation,
        trailScale: 0,
      });
      if (followCenter) {
        this.follow[idx] = 1;
        this.localX[idx] = ca * haloR;
        this.localY[idx] = sa * haloR;
      }
    }

    for (let i = 0; i < sample.count; i++) {
      const px = sample.points[i * 2] * S;
      const py = sample.points[i * 2 + 1] * S;
      const len = Math.hypot(px, py) || 1;
      const sp = scatter * (0.4 + 0.6 * r());
      const ox = px / len;
      const oy = py / len;
      const outVel = [
        (rx * ox + ux * oy) * sp + (r() - 0.5) * 1.2,
        (ry * ox + uy * oy) * sp + 0.5 + (r() - 0.5) * 1.0,
        (rz * ox + uz * oy) * sp + (r() - 0.5) * 2.2,
      ];
      const color = [sample.colors[i * 3], sample.colors[i * 3 + 1], sample.colors[i * 3 + 2]];
      const idx = this._spawn({
        x: x + rx * px + ux * py,
        y: y + ry * px + uy * py,
        z: z + rz * px + uz * py,
        color,
        life: hold + 1.55 + r() * 0.5,
        size: (dotSize + r() * 1.0) * dotScale,
        drag: 0,
        gravity: 0,
        fadePow: 0.9,
        hold: hold + r() * 0.12,
        outVel,
        kind: P_KIND.formation,
        trailScale: 0,
      });
      if (followCenter) {
        this.follow[idx] = 1;
        this.localX[idx] = px;
        this.localY[idx] = py;
      }
    }
  }

  // ---------- 更新 ----------

  _spawnEmber(i) {
    const r = this.rand;
    const i3 = i * 3;
    const c = this.colors;
    const lum = Math.min(1.4, Math.max(0.6, Math.max(c[i3], c[i3 + 1], c[i3 + 2])));
    this._spawn({
      x: this.positions[i3] + (r() - 0.5) * 0.25,
      y: this.positions[i3 + 1] + (r() - 0.5) * 0.25,
      z: this.positions[i3 + 2] + (r() - 0.5) * 0.25,
      vx: this.vel[i3] * 0.26 + (r() - 0.5) * 0.6,
      vy: this.vel[i3 + 1] * 0.26 + 0.1 + r() * 0.2,
      vz: this.vel[i3 + 2] * 0.26 + (r() - 0.5) * 0.6,
      color: [1.55 * lum + c[i3] * 0.2, 0.62 * lum + c[i3 + 1] * 0.2, 0.2 * lum + c[i3 + 2] * 0.15],
      life: 0.9 + r() * 0.8,
      size: 0.95 + r() * 0.5 + this.baseSize[i] * 0.12,
      drag: 1.7,
      gravity: -1.1,
      fadePow: 1.1,
      kind: P_KIND.ember,
      trailScale: 0.8,
      emberChance: 0,
    });
  }

  _splitParticle(i) {
    const r = this.rand;
    const i3 = i * 3;
    const vx = this.vel[i3];
    const vy = this.vel[i3 + 1];
    const vz = this.vel[i3 + 2];
    // 构造与速度垂直的平面基
    let ax = r() - 0.5;
    let ay = r() - 0.5;
    let az = r() - 0.5;
    let e1x = vy * az - vz * ay;
    let e1y = vz * ax - vx * az;
    let e1z = vx * ay - vy * ax;
    let l1 = Math.hypot(e1x, e1y, e1z);
    if (l1 < 1e-4) {
      e1x = 1;
      e1y = 0;
      e1z = 0;
      l1 = 1;
    }
    e1x /= l1;
    e1y /= l1;
    e1z /= l1;
    const e2x = (vy * e1z - vz * e1y) / (Math.hypot(vx, vy, vz) || 1);
    const e2y = (vz * e1x - vx * e1z) / (Math.hypot(vx, vy, vz) || 1);
    const e2z = (vx * e1y - vy * e1x) / (Math.hypot(vx, vy, vz) || 1);
    const n = this.splitNumArr[i] || 4;
    const cA = [this.splitColors[i3] || 1.8, this.splitColors[i3 + 1] || 1.2, this.splitColors[i3 + 2] || 0.6];
    const rot = r() * TAU;
    for (let k = 0; k < n; k++) {
      const a = rot + (k / n) * TAU;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const sp = 2.5 + r() * 0.7;
      const color = k % 2 === 0 ? this.star : cA;
      this._spawn({
        x: this.positions[i3],
        y: this.positions[i3 + 1],
        z: this.positions[i3 + 2],
        vx: vx * 0.35 + (e1x * ca + e2x * sa) * sp,
        vy: vy * 0.35 + (e1y * ca + e2y * sa) * sp,
        vz: vz * 0.35 + (e1z * ca + e2z * sa) * sp,
        color: [color[0] * 1.15, color[1] * 1.15, color[2] * 1.15],
        life: 1.0 + r() * 0.45,
        size: 2.0 + r() * 0.7,
        drag: 1.8,
        gravity: -2.6,
        fadePow: 1.25,
        trailScale: 1.0,
        emberChance: 0.15,
      });
    }
  }

  // ---------- 湖面喷泉与压轴瀑布发射器 ----------

  _updateFountains(dt) {
    const r = this.rand;
    for (let k = this.fountains.length - 1; k >= 0; k--) {
      const f = this.fountains[k];
      f.t += dt;
      const emitDt = Math.min(dt, Math.max(0, f.dur - (f.t - dt)));
      if (emitDt > 0) {
        f.acc += emitDt * f.rate;
        let budget = 40;
        while (f.acc >= 1 && budget-- > 0) {
          f.acc -= 1;
          const roll = r();
          const base = roll < 0.62 ? this.palette[2] : roll < 0.78 ? this.star : this.palette[0];
          const bright = 1.05 + r() * 0.15;
          const jet = r() < 0.72;
          const vy = jet ? 7.6 + r() * 2.7 : 4.6 + r() * 2.4;
          const spread = jet ? 0.9 : 1.9;
          const big = r() < 0.08;
          this._spawn({
            x: f.x + (r() - 0.5) * 0.3,
            y: f.y,
            z: f.z + (r() - 0.5) * 0.3,
            vx: (r() - 0.5) * 2 * spread,
            vy,
            vz: (r() - 0.5) * 2 * spread,
            color: [base[0] * bright, base[1] * bright, base[2] * bright],
            life: 1.6 + r() * 0.8,
            size: big ? 3.1 : 1.8 + r() * 1.1,
            drag: 0.9,
            gravity: -7.5,
            fadePow: 1.1,
            trailScale: 1.35 + r() * 0.3,
            emberChance: 0.3,
          });
        }
        if (f.acc > 1) f.acc = 0; // 低帧率下避免积压一次性喷发
      }
      if (f.t >= f.dur) this.fountains.splice(k, 1);
    }
  }

  _updateWaterfalls(dt) {
    const r = this.rand;
    for (let k = this.waterfalls.length - 1; k >= 0; k--) {
      const wf = this.waterfalls[k];
      wf.t += dt;
      const emitDt = Math.min(dt, Math.max(0, wf.duration - (wf.t - dt)));
      if (emitDt > 0) {
        const { count, acc } = waterfallEmit(emitDt, wf.rate, wf.acc, wf.maxPerFrame);
        wf.acc = acc;
        for (let i = 0; i < count; i++) {
          const p = waterfallParticle(r, wf);
          const base =
            p.colorKind === 'star' ? this.star : p.colorKind === 'warm' ? this.palette[0] : this.palette[2];
          this._spawn({
            x: p.x,
            y: p.y,
            z: p.z,
            vx: p.vx,
            vy: p.vy,
            vz: p.vz,
            color: [base[0] * 1.05, base[1] * 1.05, base[2] * 1.05],
            life: p.life,
            size: p.size,
            drag: wf.drag,
            gravity: wf.gravity,
            fadePow: 1.05,
            trailScale: p.trailScale,
            emberChance: p.emberChance,
          });
        }
      }
      // 瀑布顶端的点火闪光，勾勒横向瀑布边缘
      wf.fxAcc += dt;
      if (wf.fxAcc >= 0.22 && wf.t <= wf.duration) {
        wf.fxAcc = 0;
        const gold = this.palette[2];
        const fxX = wf.x + (r() - 0.5) * wf.width;
        this._spawnFx(
          0,
          fxX,
          wf.y,
          wf.z + (r() - 0.5) * wf.depth,
          [gold[0] * 1.2, gold[1] * 1.2, gold[2] * 1.2],
          1.2 + r() * 0.8,
          0.22,
          0.5
        );
      }
      if (wf.t >= wf.duration) this.waterfalls.splice(k, 1);
    }
  }

  update(dt, time) {
    this.time = time;
    this.uniforms.uTime.value = time;
    const rr = this.rand;

    // 湖面喷泉与压轴瀑布：每帧持续向粒子池注入新粒子
    this._updateFountains(dt);
    this._updateWaterfalls(dt);

    // 火箭升空 + 拖尾
    for (let k = this.rockets.length - 1; k >= 0; k--) {
      const rk = this.rockets[k];
      rk.t += dt;
      const p = Math.min(1, rk.t / rk.dur);
      const ease = 1 - Math.pow(1 - p, 2.2);
      if (rk.type === 'text') {
        const c = this._centeredFormationPoint();
        if (c) {
          rk.tx = c.x;
          rk.ty = c.y;
          rk.tz = c.z;
        }
      }
      const wob = (1 - p) * 0.22;
      const x = rk.x + (rk.tx - rk.x) * ease + Math.sin(rk.t * 17 + rk.phase) * wob;
      const y = rk.y + (rk.ty - rk.y) * ease;
      const z = rk.z + (rk.tz - rk.z) * ease + Math.cos(rk.t * 13 + rk.phase) * wob * 0.6;

      rk.trailAcc += dt * 110;
      while (rk.trailAcc >= 1) {
        rk.trailAcc -= 1;
        this._spawn({
          x: x + (rr() - 0.5) * 0.12,
          y: y + (rr() - 0.5) * 0.12,
          z: z + (rr() - 0.5) * 0.12,
          vx: (rr() - 0.5) * 0.7,
          vy: -0.5 - rr() * 0.7,
          vz: (rr() - 0.5) * 0.7,
          color: rk.trailColor,
          life: 0.3 + rr() * 0.22,
          size: 1.1 + rr() * 0.7,
          drag: 1.3,
          gravity: -1.2,
          fadePow: 1.2,
          trailScale: 0.9,
          emberChance: 0.08,
        });
      }
      this._spawn({
        x,
        y,
        z,
        color: this.star,
        life: 0.07,
        size: 2.6,
        drag: 0,
        gravity: 0,
        fadePow: 1,
        trailScale: 0,
      });

      if (p >= 1) {
        if (rk.type === 'photo' && rk.sample) {
          this._explodeFormation(rk.tx, rk.ty, rk.tz, rk.sample, 1.0, 4.8, 2.3);
        } else if (rk.type === 'text' && rk.sample) {
          this._explodeFormation(rk.tx, rk.ty, rk.tz, rk.sample, 2.2, 4.2, 1.7, true);
        } else {
          this.burstScale = rk.scale || 1;
          this._explode(rk.tx, rk.ty, rk.tz, rk.style);
          this.burstScale = 1;
        }
        this.rockets.splice(k, 1);
      }
    }

    // 粒子运动、亮度曲线、余烬 / 裂变
    let any = false;
    let emberBudget = 28;
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) continue;
      any = true;
      this.life[i] -= dt;
      const i3 = i * 3;
      if (this.life[i] <= 0) {
        this.alphas[i] = 0;
        this.sizes[i] = 0;
        this.ratios[i] = 0;
        continue;
      }
      const ratio = this.life[i] / this.maxLife[i];

      if (this.hold[i] > 0) {
        this.hold[i] -= dt;
        if (this.hold[i] > 0) {
          this.alphas[i] = 0.92;
          this.sizes[i] = this.baseSize[i] * (0.85 + 0.15 * Math.sin(this.time * 8 + i * 1.7));
          this.ratios[i] = 1;
          if (this.follow[i] && this.camera) {
            const c = this._centeredFormationPoint();
            const e = this.camera.matrixWorld.elements;
            const lx = this.localX[i];
            const ly = this.localY[i];
            this.positions[i3] = c.x + e[0] * lx + e[4] * ly;
            this.positions[i3 + 1] = c.y + e[1] * lx + e[5] * ly;
            this.positions[i3 + 2] = c.z + e[2] * lx + e[6] * ly;
          }
          continue;
        }
        // 定格结束：获得爆散速度，变回普通火花
        this.vel[i3] = this.outVel[i3];
        this.vel[i3 + 1] = this.outVel[i3 + 1];
        this.vel[i3 + 2] = this.outVel[i3 + 2];
        this.drag[i] = 1.15;
        this.gravity[i] = -2.6;
        this.kinds[i] = P_KIND.normal;
        this.trailScales[i] = 1.2;
        this.extraDirty = true;
      }

      const f = Math.exp(-this.drag[i] * dt);
      this.vel[i3] *= f;
      this.vel[i3 + 1] = this.vel[i3 + 1] * f + this.gravity[i] * dt;
      this.vel[i3 + 2] *= f;
      this.positions[i3] += this.vel[i3] * dt;
      this.positions[i3 + 1] += this.vel[i3 + 1] * dt;
      this.positions[i3 + 2] += this.vel[i3 + 2] * dt;

      if (this.splitInArr[i] > 0) {
        this.splitInArr[i] -= dt;
        if (this.splitInArr[i] <= 0) {
          this.splitInArr[i] = 0;
          this._splitParticle(i);
        }
      }

      if (
        !this.emberDone[i] &&
        this.kinds[i] !== P_KIND.ember &&
        this.kinds[i] !== P_KIND.formation &&
        ratio <= 0.25
      ) {
        this.emberDone[i] = 1;
        if (emberBudget > 0 && shouldSpawnEmber(ratio, this.emberChances[i], rr())) {
          emberBudget--;
          this._spawnEmber(i);
        }
      }

      this.ratios[i] = ratio;
      this.alphas[i] = Math.pow(ratio, this.fadePows[i]);
      this.sizes[i] = this.baseSize[i] * (0.62 + 0.38 * ratio);
    }

    // 写入 GPU 实例属性
    const data = this.data;
    if (any) {
      for (let i = 0; i < MAX; i++) {
        const d4 = i * 4;
        data[d4] = this.sizes[i];
        data[d4 + 1] = this.alphas[i];
        data[d4 + 2] = this.ratios[i];
        data[d4 + 3] = this.seeds[i];
      }
      this.posAttr.needsUpdate = true;
      this.velAttr.needsUpdate = true;
      this.dataAttr.needsUpdate = true;
    }
    if (this.colorDirty) {
      this.colorAttr.needsUpdate = true;
      this.colorDirty = false;
    }
    if (this.extraDirty) {
      this.extraAttr.needsUpdate = true;
      this.extraDirty = false;
    }

    this._updateFx(dt);
  }

  dispose() {
    this.fountains = [];
    this.waterfalls = [];
    this.geometry.dispose();
    this.material.dispose();
    for (const f of this.fx) {
      f.mat.dispose();
      f.mesh.removeFromParent();
    }
    this.fxGeo.dispose();
  }
}
