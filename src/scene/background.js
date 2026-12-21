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
  uniform float uTime;
  uniform float uYaw;
  uniform float uHfov;
  uniform float uPhotoAngle;
  uniform float uZoom;
  uniform vec3 uThemeSky;
  uniform vec3 uThemeA;
  uniform vec3 uThemeB;
  uniform float uThemeMix;
  varying vec2 vUv;

  const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    // 圆柱全景映射：相机在湖面中心原地转向，背景按视角水平平移；
    // 照片左右镜像平铺，绕一圈 360° 无缝衔接。垂直方向保持 cover 比例。
    float scaleY = uScreenAspect > uImageAspect ? uImageAspect / uScreenAspect : 1.0;
    // uZoom 跟随相机推拉（滚轮 / 双指缩放）：放大时背景同步放大，缩小时同步缩小
    float az = uYaw + (vUv.x - 0.5) * uHfov / uZoom;
    float t = az / uPhotoAngle + 0.5;
    float px = 1.0 - abs(mod(t, 2.0) - 1.0);
    vec2 base = vec2(px, (vUv.y - 0.5) * scaleY * 0.94 / uZoom + 0.5) + uShift;

    float skyMask = smoothstep(0.3, 0.6, vUv.y);

    // 动态：极光区域轻微流动扭曲，树 / 村庄 / 湖面保持静止
    vec2 st = base;
    st.x += sin(vUv.y * 11.0 + uTime * 0.45 + vUv.x * 3.0) * 0.004 * skyMask;
    st.y += sin(vUv.x * 9.0 - uTime * 0.3 + vUv.y * 5.0) * 0.0022 * skyMask;

    vec3 col = texture2D(uMap, st).rgb;

    float L = dot(col, LUMA);
    float mx = max(col.r, max(col.g, col.b));
    float mn = min(col.r, min(col.g, col.b));
    float sat = (mx - mn) / max(mx, 0.001);

    // 主题着色：暗部 → 主题夜空色，亮部 → 主题极光色（低处 A、高处 B）
    // 按照片亮度归一化保留明暗结构；暖色灯光保持原样，雪等低饱和区域只轻微染色
    vec3 aurora = mix(uThemeA, uThemeB, smoothstep(0.35, 0.85, vUv.y));
    vec3 themed = mix(uThemeSky, aurora, smoothstep(0.07, 0.42, L));
    themed *= L / max(dot(themed, LUMA), 0.015);
    float warm = smoothstep(0.02, 0.12, col.r - col.g);
    float k = uThemeMix * clamp(0.3 + sat * 1.3, 0.0, 1.0) * (1.0 - warm * 0.85);
    col = mix(col, themed, clamp(k, 0.0, 1.0));

    // 动态：沿全景坐标漂移的竖直光柱叠加在天空，让极光流动、明暗呼吸（随视角一起转动）
    float n1 = noise2(vec2(t * 9.0 + uTime * 0.16, vUv.y * 2.4 + uTime * 0.05));
    float n2 = noise2(vec2(t * 20.0 - uTime * 0.24, vUv.y * 3.3 + 3.7));
    float rays = smoothstep(0.42, 0.85, n1 * 0.62 + n2 * 0.38);
    float band = smoothstep(0.32, 0.55, vUv.y) * smoothstep(1.0, 0.66, vUv.y);
    vec3 glow = mix(uThemeA, uThemeB, smoothstep(0.45, 0.95, vUv.y));
    col += glow * rays * band * (0.12 + 0.22 * L) * (0.55 + 0.45 * uThemeMix);

    // 动态：天空里缓慢闪烁的星点（固定在全景坐标上，随视角转动）
    vec2 sg = vec2(t * 16.0, vUv.y * 10.0);
    vec2 cell = floor(sg);
    float h = hash21(cell);
    float tw = step(0.88, h) * (0.5 + 0.5 * sin(uTime * (1.2 + h * 2.6) + h * 40.0));
    float spark = tw * smoothstep(0.1, 0.0, length(fract(sg) - 0.5));
    col += vec3(0.85, 0.92, 1.0) * spark * band * 0.5;

    // 场景经过 ACES 色调映射：这里先补偿曝光与饱和度，保持照片原本观感
    float l2 = dot(col, LUMA);
    col = mix(vec3(l2), col, uSaturation);
    col *= uExposure;
    gl_FragColor = vec4(col, 1.0);
  }
`;

/**
 * 照片背景：把实拍极光照片映射成绕湖面中心 360° 的圆柱全景（左右镜像平铺无缝衔接），
 * 相机在湖面中心自动环绕时背景随之旋转；随主题着色（暗部 → 主题夜空色、亮部 → 主题极光色），
 * 极光区域带流动扭曲、漂移光柱与闪烁星点。
 */
export class PhotoBackground {
  constructor(scene, url, { exposure = 0.15, dayExposure = 0.45, saturation = 0.95 } = {}) {
    this.nightExposure = exposure;
    this.dayExposure = dayExposure;
    this.daylight = false;
    this.uniforms = {
      uMap: { value: null },
      uImageAspect: { value: 16 / 9 },
      uScreenAspect: { value: 1 },
      uShift: { value: new THREE.Vector2(0, 0) },
      uExposure: { value: exposure },
      uSaturation: { value: saturation },
      uTime: { value: 0 },
      uYaw: { value: 0 },
      uHfov: { value: 1 },
      uPhotoAngle: { value: 1.2 },
      uZoom: { value: 1 },
      uThemeSky: { value: new THREE.Vector3(0.003, 0.01, 0.045) },
      uThemeA: { value: new THREE.Vector3(0.07, 0.85, 0.2) },
      uThemeB: { value: new THREE.Vector3(0.07, 0.42, 0.28) },
      uThemeMix: { value: 0.35 },
    };
    const texture = new THREE.TextureLoader().load(url, (tex) => {
      this.uniforms.uImageAspect.value = tex.image.width / tex.image.height;
    });
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    // 缩小时垂直方向会略微超出照片，用镜像平铺无缝衔接
    texture.wrapS = THREE.MirroredRepeatWrapping;
    texture.wrapT = THREE.MirroredRepeatWrapping;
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

  /** 相机 yaw 驱动全景水平旋转；pitch 变化时背景轻微上下偏移；zoom 跟随相机推拉同步缩放 */
  updateView(camera, yaw = 0, pitch = 0.12, zoom = 1) {
    const u = this.uniforms;
    const tanV = Math.tan((camera.fov * Math.PI) / 360);
    const aspect = u.uScreenAspect.value;
    const hfov = 2 * Math.atan(tanV * aspect);
    // 照片在屏幕上保持 cover 比例时所占的水平视角宽度；全景每 2 倍该角度镜像重复一次
    const photoAngle = Math.max(hfov, 2 * Math.atan(tanV * u.uImageAspect.value));
    u.uYaw.value = yaw;
    u.uHfov.value = hfov;
    u.uPhotoAngle.value = photoAngle;
    u.uZoom.value = Math.max(0.5, Math.min(2, zoom));
    u.uShift.value.set(0, -(pitch - 0.12) * 0.05);
  }

  /** 白天 / 黑夜：平滑过渡背景曝光（黑夜更暗，突出极光与粒子） */
  setDaylight(on) {
    this.daylight = Boolean(on);
  }

  setTime(time, dt = 0) {
    this.uniforms.uTime.value = time;
    const target = this.daylight ? this.dayExposure : this.nightExposure;
    const cur = this.uniforms.uExposure.value;
    const k = dt > 0 ? 1 - Math.exp(-dt * 4) : 1;
    this.uniforms.uExposure.value = cur + (target - cur) * k;
  }

  /** 背景随主题变色：暗部取主题夜空色，亮部取主题极光色，bgMix 控制与原照片的混合比例 */
  setTheme(theme) {
    const u = this.uniforms;
    if (theme.skyTop) u.uThemeSky.value.set(...theme.skyTop);
    if (theme.auroraA) u.uThemeA.value.set(...theme.auroraA);
    if (theme.auroraB) u.uThemeB.value.set(...theme.auroraB);
    u.uThemeMix.value = theme.bgMix ?? 0.5;
  }

  dispose() {
    this.texture.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
