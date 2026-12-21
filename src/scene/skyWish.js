import * as THREE from 'three';
import { TAU, mulberry32 } from '../utils/random.js';
import { rasterizeWishSample } from './textRaster.js';

/**
 * 计算定格文字在世界坐标里的缩放（纯函数，可单测）：
 * 按相机距离、视场角与屏幕宽高比限制宽高，近处 / 窄屏都不会被裁切。
 */
export function fitFormationScale(
  sample,
  { aspect = 1.6, fov = 45, dist = 20, widthCap = 7.2, heightCap = 3.2 } = {}
) {
  const tanV = Math.tan((fov * Math.PI) / 360);
  const wCap = Math.min(widthCap, Math.min(10.5, 8.5 * aspect), tanV * aspect * dist * 0.78);
  const hCap = Math.min(heightCap, tanV * dist * 0.42);
  const sw = Math.max(0.05, sample?.halfW ?? 1);
  const sh = Math.max(0.05, sample?.halfH ?? 0.2);
  return Math.min(wCap / sw, hCap / sh);
}

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uReveal;
  uniform float uPixelRatio;
  uniform float uSize;
  uniform float uScale;
  uniform float uOpacity;

  attribute vec3 aScatter;
  attribute float aDelay;
  attribute float aPhase;
  attribute float aSize;
  attribute vec3 aColor;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float rv = clamp(uReveal * 1.35 - aDelay * 0.35, 0.0, 1.0);
    rv = rv * rv * (3.0 - 2.0 * rv);

    vec3 target = position * uScale;
    vec3 p = mix(aScatter * uScale, target, rv);

    // 汇聚时绕一点弧线，像火星被吸回文字
    float arc = sin(rv * 3.14159265) * (1.0 - rv);
    p += vec3(sin(aPhase * 6.2831 + aDelay * 5.0), cos(aPhase * 6.2831), sin(aPhase * 6.2831 * 2.0)) * arc * 1.4;

    // 定格后的轻微漂浮
    p.y += sin(uTime * 0.9 + aPhase * 6.2831) * 0.035;
    p.x += sin(uTime * 0.6 + aPhase * 4.0) * 0.025;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;

    float twinkle = 0.72 + 0.28 * sin(uTime * 2.6 + aPhase * 18.85);
    gl_PointSize = uSize * aSize * uPixelRatio * twinkle * (0.6 + 0.4 * rv) / max(0.1, -mv.z);

    vColor = aColor * (0.18 + 0.82 * rv) * (0.78 + 0.32 * twinkle);
    vAlpha = rv * uOpacity;
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    float core = smoothstep(0.5, 0.0, d);
    float glow = pow(core, 2.1);
    gl_FragColor = vec4(vColor * glow * vAlpha, glow * vAlpha);
  }
`;

/**
 * 定格在夜空的祝福文字（愿望语 + 署名）：
 * 跨年压轴礼花炸开时，火星从爆心汇聚成文字并常驻闪烁，湖面由 Reflector 自动倒影。
 */
export class SkyWish {
  constructor(scene, { pixelRatio = 1, anchor = new THREE.Vector3(0, 10.4, -1.5) } = {}) {
    this.anchor = anchor.clone();
    this.sample = null;
    this.count = 0;
    this.state = 'hidden'; // hidden | revealing | frozen | fading
    this.revealT = 0;
    this.revealDuration = 1.2;
    this.holdT = 0;
    this.holdDuration = 1;
    this.fadeT = 0;
    this.fadeDuration = 0.6;
    this.palette = null;

    this.uniforms = {
      uTime: { value: 0 },
      uReveal: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uSize: { value: 62 },
      uScale: { value: 4 },
      uOpacity: { value: 1 },
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.geometry = new THREE.BufferGeometry();
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.position.copy(this.anchor);
    this.points.frustumCulled = false;
    this.points.renderOrder = 2;
    this.points.visible = false;
    scene.add(this.points);
  }

  /** 设置愿望并重建点阵（正在定格的文字会原地替换） */
  setWish(wish) {
    let sample = null;
    try {
      sample = rasterizeWishSample(wish?.message, wish?.from);
    } catch (err) {
      console.warn('愿望点阵生成失败：', err);
    }
    this.sample = sample;
    this.geometry.dispose();
    const geo = new THREE.BufferGeometry();
    if (!sample || sample.count < 1) {
      this.count = 0;
      this.geometry = geo;
      this.points.geometry = geo;
      this.hide();
      return;
    }

    const n = sample.count;
    const rand = mulberry32(31415);
    const pos = new Float32Array(n * 3);
    const scatter = new Float32Array(n * 3);
    const color = new Float32Array(n * 3);
    const delay = new Float32Array(n);
    const phase = new Float32Array(n);
    const size = new Float32Array(n);

    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      pos[i3] = sample.points[i * 2];
      pos[i3 + 1] = sample.points[i * 2 + 1];
      pos[i3 + 2] = 0;

      // 从压轴礼花爆心附近迸开、再收束成文字（归一化单位，着色器里再乘缩放）
      const u = rand() * 2 - 1;
      const phi = rand() * TAU;
      const s = Math.sqrt(1 - u * u);
      const rad = 0.02 + Math.pow(rand(), 1.8) * 0.22;
      scatter[i3] = Math.cos(phi) * s * rad;
      scatter[i3 + 1] = u * rad * 0.85;
      scatter[i3 + 2] = Math.sin(phi) * s * rad * 0.8;

      color[i3] = sample.colors[i3];
      color[i3 + 1] = sample.colors[i3 + 1];
      color[i3 + 2] = sample.colors[i3 + 2];
      delay[i] = rand();
      phase[i] = rand();
      size[i] = 1.4 + rand() * 1.0;
    }

    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aScatter', new THREE.BufferAttribute(scatter, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(color, 3));
    geo.setAttribute('aDelay', new THREE.BufferAttribute(delay, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 20);
    this.geometry = geo;
    this.points.geometry = geo;
    this.count = n;
    if (this.state === 'frozen' || this.state === 'fading') {
      this.uniforms.uReveal.value = 1;
      this.uniforms.uOpacity.value = 1;
    }
  }

  /**
   * 火星从爆心迸开并汇聚成文字 → 定格 hold 秒 → 淡出消失
   */
  reveal({ duration = 1.2, hold = 1, fade = 0.6, instant = false } = {}) {
    if (this.count < 1) return;
    this.points.visible = true;
    this.uniforms.uOpacity.value = 1;
    this.holdDuration = hold;
    this.fadeDuration = fade;
    this.holdT = 0;
    this.fadeT = 0;
    if (instant) {
      this.uniforms.uReveal.value = 1;
      this.state = 'frozen';
      return;
    }
    this.state = 'revealing';
    this.revealT = 0;
    this.revealDuration = duration;
    this.uniforms.uReveal.value = 0;
  }

  hide() {
    this.state = 'hidden';
    this.points.visible = false;
    this.uniforms.uReveal.value = 0;
    this.uniforms.uOpacity.value = 1;
  }

  get frozen() {
    return this.state === 'frozen';
  }

  setPalette(palette) {
    this.palette = palette;
  }

  setPixelRatio(pr) {
    this.uniforms.uPixelRatio.value = pr;
  }

  update(dt, time, camera) {
    this.uniforms.uTime.value = time;
    if (this.state === 'hidden' || this.count < 1) return;
    if (this.state === 'revealing') {
      this.revealT += dt;
      const k = Math.min(1, this.revealT / this.revealDuration);
      this.uniforms.uReveal.value = k;
      if (k >= 1) {
        this.state = 'frozen';
        this.holdT = 0;
      }
    } else if (this.state === 'frozen') {
      this.holdT += dt;
      if (this.holdT >= this.holdDuration) {
        this.state = 'fading';
        this.fadeT = 0;
      }
    } else if (this.state === 'fading') {
      this.fadeT += dt;
      const f = Math.max(0, 1 - this.fadeT / this.fadeDuration);
      this.uniforms.uOpacity.value = f;
      if (f <= 0) this.hide();
    }
    if (camera) {
      this.points.quaternion.copy(camera.quaternion);
      const dist = Math.max(1, camera.position.distanceTo(this.anchor));
      this.uniforms.uScale.value = fitFormationScale(this.sample, {
        aspect: camera.aspect,
        fov: camera.fov,
        dist,
      });
    }
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
