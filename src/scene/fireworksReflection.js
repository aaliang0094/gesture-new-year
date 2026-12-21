import * as THREE from 'three';

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTime;
  uniform float uYaw;
  uniform float uHfov;
  uniform float uPhotoAngle;
  uniform float uHorizon;   // 水面远岸（水带上边缘）在屏幕上的 vUv.y
  uniform float uBand;      // 水带在屏幕上的高度（vUv.y 范围）
  uniform float uSkySpan;   // 映射到水面倒影里的天空高度范围
  uniform float uStrength;
  varying vec2 vUv;

  void main() {
    // 水带内：t = 0 远岸（映靠近地平线的天空），t = 1 近岸（映更高处的天空）
    float t = (uHorizon - vUv.y) / max(uBand, 1e-4);
    if (t < 0.0 || t > 1.0) discard;

    // 与背景全景同一套坐标：只在照片的湖面区域显示倒影
    float az = uYaw + (vUv.x - 0.5) * uHfov;
    float pt = az / uPhotoAngle + 0.5;
    float px = 1.0 - abs(mod(pt, 2.0) - 1.0);
    float waterX = smoothstep(0.32, 0.42, px) * (1.0 - smoothstep(0.95, 1.0, px));

    // 水波：横向轻微晃动 + 纵向多采样模糊
    float wob = sin(vUv.y * 90.0 - uTime * 1.8) * 0.0035 + sin(vUv.y * 37.0 + uTime * 1.1) * 0.004;
    float srcY = uHorizon + t * uSkySpan + sin(vUv.x * 28.0 + uTime * 1.3) * 0.003;
    vec2 uv = vec2(vUv.x + wob, srcY);
    vec3 col = vec3(0.0);
    col += texture2D(uMap, clamp(uv + vec2(0.0, 0.012), 0.0, 1.0)).rgb * 0.35;
    col += texture2D(uMap, clamp(uv, 0.0, 1.0)).rgb * 0.5;
    col += texture2D(uMap, clamp(uv - vec2(0.0, 0.012), 0.0, 1.0)).rgb * 0.35;
    col += texture2D(uMap, clamp(uv + vec2(0.006, 0.0), 0.0, 1.0)).rgb * 0.25;
    col += texture2D(uMap, clamp(uv - vec2(0.006, 0.0), 0.0, 1.0)).rgb * 0.25;

    float fade = smoothstep(0.0, 0.14, t) * (1.0 - smoothstep(0.8, 1.0, t));
    col *= waterX * fade * uStrength;
    gl_FragColor = vec4(col, 1.0);
  }
`;

/**
 * 烟花湖面倒影：每帧把烟花（只渲染 layer 1）画到离屏 HDR 纹理，
 * 再在全屏叠加层里把纹理纵向翻转压进照片的湖面水带，加水波晃动与模糊后叠加回主画面。
 */
export class FireworksReflection {
  constructor(scene, { pixelRatio = 1 } = {}) {
    this.target = new THREE.WebGLRenderTarget(256, 256, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    });
    this.uniforms = {
      uMap: { value: this.target.texture },
      uTime: { value: 0 },
      uYaw: { value: 0 },
      uHfov: { value: 1 },
      uPhotoAngle: { value: 1.2 },
      uHorizon: { value: 0.16 },
      uBand: { value: 0.12 },
      uSkySpan: { value: 0.5 },
      uStrength: { value: 0.9 },
    };
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader,
        fragmentShader,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -500;
    scene.add(this.mesh);
    this._prevColor = new THREE.Color();
    this.setViewport(1280, 720, pixelRatio);
  }

  setViewport(width, height, pixelRatio = 1) {
    const w = Math.max(64, Math.round(width * pixelRatio * 0.5));
    const h = Math.max(64, Math.round(height * pixelRatio * 0.5));
    this.target.setSize(w, h);
  }

  /** 复用背景全景的视角参数，换算照片里湖面水带在屏幕上的位置 */
  updateView(bgUniforms, yaw = 0, pitch = 0.12) {
    const u = this.uniforms;
    const imageAspect = bgUniforms.uImageAspect.value;
    const screenAspect = bgUniforms.uScreenAspect.value;
    const scaleY = screenAspect > imageAspect ? imageAspect / screenAspect : 1;
    const shiftY = -(pitch - 0.12) * 0.05;
    const toScreenY = (stY) => (stY - 0.5 - shiftY) / (0.94 * scaleY) + 0.5;
    // 照片里湖面水带的位置（照片坐标 v）：远岸 ~0.185，近岸雪堆 ~0.065
    const top = toScreenY(0.185);
    const bottom = toScreenY(0.065);
    u.uYaw.value = yaw;
    u.uHfov.value = bgUniforms.uHfov.value;
    u.uPhotoAngle.value = bgUniforms.uPhotoAngle.value;
    u.uHorizon.value = top;
    u.uBand.value = Math.max(0.01, top - bottom);
  }

  /** 只把烟花层渲染到离屏纹理（不参与色调映射，保持线性 HDR） */
  render(renderer, scene, camera) {
    const prevTarget = renderer.getRenderTarget();
    const prevLayers = camera.layers.mask;
    renderer.getClearColor(this._prevColor);
    const prevAlpha = renderer.getClearAlpha();

    camera.layers.set(1);
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(prevTarget);
    camera.layers.mask = prevLayers;
    renderer.setClearColor(this._prevColor, prevAlpha);
  }

  setTime(time) {
    this.uniforms.uTime.value = time;
  }

  dispose() {
    this.target.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
