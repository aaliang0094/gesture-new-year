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
  uniform float uImageAspect;
  uniform float uScreenAspect;
  uniform vec2 uShift;
  uniform float uExposure;
  uniform float uSaturation;
  varying vec2 vUv;

  void main() {
    // cover 适配：按屏幕比例裁切，保持照片比例不变形
    vec2 scale = uScreenAspect > uImageAspect
      ? vec2(1.0, uImageAspect / uScreenAspect)
      : vec2(uScreenAspect / uImageAspect, 1.0);
    // 轻微放大留出视差余量，相机小幅移动时不露边
    vec2 st = (vUv - 0.5) * scale * 0.94 + 0.5 + uShift;
    st = clamp(st, 0.001, 0.999);
    vec3 col = texture2D(uMap, st).rgb;
    // 场景经过 ACES 色调映射：这里先补偿曝光与饱和度，保持照片原本观感
    float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(vec3(l), col, uSaturation);
    col *= uExposure;
    gl_FragColor = vec4(col, 1.0);
  }
`;

/**
 * 照片背景：整屏铺满一张实拍极光照片（cover 适配），
 * 相机小幅转动时做一点反向偏移形成 2.5D 视差。
 */
export class PhotoBackground {
  constructor(scene, url, { exposure = 0.6, saturation = 0.95 } = {}) {
    this.uniforms = {
      uMap: { value: null },
      uImageAspect: { value: 16 / 9 },
      uScreenAspect: { value: 1 },
      uShift: { value: new THREE.Vector2(0, 0) },
      uExposure: { value: exposure },
      uSaturation: { value: saturation },
    };
    const texture = new THREE.TextureLoader().load(url, (tex) => {
      this.uniforms.uImageAspect.value = tex.image.width / tex.image.height;
    });
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    this.texture = texture;
    this.uniforms.uMap.value = texture;

    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader,
        fragmentShader,
        depthTest: false,
        depthWrite: false,
      })
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
    scene.add(this.mesh);
  }

  setViewport(width, height) {
    this.uniforms.uScreenAspect.value = Math.max(0.01, width / Math.max(1, height));
  }

  /** 相机 yaw / pitch 小幅变化时，背景向相反方向轻移，形成视差 */
  setParallax(yaw = 0, pitch = 0.12) {
    this.uniforms.uShift.value.set(-yaw * 0.06, -(pitch - 0.12) * 0.05);
  }

  dispose() {
    this.texture.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
