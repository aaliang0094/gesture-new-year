# 设计开发文档 · 第二阶段互动效果（湖面喷泉 / 烟花音阶 + 音乐踩点 / 压轴烟花瀑布）

> 状态：设计与开发契约（2026-12-22）
>
> 范围：E1 湖面烟花喷泉、E2 烟花音阶 + 音乐踩点、E3 跨年压轴烟花瀑布。
> 延续现有约束：不弹窗、不遮挡画面、点击即触发、纯静态无后端、无第三方素材、中文注释与界面文案。

---

## 1. 共同约定与分工

- Vite + 原生 ES Module（JSDoc）+ Three.js + Web Audio；纯逻辑抽成不依赖 DOM / three 的函数放 `tests/*.test.mjs`。
- 本地测试：`node --test tests/<name>.test.mjs`；全量 `npm test`；构建 `npm run build`。
- **Phase 1 三个子 agent 并行**，只允许新建下表中的文件，不得修改任何已有文件、不得执行 `npm run build`、不得 git 提交：

| 子任务 | Agent | 新增文件 |
|---|---|---|
| E1 湖面点击判定 | Agent E1 | `src/scene/lakePick.js`、`tests/lakepick.test.mjs` |
| E2 烟花音阶与踩点 | Agent E2 | `src/audio/rhythm.js`、`tests/rhythm.test.mjs` |
| E3 压轴烟花瀑布 | Agent E3 | `src/scene/waterfallConfig.js`、`tests/waterfall.test.mjs` |

- **Phase 2 主程集成**（共享文件）：`src/scene/fireworks.js`（`launchFountain` / `launchWaterfall` 发射器）、`src/audio/soundEngine.js`（`playNote` / `playFountain` / `playWaterfall` / `onBeat`）、`src/scene/newYearShow.js`（压轴加瀑布）、`src/main.js`（湖面点击分流、音阶、踩点、涟漪与音效接线）、`tests/smoke.test.mjs`、`docs/DESIGN.md`、`README.md`。
- **Phase 3**：独立审查 agent 复核 + 主程浏览器实测（Playwright + `window.__newyear`）。

### 1.1 现有背景映射（必须保持一致）

`PhotoBackground` 片元着色器与 `FireworksReflection` 共用同一套照片坐标（`vUv.x` 左 0 → 右 1，`vUv.y` 底 0 → 顶 1）：

```glsl
scaleY = screenAspect > imageAspect ? imageAspect / screenAspect : 1.0;
az  = yaw + (vUv.x - 0.5) * hfov / zoom;
t   = az / photoAngle + 0.5;
px  = 1.0 - abs(mod(t, 2.0) - 1.0);
stY = (vUv.y - 0.5) * scaleY * 0.94 / zoom + 0.5 + shiftY;
```

- `px` 水平镜像平铺坐标（0..1），`stY` 垂直照片坐标（0 底 → 1 顶）。
- 湖面水体范围由 `src/assets/aurora-water-mask.png`（400×227，白色 = 水体，红色通道）给出，着色器采样 `texture2D(uMask, vec2(px + wob, stY)).r`；蒙版实测水体范围约 `stY ∈ [0.02, 0.18]`（倒影渐隐带约 `0.06..0.185`）。
- 纹理加载默认 `flipY = true`，因此 `stY = 0` 对应图像**底边**，CPU 侧换算为 `imageY = (1 - stY) * (height - 1)`。
- 背景 uniform 名称：`uYaw`、`uHfov`、`uPhotoAngle`、`uZoom`、`uImageAspect`、`uScreenAspect`、`uShift`（`THREE.Vector2`，`y = -(pitch - 0.12) * 0.05`）。

---

## 2. E1 湖面烟花喷泉

### 2.1 玩法

- 短按点击**照片湖面区域**（蒙版判定为水体）→ 在该湖面位置触发一柱金色喷泉烟花：
  - 从水面向上喷出金色光丝与水花状火花，约 1.9 秒内持续喷射后回落淡出；
  - 湖面同步荡开多圈涟漪（`ripples.spawn`，主程定时 0 / 0.45 / 0.9s 各一次），播放喷泉音效 `sound.playFountain()`；
  - 粒子走现有 `Fireworks` 粒子池（layer 1），自动进入照片湖面倒影。
- 点击天空 / 非水体区域：仍为普通烟花（并触发 E2 音阶）。
- 长按蓄力松手：仍朝天空舞台发射（不触发喷泉）。
- 同时最多 4 处喷泉，超出时移除最旧的一处再新建。

### 2.2 `src/scene/lakePick.js`（Agent E1）

纯函数 + 轻量类，不依赖 three（只 import 无或 `three` 亦不需要）：

```js
/** 湖面水带回退范围与蒙版阈值 */
export const WATER_BAND = Object.freeze({ min: 0.02, max: 0.18, threshold: 0.35 });

/**
 * 屏幕 UV → 照片全景坐标，与 background / reflection 着色器逐项一致
 * @param {number} vUvX 0 左 → 1 右
 * @param {number} vUvY 0 底 → 1 顶
 * @param {{ yaw?: number, hfov?: number, photoAngle?: number, zoom?: number,
 *           imageAspect?: number, screenAspect?: number, shiftY?: number }} [view]
 * @returns {{ px: number, stY: number }} px、stY 均在 0..1（极端输入夹取）
 */
export function screenToPhoto(vUvX, vUvY, view = {});

/**
 * 从背景 uniform 对象读取视图参数（容错：缺失 / 非有限数回退默认值）
 * @param {object} bgUniforms PhotoBackground.uniforms
 */
export function readBackgroundView(bgUniforms);

/**
 * 采样水体蒙版：mask = { data: Uint8ClampedArray|Uint8Array, width, height }
 * @returns {number} 0..1（红色通道 / 255；无有效蒙版返回 0）
 */
export function waterAt(mask, px, stY);

/**
 * 点击射线与湖面平面 y=0 求交（纯函数）
 * @param {{x:number,y:number,z:number}} origin
 * @param {{x:number,y:number,z:number}} dir 任意长度方向向量
 * @param {{ maxRadius?: number }} [options] 超出半径时把 x/z 等比夹到半径内（默认 34）
 * @returns {{x:number,y:0,z:number} | null} 射线不向下 / 交点过近 / 非法输入 → null
 */
export function waterPointFromRay(origin, dir, options = {});

/**
 * 湖面点击判定器：加载 aurora-water-mask.png 到离屏 canvas 缓存像素；无 DOM 环境安全构造（ready 恒为 false）
 */
export class LakePicker {
  constructor(maskUrl, { threshold = WATER_BAND.threshold } = {});
  get ready(); // 蒙版是否已加载完成
  /**
   * @param {number} clientX
   * @param {number} clientY
   * @param {{ left: number, top: number, width: number, height: number }} rect 画布视口矩形
   * @param {object} bgUniforms PhotoBackground.uniforms
   * @returns {{ px: number, stY: number } | null} 命中湖面返回照片坐标，否则 null
   */
  pick(clientX, clientY, rect, bgUniforms);
  dispose();
}
```

行为细节：

- `pick`：`vUvX = (clientX - rect.left) / rect.width`，`vUvY = 1 - (clientY - rect.top) / rect.height` → `screenToPhoto`。
  - 蒙版已就绪：`waterAt(mask, px, stY) >= threshold` 返回 photo，否则 `null`；
  - 蒙版未就绪：回退 `stY ∈ [WATER_BAND.min, WATER_BAND.max]` 即视为湖面，否则 `null`；
  - `rect` 缺失或宽高非正 → `null`。
- 构造器仅在 `typeof document !== 'undefined' && typeof Image !== 'undefined' && maskUrl` 时创建 `Image` 加载；`onload` 内用 `document.createElement('canvas')` 绘制并 `getImageData` 存入 `this.mask`；`onerror` / 异常保持 `mask = null, ready = false`，不抛错。
- `screenToPhoto` 默认值：`yaw 0, hfov 1.2, photoAngle 1.2, zoom 1, imageAspect 16/9, screenAspect 1.6, shiftY 0`；`zoom` 下限保护 `0.1`，`photoAngle` 下限 `1e-4`；`px = 1 - abs(mod(t, 2) - 1)` 对负数 `t` 也要正确（JS `%` 负数处理）。
- `readBackgroundView` 从 `bgUniforms.uYaw.value` 等读取；`shiftY` 读 `bgUniforms.uShift?.value?.y ?? 0`；非有限数回退默认。
- 所有函数对 `NaN` / `undefined` / 越界输入稳健。

### 2.3 `tests/lakepick.test.mjs`

- `screenToPhoto`：中心 (0.5, 0.5) → px 0.5、stY 0.5；水平镜像：按公式精确断言不同 t 对应的 px；`px`、`stY` 始终在 0..1；`zoom` 变化时偏移按 1/zoom 收缩（背景同步放大）；`shiftY` 平移 stY；`screenAspect > imageAspect` 生效 `scaleY = imageAspect / screenAspect`，竖屏 `screenAspect < imageAspect` 时 `scaleY = 1`；非法 view 用默认值。
- `readBackgroundView`：标准 uniform 读取正确；空对象 / 缺字段 / NaN 回退默认值。
- `waterAt`：构造 4×4 假蒙版（归一化灰度值），验证 `stY = 0` 取到底行、`stY = 1` 取到顶行、`px` 边界夹取、无效 mask 返回 0。
- `waterPointFromRay`：已知交点（origin (0, 8, 10)、dir (0, -0.5, -1) → t=16 → x=0, z=-6）；向上射线 / 水平射线 → null；交点太近 → null；超出 `maxRadius` 等比夹取；非法参数不抛错。
- `LakePicker`：无 DOM 环境构造不抛错且 `ready === false`；用回退水带 `pick`：构造 fake rect 与 bgUniforms，使 vUvY 落在水带内返回 `{px, stY}`、落在高空返回 null；`rect` 非法返回 null；`dispose` 安全。
- 静态回归：源码含 `screenToPhoto`、`waterAt`、`waterPointFromRay`、`LakePicker`、`WATER_BAND`。

### 2.4 主程集成点（参考）

- `fireworks.js`：新增 `this.fountains = []` 与 `launchFountain(target, options)`；`update(dt)` 中按 90 粒/秒持续 `_spawn` 金色喷泉粒子（约七成为上喷水柱初速 7.6–10.3，其余为低速扇形水花 4.6–7.0；重力 -7.5、阻力 0.9、寿命 1.6–2.4s、拖尾 1.35–1.65），并偶尔喷出大颗亮滴；超过 4 处移除最旧；全部走现有粒子池 layer 1（自动倒影）。花型颜色取当前主题 `palette[2]`（暖金）、`star`、`palette[0]`。
- `soundEngine.js`：新增 `playFountain()`（上升水花噪声 + 数个清亮点）。
- `main.js`：
  - `import waterMaskUrl from './assets/aurora-water-mask.png'`，`const lakePicker = new LakePicker(waterMaskUrl)`；
  - `handleClick`：先判定流星；再 `lakePicker.pick(clientX, clientY, rect, background.uniforms)`，命中则射线求交 `waterPointFromRay(raycaster.ray.origin, raycaster.ray.direction)` → `fireworks.launchFountain(point)` + 3 次 `ripples.spawn(point, …)` 定时 + `sound.playFountain()`；未命中走天空烟花（E2 音阶）。
  - `window.__newyear` 暴露 `lakePicker`、`fireworks`（已有）。

---

## 3. E2 烟花音阶 + 音乐踩点

### 3.1 玩法

- **烟花音阶**：点击天空（或长按蓄力松手）发射烟花时，按点击位置的屏幕高度触发一个八音盒音高：越靠上音越高，越靠下音越低；音阶取 F 大调五声音阶（与背景音乐《Auld Lang Syne》同调：F G A C D），共 10 个音、覆盖约一个半八度。爆炸声照常延迟播放，音阶音即时响起（音量适中，不盖过爆炸）。
- **音乐踩点**：背景音乐开启时，烟花随节拍自动发射（不暂停音乐）：
  - 每小节第 1 拍（`beatInBar === 0`）：重拍 → 节奏型烟花，左侧；
  - 每小节第 3 拍（`beatInBar === 2`）：次强拍 → 轻量花型烟花，左右交替；
  - 其他拍不发射；跨年演出播放期间（`showState !== 'idle'`）或页面隐藏时不踩点；
  - 音乐开启期间暂停原有随机氛围烟花，避免杂乱；音乐关闭后恢复随机氛围烟花。

### 3.2 `src/audio/rhythm.js`（Agent E2，纯函数）

```js
/** 烟花音阶：F 大调五声音阶（与《Auld Lang Syne》同调），从低到高 10 个音（MIDI） */
export const FIREWORK_SCALE_MIDI = Object.freeze([65, 67, 69, 72, 74, 77, 79, 81, 84, 86]);

/**
 * 屏幕高度（0 顶部 → 1 底部）→ 音阶下标（顶部为最高音，底部为最低音）
 * 非法输入按 0.5 处理；结果夹在 0 .. length - 1
 */
export function noteIndexForHeight(yFromTop);

/** 屏幕高度 → MIDI 音高（顶部最高音，底部最低音） */
export function noteMidiForHeight(yFromTop);

/** MIDI → 频率（Hz，A4 = 69 → 440） */
export function midiToFrequency(midi);

/**
 * 音乐踩点计划（纯函数）：
 * - beatInBar === 0 → { kind: 'accent', side: -1 }（重拍，左侧）
 * - beatInBar === 2 → { kind: 'light', side: 1 }（次强拍，右侧）
 * - 其他拍 / 非法输入 → null
 * 每小节两发，左右严格交替（左 → 右 → 左 → 右）
 * @param {{ beat?: number, beatInBar?: number, bar?: number }} [info]
 */
export function beatFireworkPlan(info = {});
```

细节：`noteIndexForHeight` 中 `yFromTop <= 0` 取最高音下标（`length - 1`），`yFromTop >= 1` 取最低音（0），中间线性向下映射；非有限数按 0.5。`beatInBar` 仅接受整数 0..3（非整数 / 非法 → null，仅 0 与 2 命中）；`side` 固定由拍位决定（重拍左、次强拍右），与 `beat` / `bar` 无关。

### 3.3 `tests/rhythm.test.mjs`

- 音阶：长度 10、严格升序、全部为 F 大调五声音阶音级（`midi % 12 ∈ {5,7,9,0,2}`）、冻结。
- `noteIndexForHeight` / `noteMidiForHeight`：0 → 最高音 86；1 → 最低音 65；0.5 落在中间；单调不增（越往下越低）；越界与 NaN / undefined 稳健。
- `midiToFrequency`：69 → 440；81 → 880；60 → 261.6256（容差 1e-3）；非法输入返回合理值不抛错/或约定非有限输入回退 440（写明）。
- `beatFireworkPlan`：`beatInBar: 0` → `{ kind: 'accent', side: -1 }`，2 → `{ kind: 'light', side: 1 }`，1 / 3 → null；一个小节内顺序为左 → 右严格交替；非法输入不抛错。
- 静态回归：源码导出上述 5 个 API，不访问 DOM / three。

### 3.4 主程集成点（参考）

- `soundEngine.js`：
  - `playNote(midi, { gain = 0.12, when = 0 } = {})`：八音盒音色（正弦基音 + 2、3 次泛音，约 0.55s 指数衰减），在 `_ensure()` / `hidden` 保护下播放；
  - `onBeat` 回调属性（默认 `null`）：`_schedule()` 每一拍在安排音符的同时调用 `this.onBeat?.({ beat, bar, beatInBar, delayMs: Math.max(0, (when - ctx.currentTime) * 1000), session: this.musicSession })`（`beat` 为 `beatCursor`，`when` 为该拍计划时间；`musicSession` 在 `startMusic` / `stopMusic` 时自增，用于丢弃音乐快速关开时旧会话残留的拍点）；
  - `playFountain()` / `playWaterfall()` 见 E1 / E3；
  - `toggleMusic()` 返回 `this.musicOn`（无 AudioContext 时不会误报开启导致氛围烟花被永久暂停）。
- `main.js`：
  - 点击天空前计算 `noteMidiForHeight((clientY - rect.top) / rect.height)` → `sound.playNote(midi)`；长按蓄力 `onRelease` 同样播放对应音高；
  - `sound.onBeat = ({ beat, beatInBar, delayMs, session }) => {…}`：按 `beatFireworkPlan` 用 `setTimeout(delayMs)` 延迟发射，触发时检查 `session === sound.musicSession && sound.musicOn && showState === 'idle' && !document.hidden`；重拍与轻拍各自独立计数器：重拍在 `STYLE_LIST` 循环取花型，轻拍在 `['ring','strobe','crackle','double']` 循环取花型，`side` 取 `plan.side`（左/右交替）；
  - 氛围烟花 update 中当 `musicOn` 为 true 时跳过随机发射。

---

## 4. E3 跨年压轴烟花瀑布

### 4.1 玩法

- 点击「跨年」进入演出，在**压轴位置（6.6s 压轴大礼花炸开的同时）**从夜空顶部横向铺开一道金色烟花瀑布：粒子从高空持续倾泻而下，在湖面附近渐隐，并自然进入照片湖面倒影；随后 7.33s 愿望语照常从爆心汇聚定格，尾段伴放与 11.8s 结束节奏不变。
- 瀑布持续约 3.6 秒，同时只存在一道（演出内仅触发一次）。

### 4.2 `src/scene/waterfallConfig.js`（Agent E3，纯函数）

```js
/** 压轴烟花瀑布参数（世界坐标与发射节奏） */
export const WATERFALL = Object.freeze({
  x: 0,          // 瀑布中心（世界 x）
  y: 12.4,       // 顶部起落高度
  z: -1.5,       // 深度
  width: 13,     // 横向覆盖宽度
  duration: 3.6, // 持续倾泻时间（秒）
  rate: 72,      // 每秒发射粒子数
  fallMin: 1.4,  // 初始下落速度下限（实际 vy 为负）
  fallMax: 2.6,  // 初始下落速度上限
  driftX: 0.45,  // 水平初速抖动半幅
  driftZ: 0.45,  // 纵深初速抖动半幅
  depth: 2.0,    // 纵深位置抖动范围
  lifeMin: 2.0,  // 粒子寿命下限（秒）
  lifeMax: 2.9,
  sizeMin: 1.5,
  sizeMax: 2.6,
  trailMin: 1.5, // 光丝拖尾倍率下限
  trailMax: 2.0,
  gravity: -3.4,
  drag: 0.2,
  emberChance: 0.25,
  maxPerFrame: 40,
});

/**
 * 推进发射器每帧发射数量（纯函数，不修改入参）
 * @returns {{ count: number, acc: number }} count 为 0..maxPerFrame 的整数，acc 为保留的小数累积
 */
export function waterfallEmit(dt, rate, acc = 0, maxPerFrame = WATERFALL.maxPerFrame);

/**
 * 生成一颗瀑布粒子的参数（纯函数，rng 可注入，默认 Math.random）
 * @returns {{ x, y, z, vx, vy, vz, life, size, trailScale, emberChance, colorKind }}
 * colorKind: 'gold'（55%）| 'star'（25%）| 'warm'（20%）
 */
export function waterfallParticle(rng = Math.random, cfg = WATERFALL);
```

细节：

- `waterfallEmit`：`dt <= 0` 或非有限数按 0；`rate` 非有限或负按 0；`acc` 负数按 0；`total = acc + dt * rate`；`whole = Math.floor(total)`；`count = min(maxPerFrame, whole)`；`acc = total - whole`（保留小数，避免帧率波动丢粒子）。
- `waterfallParticle`：`x = cfg.x + (r() - 0.5) * cfg.width`；`y = cfg.y + (r() - 0.5) * 0.5`；`z = cfg.z + (r() - 0.5) * cfg.depth`；`vy = -(fallMin + r() * (fallMax - fallMin))`；`vx = (r() - 0.5) * 2 * driftX`；`vz = (r() - 0.5) * 2 * driftZ`；`life`、`size`、`trailScale` 在对应区间线性取值；`colorKind` 按 55% / 25% / 20% 划分；`rng` 非函数或返回非法值按 0.5 安全处理；`cfg` 缺字段回退 `WATERFALL` 默认值。

### 4.3 `tests/waterfall.test.mjs`

- `WATERFALL` 冻结、字段齐全且取值合理（width > 0、duration > 0、rate > 0、fallMin < fallMax、lifeMin < lifeMax、gravity < 0）。
- `waterfallEmit`：`dt 0.5, rate 60, acc 0` → count 30、acc 0；`dt 0.016, rate 72` 连续 60 帧累计发射数约为 `72 * 0.96`（容差 ±2）且 acc 始终 ∈ [0,1)；`dt` / `rate` 非法为 0；`maxPerFrame` 限制生效且不丢失小数累积；不修改入参（原始值）。
- `waterfallParticle`：注入 `mulberry32` 确定性验证输出范围：x ∈ [cfg.x - width/2, cfg.x + width/2]、y 在 cfg.y ± 0.25、z 在 cfg.z ± depth/2、vx ∈ [-driftX, driftX]、vz ∈ [-driftZ, driftZ]、vy ∈ [-fallMax, -fallMin]、life / size / trailScale 落在区间；`colorKind` 仅三种且 2000 次采样比例接近 55/25/20（±5%）；非法 `rng` / `rng` 返回 NaN 不抛错。
- 静态回归：源码导出 `WATERFALL`、`waterfallEmit`、`waterfallParticle`，不访问 DOM / three。

### 4.4 主程集成点（参考）

- `fireworks.js`：
  - 构造选项新增 `onWaterfall`；`this.waterfalls = []`；
  - `launchWaterfall(overrides = {})`：新建发射器 `{ ...WATERFALL, ...overrides, t: 0, acc: 0, fxAcc: 0 }` 入列并调用 `this.onWaterfall?.()`；
  - `update(dt)` 中遍历发射器：记录本帧有效发射时长 `dtEmit = min(dt, max(0, duration - (t - dt)))` → `waterfallEmit(dtEmit, rate, acc)` → 逐粒 `waterfallParticle(this.rand, wf)` 并 `_spawn`：颜色映射 `gold → this.palette[2]`、`star → this.star`、`warm → this.palette[0]`，亮度 × 1.05；`drag: wf.drag`、`gravity: wf.gravity`、`fadePow: 1.05`、`emberChance: wf.emberChance`；同时每约 0.22 秒在顶部随机 x 处 `_spawnFx(0, x, wf.y, wf.z, 暖金色, 1.2–2.0, 0.22, 0.5)` 作为瀑布顶端闪光；`t >= duration` 后移除发射器（已发射粒子自然落完淡出）。
  - 粒子寿命约 2–2.9 秒，落至湖面附近正好淡出；走 layer 1 自动倒影。
- `soundEngine.js`：`playWaterfall()` —— 约 3.2 秒的瀑布下行噪声（带通 4200→1400Hz）+ 高频沙沙底噪 + 40 余个随机分布的清脆噼啪声 + 起始低频轰鸣，整体音量适度不破音，`_ensure()` / `hidden` 保护。
- `newYearShow.js`：6.6s 压轴处 `fw.launchAt(this.center, 'grand')` 同时调用 `fw.launchWaterfall()`（如 `launchWaterfall` 不存在需容错 `fw.launchWaterfall?.()`）。
- `main.js`：`Fireworks` 构造选项增加 `onWaterfall: () => sound.playWaterfall()`。
- `tests/smoke.test.mjs` 增加集成回归断言。

---

## 5. 主程集成清单与验收

1. `src/scene/lakePick.js`、`src/audio/rhythm.js`、`src/scene/waterfallConfig.js` 三个新模块接入 `main.js` / `fireworks.js` / `newYearShow.js` / `soundEngine.js`。
2. `window.__newyear` 增加 `lakePicker`（并保留现有 `fireworks`、`controls`、`show` 等调试句柄）。
3. 文档：`docs/DESIGN.md`、`README.md` 补充三个新效果与操作说明；`docs/EFFECTS.md` 保留为本阶段设计与分工记录。
4. 断言与实测：
   - `npm test` 全量通过，`npm run build` 成功；
   - 点击照片湖面：喷泉从该处喷起 + 多圈涟漪 + 倒影，不再同时放天空烟花；点击天空/雪地：普通烟花 + 音高随高度变化（上方音高于下方）；
   - 音乐开启：烟花按小节第 1、3 拍左右交替发射；关闭音乐后恢复随机氛围烟花；跨年演出期间不踩点；
   - 跨年演出 6.6s 压轴：大礼花 + 金色瀑布自顶部倾泻并在湖面渐隐/倒影，7.33s 愿望文字照常出现，11.8s 正常结束；
   - 浏览器控制台无报错；窄屏布局无回归。
