import * as THREE from 'three';
import waterMaskUrl from '../assets/aurora-water-mask.png';

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform sampler2D uMask;
  uniform float uTime;
  uniform float uYaw;
  uniform float uHfov;
  uniform float uPhotoAngle;
  uniform float uZoom;
  uniform float uImageAspect;
  uniform float uScreenAspect;
  uniform float uShiftY;
  uniform float uSkySpan;   // 映射到水面倒影里的天空高度范围（屏幕比例）
  uniform float uStrength;
  varying vec2 vUv;

  void main() {
    // 与背景全景同一套坐标：照片水平坐标 px、垂直坐标 stY（0 底部 → 1 顶部）
    float scaleY = uScreenAspect > uImageAspect ? uImageAspect / uScreenAspect : 1.0;
    float stY = (vUv.y - 0.5) * scaleY * 0.94 / uZoom + 0.5 + uShiftY;
    float az = uYaw + (vUv.x - 0.5) * uHfov / uZoom;
    float pt = az / uPhotoAngle + 0.5;
    float px = 1.0 - abs(mod(pt, 2.0) - 1.0);

    // 水波：横向轻微晃动，让倒影边缘也跟着闪动
    float wob = sin(vUv.y * 90.0 - uTime * 1.8) * 0.0022 + sin(vUv.y * 37.0 + uTime * 1.1) * 0.0022;
    // 水面蒙版（aurora-water-mask.png，与照片同坐标）：只在照片的湖面水体上显示倒影
    float water = texture2D(uMask, clamp(vec2(px + wob, stY), 0.001, 0.999)).r;
    if (water < 0.01) discard;

    // 水带内：t = 0 远岸（映靠近地平线的天空），t = 1 近岸（映更高处的天空）
    float t = clamp((0.185 - stY) / (0.185 - 0.06), 0.0, 1.0);
    float shoreY = (0.185 - 0.5 - uShiftY) * uZoom / (0.94 * scaleY) + 0.5;
    float srcY = shoreY + t * uSkySpan + sin(vUv.x * 28.0 + uTime * 1.3) * 0.003;
    vec2 uv = vec2(vUv.x + wob * 1.5, srcY);

    // 纵向 / 横向多采样模糊，模拟水面扩散
    vec3 col = vec3(0.0);
    col += texture2D(uMap, clamp(uv + vec2(0.0, 0.012), 0.0, 1.0)).rgb * 0.35;
    col += texture2D(uMap, clamp(uv, 0.0, 1.0)).rgb * 0.5;
    col += texture2D(uMap, clamp(uv - vec2(0.0, 0.012), 0.0, 1.0)).rgb * 0.35;
    col += texture2D(uMap, clamp(uv + vec2(0.006, 0.0), 0.0, 1.0)).rgb * 0.25;
    col += texture2D(uMap, clamp(uv - vec2(0.006, 0.0), 0.0, 1.0)).rgb * 0.25;

    float fade = smoothstep(0.0, 0.1, t) * (1.0 - smoothstep(0.85, 1.0, t));
    col *= water * fade * uStrength;
    gl_FragColor = vec4(col, 1.0);
  }
`;

/**
 * 烟花湖面倒影：每帧把烟花（只渲染 layer 1）画到离屏 HDR 纹理，
 * 再在全屏叠加层里按照片湖面蒙版（aurora-water-mask.png）把纹理纵向翻转压进水面，
 * 加水波晃动与模糊后叠加回主画面。
 */
export class FireworksReflection {
  constructor(scene, { pixelRatio = 1 } = {}) {
    this.target = new THREE.WebGLRenderTarget(256, 256, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    });
    const mask = new THREE.TextureLoader().load(waterMaskUrl);
    mask.minFilter = THREE.LinearFilter;
    mask.magFilter = THREE.LinearFilter;
    mask.generateMipmaps = false;
    mask.wrapS = THREE.ClampToEdgeWrapping;
    mask.wrapT = THREE.ClampToEdgeWrapping;
    this.mask = mask;

    this.uniforms = {
      uMap: { value: this.target.texture },
      uMask: { value: mask },
      uTime: { value: 0 },
      uYaw: { value: 0 },
      uHfov: { value: 1 },
      uPhotoAngle: { value: 1.2 },
      uZoom: { value: 1 },
      uImageAspect: { value: 16 / 9 },
      uScreenAspect: { value: 1 },
      uShiftY: { value: 0 },
      uSkySpan: { value: 0.8 },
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

  /** 复用背景全景的视角参数，让水体蒙版和照片严格对齐 */
  updateView(bgUniforms, yaw = 0, pitch = 0.12) {
    const u = this.uniforms;
    u.uYaw.value = yaw;
    u.uHfov.value = bgUniforms.uHfov.value;
    u.uPhotoAngle.value = bgUniforms.uPhotoAngle.value;
    u.uZoom.value = bgUniforms.uZoom.value;
    u.uImageAspect.value = bgUniforms.uImageAspect.value;
    u.uScreenAspect.value = bgUniforms.uScreenAspect.value;
    u.uShiftY.value = -(pitch - 0.12) * 0.05;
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
    this.mask.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
