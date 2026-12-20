import * as THREE from 'three';
import { generateMountainRing, generateFootLights } from './mountainLayout.js';

const vertexShader = /* glsl */ `
  attribute float aShade;
  varying vec3 vWorldPos;
  varying float vShade;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vShade = aShade;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uRock;
  uniform vec3 uRockDeep;
  uniform vec3 uSnow;
  uniform vec3 uAuroraA;
  uniform vec3 uAuroraB;
  uniform float uTime;
  uniform float uMaxHeight;
  uniform float uSnowLine;
  uniform vec3 uFlashColor;
  uniform float uFlash;
  varying vec3 vWorldPos;
  varying float vShade;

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
    float y = vWorldPos.y;
    float ang = atan(vWorldPos.x, vWorldPos.z);
    vec2 ringDir = normalize(vWorldPos.xz + vec2(1e-5));

    // 起伏的雪线（在方位角圆环上采样，避免 ±π 接缝）
    float snowLine = uSnowLine
      + (noise(ringDir * 9.0 + 3.7) - 0.5) * 3.8
      + (noise(ringDir * 23.0 + 1.3) - 0.5) * 1.4
      + sin(ang * 37.0) * 0.3;
    float snowMask = smoothstep(snowLine - 1.0, snowLine + 1.1, y + (vShade - 0.5) * 0.9);

    // 岩体：分层条纹
    float strata = noise(vec2(ringDir.x * 21.0 + ringDir.y * 13.0, y * 0.85));
    vec3 rock = mix(uRockDeep, uRock, 0.3 + 0.7 * strata);

    // 雪面：越高越亮，带冷调
    float topGlow = smoothstep(uMaxHeight * 0.45, uMaxHeight, y);
    vec3 snowCol = uSnow * (0.76 + 0.42 * topGlow);
    float facet = mix(0.45, 1.32, vShade);
    vec3 col = mix(rock, snowCol, snowMask) * facet;

    // 极光映在雪面与山脊
    float auroraWave = 0.5 + 0.5 * sin(uTime * 0.25 + ang * 3.0);
    vec3 auroraTint = mix(uAuroraA, uAuroraB, auroraWave);
    col += auroraTint * snowMask * (0.12 + 0.2 * topGlow);
    col += auroraTint * 0.12 * (1.0 - snowMask) * smoothstep(0.0, uMaxHeight, y);

    // 烟花映亮雪山
    col += uFlashColor * uFlash * (0.18 + 0.82 * snowMask);

    // 山脚压暗，与湖面衔接
    col *= mix(0.5, 1.0, smoothstep(0.0, 3.2, y));
    gl_FragColor = vec4(col, 1.0);
  }
`;

const lightVertex = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uSize;
  attribute float aSize;
  attribute float aPhase;
  varying float vTwinkle;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    vTwinkle = 0.7 + 0.3 * sin(uTime * 1.6 + aPhase * 6.2831 * 2.0);
    gl_PointSize = uSize * aSize * uPixelRatio * vTwinkle / max(0.1, -mv.z);
  }
`;

const lightFragment = /* glsl */ `
  uniform vec3 uColor;
  varying float vTwinkle;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float glow = pow(1.0 - smoothstep(0.0, 0.5, d), 2.0);
    gl_FragColor = vec4(uColor * glow * vTwinkle, glow * vTwinkle);
  }
`;

/**
 * 环湖雪山：低多边形山脊条带 + 雪线渐变 + 极光染色 + 烟花闪光，山脚点缀暖光灯火
 */
export class Mountains {
  constructor(scene, { seed = 2027, radius = 82, segments = 300, minHeight = 2.4, maxHeight = 15 } = {}) {
    this.layout = generateMountainRing({ seed, radius, segments, minHeight, maxHeight });
    const { baseY, xs, zs, heights } = this.layout;

    const positions = new Float32Array((segments + 1) * 2 * 3);
    const shades = new Float32Array((segments + 1) * 2);
    for (let i = 0; i <= segments; i++) {
      const prev = (i - 1 + segments) % segments;
      const next = (i + 1) % segments;
      const dH = heights[next] - heights[prev];
      const shade = Math.min(0.95, Math.max(0.05, 0.5 - dH / 3.0));
      const top = i * 6;
      positions[top] = xs[i];
      positions[top + 1] = heights[i];
      positions[top + 2] = zs[i];
      positions[top + 3] = xs[i];
      positions[top + 4] = baseY;
      positions[top + 5] = zs[i];
      shades[i * 2] = shade;
      shades[i * 2 + 1] = shade;
    }
    const indices = [];
    for (let i = 0; i < segments; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aShade', new THREE.BufferAttribute(shades, 1));
    geometry.setIndex(indices);
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 8, 0), radius + 30);

    this.uniforms = {
      uRock: { value: new THREE.Vector3(0.035, 0.05, 0.085) },
      uRockDeep: { value: new THREE.Vector3(0.012, 0.016, 0.03) },
      uSnow: { value: new THREE.Vector3(0.12, 0.16, 0.24) },
      uAuroraA: { value: new THREE.Vector3(0.06, 0.32, 0.24) },
      uAuroraB: { value: new THREE.Vector3(0.2, 0.16, 0.12) },
      uTime: { value: 0 },
      uMaxHeight: { value: maxHeight },
      uSnowLine: { value: minHeight + (maxHeight - minHeight) * 0.42 },
      uFlashColor: { value: new THREE.Vector3(1, 0.8, 0.5) },
      uFlash: { value: 0 },
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader,
      fragmentShader,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.frustumCulled = false;
    this.geometry = geometry;
    scene.add(this.mesh);

    // 山脚暖光灯火
    this.lights = generateFootLights({ radius: radius - 4 });
    const lPos = new Float32Array(this.lights.length * 3);
    const lSize = new Float32Array(this.lights.length);
    const lPhase = new Float32Array(this.lights.length);
    this.lights.forEach((l, i) => {
      lPos[i * 3] = l.x;
      lPos[i * 3 + 1] = l.y;
      lPos[i * 3 + 2] = l.z;
      lSize[i] = l.size;
      lPhase[i] = l.phase;
    });
    const lightGeo = new THREE.BufferGeometry();
    lightGeo.setAttribute('position', new THREE.BufferAttribute(lPos, 3));
    lightGeo.setAttribute('aSize', new THREE.BufferAttribute(lSize, 1));
    lightGeo.setAttribute('aPhase', new THREE.BufferAttribute(lPhase, 1));
    this.lightUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uSize: { value: 300 },
      uColor: { value: new THREE.Vector3(1.8, 1.05, 0.42) },
    };
    this.lightPoints = new THREE.Points(
      lightGeo,
      new THREE.ShaderMaterial({
        uniforms: this.lightUniforms,
        vertexShader: lightVertex,
        fragmentShader: lightFragment,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.lightPoints.frustumCulled = false;
    scene.add(this.lightPoints);
  }

  setTheme(theme) {
    const u = this.uniforms;
    const p = theme.palette;
    u.uRockDeep.value.set(theme.skyBottom[0] * 1.4 + 0.008, theme.skyBottom[1] * 1.4 + 0.01, theme.skyBottom[2] * 1.4 + 0.02);
    u.uRock.value.set(theme.skyBottom[0] * 1.0 + p[1][0] * 0.03 + 0.02, theme.skyBottom[1] * 1.0 + p[1][1] * 0.03 + 0.03, theme.skyBottom[2] * 1.0 + p[1][2] * 0.04 + 0.05);
    u.uSnow.value.set(0.115 + p[0][0] * 0.008, 0.155 + p[0][1] * 0.008, 0.235 + p[0][2] * 0.008);
    u.uAuroraA.value.set(...theme.auroraA).multiplyScalar(1.15);
    u.uAuroraB.value.set(...theme.auroraB).multiplyScalar(1.15);
    this.lightUniforms.uColor.value.set(1.8, 1.05 + p[2][1] * 0.05, 0.42);
  }

  setPixelRatio(pr) {
    this.lightUniforms.uPixelRatio.value = pr;
  }

  /** 烟花爆炸时把雪山染成烟花主色，强度约 0.6 秒衰减回 0 */
  flash(color, strength = 1) {
    const c = color || [1.6, 1.2, 0.6];
    this.uniforms.uFlashColor.value.set(c[0], c[1], c[2]);
    this.uniforms.uFlash.value = Math.max(this.uniforms.uFlash.value, strength);
  }

  update(dt, time) {
    this.uniforms.uTime.value = time;
    this.lightUniforms.uTime.value = time;
    const f = this.uniforms.uFlash;
    if (f.value > 0.001) {
      f.value *= Math.exp(-dt * 4.6);
      if (f.value < 0.001) f.value = 0;
    }
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
    this.lightPoints.geometry.dispose();
    this.lightPoints.material.dispose();
  }
}
