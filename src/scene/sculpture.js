import * as THREE from 'three';

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uMorph;
  uniform float uSize;
  uniform float uPixelRatio;
  uniform float uCenterY;
  uniform vec3 uColor0;
  uniform vec3 uColor1;
  uniform vec3 uColor2;
  uniform vec3 uColor3;
  uniform vec3 uColor4;
  uniform vec3 uRippleOrigins[4];
  uniform vec4 uRippleInfo[4];

  attribute vec3 aScatter;
  attribute float aTint;
  attribute float aSize;
  attribute float aPhase;
  attribute float aDelay;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float start = aDelay * 0.35;
    float m = smoothstep(start, start + 0.65, uMorph);

    vec3 p = mix(position, aScatter, m);

    // 过渡时沿弧线外扩并绕 Y 轴旋转，避免直线平移的生硬感
    float arc = sin(m * 3.14159265);
    float ang = arc * (0.5 + aDelay * 1.1);
    float ca = cos(ang);
    float sa = sin(ang);
    p.xz = mat2(ca, -sa, sa, ca) * p.xz;
    p.y += arc * (aDelay - 0.5) * 2.4;

    // 点击波纹：以点击点为圆心向外扩散的球面波，粒子被推离并短暂变亮。
    // 雕塑始终面向相机，先把世界坐标的波纹起点换算到雕塑局部坐标系。
    vec3 center = vec3(0.0, uCenterY, 0.0);
    vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 camBack = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
    vec3 rippleOffset = vec3(0.0);
    float rippleGlow = 0.0;
    for (int i = 0; i < 4; i++) {
      float strength = uRippleInfo[i].y;
      if (strength > 0.0) {
        vec3 w = uRippleOrigins[i] - center;
        vec3 originLocal = center + vec3(dot(w, camRight), dot(w, camUp), -dot(w, camBack));
        float age = uRippleInfo[i].x;
        vec3 toP = p - originLocal;
        float dist = length(toP);
        float delta = dist - age * 9.0;
        float env = exp(-delta * delta * 0.28) * exp(-age * 0.85) * strength;
        float wave = sin(delta * 1.7 + 0.6) * env;
        rippleOffset += normalize(toP + vec3(0.0001)) * wave * 0.9;
        rippleGlow += abs(wave);
      }
    }
    p += rippleOffset;

    // 公告板：相对雕塑中心的位置在相机坐标系里摆放，相机转到任何角度年份都正面朝向镜头
    vec3 q = p - center;
    vec4 mv = viewMatrix * vec4(center, 1.0) + vec4(q.x, q.y, q.z, 0.0);
    gl_Position = projectionMatrix * mv;

    float twinkle = 0.72 + 0.28 * sin(uTime * 2.2 + aPhase * 6.2831);
    gl_PointSize = uSize * aSize * uPixelRatio * twinkle * (1.0 + rippleGlow * 0.55) / max(0.1, -mv.z);

    vec3 col = mix(uColor0, uColor1, step(0.5, aTint));
    col = mix(col, uColor2, step(1.5, aTint));
    col = mix(col, uColor3, step(2.5, aTint));
    col = mix(col, uColor4, step(3.5, aTint));

    vColor = col * (1.15 + 0.3 * twinkle) * (1.0 + rippleGlow * 1.6);
    vAlpha = mix(1.0, 0.92, m);
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    float core = smoothstep(0.5, 0.0, d);
    float glow = pow(core, 2.2);
    gl_FragColor = vec4(vColor * glow * vAlpha, glow);
  }
`;

/**
 * 粒子年份雕塑：显示在湖面中央的"2026"（或"2027"）粒子文字，
 * 可散开成星云并重组为新布局（跨年变形）。
 */
export class Sculpture {
  constructor(scene, { count, layout, pixelRatio = 1, rippleUniforms, centerY = 2.0 } = {}) {
    this.count = count;
    this.year = 0;
    this.pending = null;
    this._appliedTheta = 0;

    this.positions = new Float32Array(layout.cluster);
    this.scatters = new Float32Array(layout.scatter);
    this.positionsAttr = new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage);
    this.scatterAttr = new THREE.BufferAttribute(this.scatters, 3).setUsage(THREE.DynamicDrawUsage);

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', this.positionsAttr);
    this.geometry.setAttribute('aScatter', this.scatterAttr);
    this.geometry.setAttribute('aTint', new THREE.BufferAttribute(new Float32Array(layout.tint), 1));
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(layout.size), 1));
    this.geometry.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array(layout.phase), 1));
    this.geometry.setAttribute('aDelay', new THREE.BufferAttribute(new Float32Array(layout.delay), 1));
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 5.2, 0), 20);

    this.uniforms = {
      uTime: { value: 0 },
      uMorph: { value: 0 },
      uSize: { value: 40 },
      uPixelRatio: { value: pixelRatio },
      uCenterY: { value: centerY },
      uColor0: { value: new THREE.Vector3(1, 1, 1) },
      uColor1: { value: new THREE.Vector3(1, 1, 1) },
      uColor2: { value: new THREE.Vector3(1, 1, 1) },
      uColor3: { value: new THREE.Vector3(1, 1, 1) },
      uColor4: { value: new THREE.Vector3(1, 1, 1) },
      uRippleOrigins: rippleUniforms?.uRippleOrigins ?? { value: [] },
      uRippleInfo: rippleUniforms?.uRippleInfo ?? { value: [] },
    };

    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    scene.add(this.points);

    this.morph = 0;
    this.morphTarget = 0;
  }

  /** 把新布局写进 attributes（散点已在布局里保持同一种子，不会跳变） */
  setLayout(layout) {
    this.positions.set(layout.cluster);
    this.positionsAttr.needsUpdate = true;
    this.scatters.set(layout.scatter);
    this.scatterAttr.needsUpdate = true;
    const g = this.geometry;
    if (g.getAttribute('aTint').array.length === layout.tint.length) {
      g.getAttribute('aTint').array.set(layout.tint);
      g.getAttribute('aSize').array.set(layout.size);
      g.getAttribute('aPhase').array.set(layout.phase);
      g.getAttribute('aDelay').array.set(layout.delay);
      for (const name of ['aTint', 'aSize', 'aPhase', 'aDelay']) g.getAttribute(name).needsUpdate = true;
    }
  }

  /** 立即切换到某年份布局（无动画） */
  snapTo(year, layout) {
    this.pending = null;
    this.setLayout(layout);
    this.year = year;
    this.morph = 0;
    this.morphTarget = 0;
    this.uniforms.uMorph.value = 0;
  }

  /** 0 = 年份形态，1 = 星云散开 */
  setMorphTarget(value) {
    this.pending = null;
    this.morphTarget = value;
  }

  /**
   * 年份变形：旧年份散成星云 → 换布局 → 新年份由星云汇聚成形 → onReady
   */
  morphTo(year, layout, onReady) {
    if (this.pending) return;
    this.pending = { year, layout, onReady: onReady || null, phase: 'out' };
    this.morphTarget = 1;
  }

  /** 取消变形：仅"散开"阶段可取消并回到原年份；已开始汇聚则返回 false */
  cancelMorph() {
    if (!this.pending) return true;
    if (this.pending.phase === 'out') {
      this.pending = null;
      this.morphTarget = 0;
      return true;
    }
    return false;
  }

  setPixelRatio(pr) {
    this.uniforms.uPixelRatio.value = pr;
  }

  setPalette(palette) {
    this.uniforms.uColor0.value.set(...palette[0]);
    this.uniforms.uColor1.value.set(...palette[1]);
    this.uniforms.uColor2.value.set(...palette[2]);
    this.uniforms.uColor3.value.set(...palette[3]);
    this.uniforms.uColor4.value.set(...palette[4]);
  }

  update(dt, time) {
    this.uniforms.uTime.value = time;
    const k = 1 - Math.exp(-dt * 3.2);
    this.morph += (this.morphTarget - this.morph) * k;
    if (Math.abs(this.morphTarget - this.morph) < 0.001) this.morph = this.morphTarget;

    if (this.pending) {
      const p = this.pending;
      if (p.phase === 'out' && this.morph >= 0.97) {
        // 旧年份已散开：换成新年份布局，再从星云汇聚回去
        this.setLayout(p.layout);
        this.morph = 1;
        this.morphTarget = 0;
        p.phase = 'in';
      }
      if (p.phase === 'in' && this.morph <= 0.02) {
        this.morph = 0;
        this.morphTarget = 0;
        this.year = p.year;
        this.pending = null;
        p.onReady?.();
      }
    }
    this.uniforms.uMorph.value = this.morph;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
