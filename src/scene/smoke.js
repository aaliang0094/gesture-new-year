import * as THREE from 'three';
import { TAU, mulberry32 } from '../utils/random.js';

const MAX = 240;

const vertexShader = /* glsl */ `
  attribute vec3 iPos;
  attribute vec4 iData; // size(world half-size), alpha, seed, lit
  attribute vec3 iColor;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSeed;
  varying float vLit;
  void main() {
    vUv = uv;
    vColor = iColor;
    vAlpha = iData.y;
    vSeed = iData.z;
    vLit = iData.w;
    if (iData.y <= 0.001 || iData.x <= 0.001) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    vec4 mv = viewMatrix * vec4(iPos, 1.0);
    mv.xy += position.xy * iData.x; // 视图空间公告板
    gl_Position = projectionMatrix * mv;
  }
`;

const fragmentShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSeed;
  varying float vLit;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float n = noise(p * 2.4 + vSeed * 17.0);
    float n2 = noise(p * 4.8 - vSeed * 9.0 + 3.1);
    float density = (1.0 - smoothstep(0.1, 1.0, r + (n - 0.5) * 0.55)) * (0.5 + 0.5 * n2);
    float a = density * vAlpha;
    // 刚炸开时被火光照亮，随后转暗
    vec3 col = vColor * (0.5 + 0.5 * vLit) + vec3(1.0, 0.88, 0.72) * vLit * 0.8;
    gl_FragColor = vec4(col, a);
  }
`;

/**
 * 轻烟粒子池：每次爆炸留下几团被火光照亮的烟，缓慢上飘、膨胀、消散。
 * 使用普通 alpha 混合（非加色），低透明度，避免抢主体与破坏 Bloom。
 */
export class Smoke {
  constructor(scene) {
    this.rand = mulberry32(5252);
    this.baseColor = [0.1, 0.11, 0.15];
    this.cursor = 0;
    this.pos = new Float32Array(MAX * 3);
    this.col = new Float32Array(MAX * 3);
    this.data = new Float32Array(MAX * 4);
    this.vel = new Float32Array(MAX * 3);
    this.age = new Float32Array(MAX);
    this.life = new Float32Array(MAX);
    this.size0 = new Float32Array(MAX);
    this.grow = new Float32Array(MAX);
    this.alpha0 = new Float32Array(MAX);
    this.lit0 = new Float32Array(MAX);

    const quad = new THREE.PlaneGeometry(2, 2);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.getAttribute('position'));
    geo.setAttribute('uv', quad.getAttribute('uv'));
    this.posAttr = new THREE.InstancedBufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.InstancedBufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    this.dataAttr = new THREE.InstancedBufferAttribute(this.data, 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iPos', this.posAttr);
    geo.setAttribute('iColor', this.colAttr);
    geo.setAttribute('iData', this.dataAttr);
    geo.instanceCount = MAX;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 8, 0), 80);

    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
  }

  setTheme(theme) {
    const s = theme.skyBottom;
    this.baseColor = [0.09 + s[0] * 1.5, 0.1 + s[1] * 1.5, 0.14 + s[2] * 1.5];
  }

  /** 在爆点周围生成 count 团烟，color 为烟花主色（用于给烟染色与照亮） */
  puff(x, y, z, color = [1.5, 1.2, 0.6], count = 10) {
    const r = this.rand;
    const base = this.baseColor;
    const bc = color || [1.5, 1.2, 0.6];
    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % MAX;
      const i3 = i * 3;
      const u = r() * 2 - 1;
      const phi = r() * TAU;
      const s = Math.sqrt(1 - u * u);
      const rad = 0.3 + r() * 0.9;
      this.pos[i3] = x + Math.cos(phi) * s * rad;
      this.pos[i3 + 1] = y + u * rad * 0.7;
      this.pos[i3 + 2] = z + Math.sin(phi) * s * rad;
      const sp = 0.25 + r() * 0.7;
      this.vel[i3] = Math.cos(phi) * s * sp + 0.16;
      this.vel[i3 + 1] = u * sp * 0.5 + 0.16 + r() * 0.12;
      this.vel[i3 + 2] = Math.sin(phi) * s * sp;
      this.life[i] = 2.6 + r() * 1.5;
      this.age[i] = 0;
      this.size0[i] = 0.55 + r() * 0.55;
      this.grow[i] = 1.9 + r() * 0.9;
      this.alpha0[i] = 0.1 + r() * 0.06;
      this.lit0[i] = 0.55 + r() * 0.45;
      const mixK = 0.45 + r() * 0.2;
      this.col[i3] = base[0] * (1 - mixK) + bc[0] * 0.55 * mixK;
      this.col[i3 + 1] = base[1] * (1 - mixK) + bc[1] * 0.55 * mixK;
      this.col[i3 + 2] = base[2] * (1 - mixK) + bc[2] * 0.55 * mixK;
    }
  }

  update(dt, time) {
    let any = false;
    for (let i = 0; i < MAX; i++) {
      const d4 = i * 4;
      if (this.life[i] <= 0) {
        this.data[d4] = 0;
        this.data[d4 + 1] = 0;
        continue;
      }
      any = true;
      const i3 = i * 3;
      this.age[i] += dt;
      const t = this.age[i] / this.life[i];
      if (t >= 1) {
        this.life[i] = 0;
        this.data[d4] = 0;
        this.data[d4 + 1] = 0;
        continue;
      }
      // 阻力减速 + 缓慢上浮
      const f = Math.exp(-0.55 * dt);
      this.vel[i3] = this.vel[i3] * f + 0.04 * dt;
      this.vel[i3 + 1] = this.vel[i3 + 1] * f + 0.12 * dt;
      this.vel[i3 + 2] = this.vel[i3 + 2] * f;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;

      const fadeIn = Math.min(1, t / 0.06);
      const fadeOut = Math.pow(1 - t, 1.6);
      this.data[d4] = this.size0[i] * (1 + this.grow[i] * t);
      this.data[d4 + 1] = this.alpha0[i] * fadeIn * fadeOut;
      this.data[d4 + 2] = (i * 0.6180339) % 1;
      this.data[d4 + 3] = this.lit0[i] * Math.exp(-this.age[i] * 4.2);
    }
    if (any) {
      this.posAttr.needsUpdate = true;
      this.dataAttr.needsUpdate = true;
      this.colAttr.needsUpdate = true;
    }
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
