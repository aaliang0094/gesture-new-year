# 设计开发文档 · 第一梯队互动玩法

> 状态：设计与开发契约（2026-12-21）
>
> 范围：长按蓄力烟花、愿望天灯与许愿墙、烟花盲盒与图鉴、新年签与关键词烟花。
> 明确不做：手势识别（MediaPipe）、挂照片 / 上传图片、后端与云端存储。

> **2026-12-22 交互调整（覆盖下文旧设计）**：
> - **天灯**：去掉愿望天灯面板与许愿墙，工具栏「天灯」点击即直接放飞；每盏灯下方挂一条写有随机祝福语的飘扬布幡（`src/config/lanternBlessings.js` 的 `pickLanternBlessing` + `src/scene/wishLanterns.js` 的 `ShaderMaterial` 平面飘动），从湖面升起带倒影，飘向上空后淡出。删除 `src/storage/lanterns.js`、`src/ui/lanternPanel.js`。
> - **盲盒**：去掉盲盒弹窗（不再虚化背景），工具栏「盲盒」点击即直接开盒并在屏幕左侧天空绽放对应烟花（`src/main.js` 的 `skyPointAt` 负横向偏移），底部 `#toast` 轻提示款名 / 新旧 / 图鉴进度，集齐仍触发隐藏彩蛋连发。删除 `src/ui/boxPanel.js`。
> - **新年签**：去掉输入框与签弹窗，工具栏「抽签」点击即直接从全签库随机抽签（`drawRandomFortune`，与上一次不重复），页面自动弹出祝福签卡片（`#blessing-pop`，约 4.4 秒后自动淡出），同时放出签文文字烟花。删除 `src/ui/fortunePanel.js`、`src/storage/fortune.js`。
> - **中央 2026 / 2027 粒子雕塑移除**：包括「散开 / 聚拢」按钮与快捷键、开场汇聚动画、跨年演出中的年份变形；点击任意位置统一朝天空发射烟花，跨年变为倒数 → 钟声 + 涟漪 → 演出。

---

## 1. 共同约定

- Vite + 原生 ES Module（JSDoc，无框架），Three.js（WebGL2），Web Audio 实时合成。
- 注释与界面文案中文，标识符英文；不引入新的第三方依赖，不引入第三方素材与音频文件。
- 纯逻辑（抽签、蓄力曲线、盲盒概率、存储清洗）抽成不依赖 DOM / three 的纯函数，放 `tests/*.test.mjs` 覆盖。
- 新模块文件为 ES Module，可被 Node 直接 import 的纯逻辑文件不得在顶层访问 `document` / `window`。
- 单元测试命令：`node --test tests/<name>.test.mjs`（全量 `npm test`）。
- 本地存储键统一放对应 `src/storage/*.js`，读写容忍损坏 JSON 与隐私模式抛错，风格与 `src/storage/wish.js` 一致。
- 新增调试/验证入口统一挂到 `window.__newyear`（由 `src/main.js` 集成时添加）。

### 1.1 分工与文件所有权

Phase 1 四个子 agent 并行开发，**只允许创建下表列出的新文件**，不得修改任何已有文件（`src/main.js`、`index.html`、`src/style.css`、`src/scene/fireworks.js`、`src/audio/soundEngine.js`、`src/ui/toolbar.js`、`src/interaction/pointerControls.js`、`tests/smoke.test.mjs`、文档等由主程在 Phase 2 统一集成）。不得执行 `npm run build`（会写 `dist/`），不得执行 git 提交，只运行自己的测试文件。

| 子任务 | 负责 agent | 新增文件 |
|---|---|---|
| F1 长按蓄力烟花 | Agent F1 | `src/interaction/chargeMath.js`、`src/interaction/chargeFireworks.js`、`tests/charge.test.mjs` |
| F2 愿望天灯与许愿墙 | Agent F2 | `src/storage/lanterns.js`、`src/scene/wishLanterns.js`、`src/ui/lanternPanel.js`、`tests/lanterns.test.mjs` |
| F3 烟花盲盒与图鉴 | Agent F3 | `src/config/fireworkBox.js`、`src/storage/collection.js`、`src/ui/boxPanel.js`、`tests/box.test.mjs` |
| F4 新年签与关键词烟花 | Agent F4 | `src/config/fortune.js`、`src/storage/fortune.js`、`src/ui/fortunePanel.js`、`tests/fortune.test.mjs` |

Phase 2 主程集成：共享文件修改 + 新增 `heart` / `rainbow` / `golden` 烟花样式与 `scale` 支持 + 新音效 + `window.__newyear` 调试入口。
Phase 3 验证 agent：全量测试、构建、代码审查；主程负责浏览器实测。

---

## 2. F1 长按蓄力烟花

### 2.1 玩法

- 在画布上按住鼠标左键 / 单指触摸不动：超过 0.25 秒开始蓄力，屏幕指针处出现发光蓄力环，环与光晕随蓄力增大、音调升高。
- 蓄力 0.25s → 1.4s 线性蓄满（power 0→1）；松开时在指针位置发射烟花，规模与花型随蓄力变化：
  - power < 1/3：`peony`；1/3 ≤ power < 2/3：`double`；power ≥ 2/3：`grand`。
  - 发射规模倍率 `chargeScale(power) = 1 + 1.1 * power`。
- 按下后位移超过 14px 视为拖拽旋转视角，取消蓄力；短于 0.25s 的点击仍走原有点击逻辑（放普通烟花 / 点雕塑涟漪 / 点流星许愿）。
- 蓄力中松手不得再触发 `PointerControls` 的普通点击（由 `canClick` 回调统一协调）。

### 2.2 `src/interaction/chargeMath.js`（纯函数，无 DOM）

```js
export const CHARGE = Object.freeze({
  startDelay: 0.25, // 秒：按下超过该时长且未拖动才开始蓄力
  fullTime: 1.4,    // 秒：从按下到蓄满的总时长
  moveCancel: 14,   // 像素：位移超过即取消（视为拖拽视角）
});

/** 已按住 elapsed 秒时的蓄力值 0..1（elapsed <= startDelay 或非法 → 0；>= fullTime → 1；中间线性） */
export function chargePower(elapsed, cfg = CHARGE);

/** 蓄力值 → 烟花规模倍率：1 .. 2.1 */
export function chargeScale(power);

/** 蓄力值 → 花型：< 1/3 'peony'；< 2/3 'double'；否则 'grand' */
export function chargedStyle(power);
```

要求：对 `NaN`、负数、超界输入稳健；全部导出函数写 JSDoc。`chargedStyle` 对 `NaN` 等非法输入按 0 处理（返回 `'peony'`）。

### 2.3 `src/interaction/chargeFireworks.js`（DOM 与指针事件，无 three 依赖）

```js
export class ChargeFireworks {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{
   *   onStart?: () => void,
   *   onProgress?: (power: number) => void,
   *   onRelease?: (info: { clientX: number, clientY: number, power: number }) => void,
   *   onCancel?: () => void,
   *   ringEl?: HTMLElement
   * }} options
   */
  constructor(canvas, options = {});

  /** 当前是否处于蓄力中（超过 startDelay 之后才为 true） */
  get isCharging();

  /** 当前蓄力值 0..1（未蓄力为 0） */
  get power();

  /** 是否应由蓄力模块接管本次点击（蓄力中或刚蓄力松手当帧，供 PointerControls 的 canClick 判断） */
  get blocksClick();

  /** 取消当前按下 / 蓄力（不触发 onRelease） */
  cancel();

  dispose(); // 移除全部事件监听、取消 rAF、隐藏并移除自建蓄力环
}
```

行为细节：

- 仅响应鼠标左键或触摸（`pointerType === 'mouse' && button !== 0` 忽略）；同时按下第二个指针立即取消当前蓄力。
- 时序用 `performance.now()`；蓄力动画用 `requestAnimationFrame` 循环更新，不用固定步长累积（低帧率下也按真实时间蓄满）。
- 未蓄力阶段（`elapsed < startDelay`）移动超过 `moveCancel` → 放弃本次跟踪，直到抬起。蓄力阶段移动超过 `moveCancel` → 取消蓄力并触发 `onCancel`。
- `pointerup` 时若正在蓄力（或低帧率下 rAF 尚未标记但 `power > 0`）：隐藏蓄力环，触发 `onRelease({ clientX, clientY, power })`，并置 `blocksClick = true` 直到下一次 `pointerdown` 或 `cancel()`，保证监听器先后顺序不影响点击抑制；未蓄力只清理状态（普通点击交给 `PointerControls`）。低帧率路径下会先补触发 `onStart` 再触发 `onRelease`，保证与 `onCancel` 成对。
- `pointercancel`、窗口 `blur`、画布 `contextmenu` → `cancel()`；`contextmenu` 需 `preventDefault()`，避免 Android 触摸长按被系统菜单打断。
- 蓄力环：若未传入 `ringEl`，构造时创建 `<div id="charge-ring" class="charge-ring hidden" aria-hidden="true"></div>` 追加到 `document.body`；提交 DOM 前先判空保护（便于无 DOM 环境 import）。蓄力时移除 `hidden`，设置 CSS 自定义属性：
  - `--charge`：0..1 蓄力值；
  - `--x` / `--y`：指针位置（px）。
  - 隐藏时加回 `hidden`。具体视觉样式在 `src/style.css` 由主程编写。
- 不在此模块里调用 `sound` 或 `fireworks`，由 `main.js` 通过回调注入。
- 导出 `dispose` 时移除自建 DOM。

### 2.4 `tests/charge.test.mjs`

- `chargePower`：0 与小于 startDelay → 0；恰好 startDelay → 0；中间点线性（如 elapsed 0.825 → 0.5）；`fullTime` 及更大 → 1；`NaN` / 负数 / `undefined` → 0；自定义 cfg。
- `chargeScale`：0 → 1；1 → 2.1；越界与非法夹到合法范围。
- `chargedStyle`：边界 0.33 / 0.66 / 1 对应的花型，非法输入 → `'peony'`。
- 静态回归（读取源码字符串）：`chargeFireworks.js` 导出 `ChargeFireworks`、含 `pointercancel` 与 `blur` 清理、含 `charge-ring`、`requestAnimationFrame`。

### 2.5 主程集成点（预留，供参考）

- `PointerControls` 新增 `canClick` 选项：`isClick && (canClick?.() ?? true)` 时才触发 `onClick`；`main.js` 传 `canClick: () => !charge.blocksClick`。
- 松开时把 `(clientX, clientY)` 转成天空目标点（不命中雕塑平面，直接按天空舞台夹取），调用 `fireworks.launchAt(point, chargedStyle(power), { scale: chargeScale(power) })`。
- 音效：`SoundEngine.startCharge() / setCharge(power) / stopCharge(fired)`。
- `window.__newyear.charge` 暴露实例。

---

## 3. F2 愿望天灯与许愿墙

### 3.1 玩法

- 点击工具栏「天灯」打开「愿望天灯」面板（许愿墙）：
  - 列表展示本机保存过的所有愿望天灯记录（最新在前）：愿望语、署名（可选）、日期；每条提供「再放一次」「删除」；空列表显示引导文案；底部「放飞当前愿望」按钮。
  - 「放飞当前愿望」：把当前愿望记录进列表（同愿望语+署名去重，更新到最前）并放出一盏天灯。
  - 在愿望编辑面板点「保存并绽放」时也会自动记录并放出一盏天灯（主程集成）。
  - 「再放一次」只重新放出天灯，不新增记录。
- 场景中的天灯：暖金色发光孔明灯从湖面（y≈0.5）缓慢升空至 y≈10，左右轻摆、闪烁、淡入淡出，寿命 12–16 秒；最多同时 12 盏，超出时移除最旧的一盏。
- 天灯挂在 layer 1，由 `FireworksReflection` 自动映到照片湖面（倒影）。
- 跟随主题染色（`setTheme`）。
- 音效：放飞时 `sound.playLantern()`（主程接入）。

### 3.2 `src/storage/lanterns.js`（纯函数）

```js
export const LANTERNS_KEY = 'newyear-lanterns';
export const MAX_LANTERNS = 24;
export const LANTERN_LIMITS = Object.freeze({ message: 24, from: 16 });

/** 规范化单条记录：{ id, message, from, at }；message 为空 → 返回 null；非法输入不抛错 */
export function sanitizeLantern(input);

/** 读取列表（最新在前），容忍损坏 JSON / 抛错 / 非数组 → 返回清洗后的数组 */
export function loadLanterns(storage = globalThis.localStorage);

/** 保存列表：清洗（过滤空项、按 MAX_LANTERNS 截断）并写入；写入失败不抛错；返回保存后的数组 */
export function saveLanterns(list, storage = globalThis.localStorage);

/**
 * 追加一盏天灯记录：wish = { message, from }，now = 毫秒时间戳（默认 Date.now()）
 * - 已有相同 message + from 的记录时先移除旧记录再放到最前（去重）
 * - 生成唯一 id：`${now.toString(36)}-${随机后缀}`（可使用随机后缀，保证同毫秒多次调用不重复）
 * - 截断到 MAX_LANTERNS；message 为空时原样返回新数组（不修改入参）
 */
export function addLantern(list, wish, now = Date.now());

/** 删除指定 id，返回新数组，不修改入参 */
export function removeLantern(list, id);

/** 格式化为「M月D日」，非法时间返回空字符串 */
export function formatLanternTime(at);
```

要求：所有函数不修改传入数组/对象；`id`、`message`、`from`、`at` 类型规范化（`at` 非有限数回退 0；`message` 去空白限长 24，`from` 限长 16）。`id` 为空字符串的旧记录应丢弃。

### 3.3 `src/scene/wishLanterns.js`（Three.js 场景模块）

```js
import * as THREE from 'three';

/**
 * 愿望天灯粒子/精灵群：从湖面升起的暖金孔明灯，挂 layer 1 供湖面倒影渲染
 */
export class WishLanterns {
  constructor(scene, { pixelRatio = 1, max = 12 } = {});

  /** 放出一盏天灯。wish = { message?, from? }；返回 true / false（放出失败返回 false，不应抛错） */
  release(wish = {});

  /** 按主题染色（使用 theme.palette[2] 暖金色；theme 为空时保持默认） */
  setTheme(theme);

  setPixelRatio(pr);

  /** 每帧更新：上升、摇摆、闪烁、淡入淡出，回收过期天灯（由 engine.add 调用 update(dt, time)） */
  update(dt, time);

  /** 当前在空中的天灯数量 */
  get activeCount();

  /** 清空全部天灯 */
  clear();

  dispose();
}
```

实现要点：

- 天灯纹理用离屏 `<canvas>` 程序化绘制一次（例如 64×96：底部较窄、顶部较宽的灯笼轮廓 + 内部暖色渐变 + 柔和外发光），`THREE.CanvasTexture`，`SRGBColorSpace`，所有天灯共享同一纹理与一个基础材质（每盏灯使用独立 `SpriteMaterial` 克隆或独立 `Sprite` + 可独立改 opacity，避免共享材质无法单独淡出；纹理由实例持有并统一 dispose）。
- 使用 `THREE.Sprite`，`transparent: true`、`depthWrite: false`、`blending: THREE.AdditiveBlending`、`frustumCulled = false`、`renderOrder = 2`；`sprite.layers.enable(1)`。
- 初始参数：先随机选 `life ∈ [12, 16]`、`x0 ∈ [-4.5, 4.5]`、`z0 ∈ [-4, 2]`、起点 y=0.5、终点 y ≈ 9.5–11.5，上升用缓出曲线；左右摇摆幅度约 0.35–0.8，摆动频率约 0.6–1.1 rad/s；缩放约 0.9 → 1.35（随上升略微放大）；透明度：前 0.8s 淡入到 ≤0.9，最后 2.5s 淡出到 0；轻微闪烁（可见性 0.85–1.0 微调）。
- `release()` 在 `active >= max` 时移除最旧的一盏再新建。
- `setTheme(theme)`：取 `theme.palette?.[2]`（不存在则回退暖金 `[2.0, 1.4, 0.6]`）保存为当前染色，新建与已有天灯的材质颜色同步更新（`material.color.setRGB(r, g, b)`；注意 HDR >1 会触发泛光，颜色可适度 >1）。
- `update(dt, time)` 参数 `time` 可为 `undefined`，需稳健。
- `dispose()` 移除所有 sprite、释放纹理与材质。
- 不依赖 DOM 的 `document` 以外全局（纹理绘制需要 `document.createElement('canvas')`，在构造时执行即可；Node 环境不 import 此文件做单测）。

### 3.4 `src/ui/lanternPanel.js`（DOM 面板）

```js
export class LanternPanel {
  /**
   * @param {{
   *   list?: Array<{ id, message, from, at }>,
   *   onReleaseCurrent?: () => void,   // 点击「放飞当前愿望」
   *   onRerelease?: (item) => void,    // 点击列表项「再放一次」
   *   onRemove?: (id) => void          // 点击列表项「删除」
   * }} options
   */
  constructor(options = {});

  get isOpen();          // #lantern-modal 是否可见
  open(); close(); toggle();
  setList(list);         // 重新渲染列表与空状态
  dispose();
}
```

依赖 `index.html`（主程集成时加入）中以下元素：

```html
<div id="lantern-modal" class="wish-modal hidden" role="dialog" aria-modal="true" aria-labelledby="lantern-title">
  <div class="wish-panel">
    <header class="wish-panel-head">
      <h2 id="lantern-title">愿望天灯</h2>
      <button id="lantern-close" class="wish-close" type="button" aria-label="关闭愿望天灯">×</button>
    </header>
    <p class="panel-tip">每一盏天灯都会带着你的愿望从湖面升起</p>
    <ul id="lantern-list" class="lantern-list"></ul>
    <p id="lantern-empty" class="panel-empty">还没有放飞过天灯，点下方按钮放一盏吧</p>
    <footer class="wish-panel-foot">
      <button id="lantern-release" class="tool-btn primary" type="button">放飞当前愿望</button>
    </footer>
  </div>
</div>
```

面板行为：

- 列表项由面板动态生成（`<li class="lantern-item" data-id="...">`），结构：
  - `.lantern-item-text`：`<strong>` 愿望语 + `<span>` `—— 署名 · 日期`（署名为空时省略署名与分隔点；日期用 `formatLanternTime(at)`）。
  - 两个按钮：`data-action="rerelease"`「再放一次」、`data-action="remove"`「删除」（`type="button"`，带 `aria-label`）。
- 事件委托：点击列表内按钮 → 从最近的 `li[data-id]` 取 id → 找到对应 item → 调 `onRerelease(item)` / `onRemove(id)`。不再自行修改 `list`，由 `main.js` 更新数据后调用 `setList`。
- `#lantern-close`、点击遮罩（`e.target === modal`）、`Escape`（仅面板打开时）→ 关闭。
- 空列表：`#lantern-empty` 移除 `hidden`，`#lantern-list` 为空。
- 打开时若焦点可聚焦则聚焦 `#lantern-release`（可省略）。
- 不直接访问 localStorage。

### 3.5 `tests/lanterns.test.mjs`

- `sanitizeLantern`：去空白、限长（message 24 / from 16）、空 message → null、非法输入（null / 数字 / 缺字段）不抛错、`at` 非有限数回退 0。
- `addLantern`：新记录插到最前；不改入参；相同 message+from 去重并置顶且更新 `at`；超过 `MAX_LANTERNS` 截断最旧；空愿望返回等价新数组；id 非空且同毫秒两次调用不同。
- `removeLantern`：删除指定 id、不改入参、未知 id 返回等价数组。
- `loadLanterns` / `saveLanterns`：基于内存 Map 模拟 storage 往返；损坏 JSON、抛错 storage、非数组均返回 `[]`；超长列表保存时截断。
- `formatLanternTime`：合法时间返回 `M月D日`；非法值返回 `''`。
- 静态回归（读取源码字符串）：`wishLanterns.js` 含 `layers.enable(1)`、`AdditiveBlending`、`Sprite`、`setTheme`；`lanternPanel.js` 含 `lantern-modal`、`lantern-list`、`lantern-empty`、`lantern-release`。

### 3.6 主程集成点

- `main.js`：`lanternList = loadLanterns()`；`wishLanterns = new WishLanterns(engine.scene, { pixelRatio })` 并 `engine.add(wishLanterns)`；`applyTheme` 调 `wishLanterns.setTheme(theme)`；`syncSizes` 调 `wishLanterns.setPixelRatio(engine.pixelRatio)`。
- 记录并放飞函数：`addLantern → saveLanterns → wishLanterns.release({ message, from }) → panel.setList → sound.playLantern()`。
- 愿望面板保存并绽放时自动调用一次（同愿望去重）。
- 工具栏新增 `#btn-lantern`（文案「天灯」，快捷键 `L`）。
- `window.__newyear` 暴露 `wishLanterns`、`lanternPanel`、`lanternList: () => lanternList`。

---

## 4. F3 烟花盲盒与图鉴

### 4.1 玩法

- 工具栏「盲盒」打开面板：显示 12 款烟花图鉴网格（未获得显示 `？？？`，已获得显示名称并按稀有度着色）、收集进度「已收集 N / 12」、结果展示区与「开盲盒」按钮。
- 点击「开盲盒」：按权重随机抽一款（普通 55% / 稀有 32% / 传说 13%），面板展示稀有度、名称、描述、是否新收录；同时在夜空中放出该款烟花（主程集成）；已解锁状态写入 localStorage。
- 集齐 12 款时触发隐藏彩蛋（主程集成：连续放出多款稀有烟花），进度文案提示已集齐。
- 重复抽到已拥有款式：提示「已拥有」，不重复计数。
- 音效 `sound.playBox(rarity)`（主程接入）。

### 4.2 `src/config/fireworkBox.js`（纯配置 + 纯函数）

```js
export const RARITY = {
  common: { id: 'common', name: '普通', short: '普', weight: 55, color: '#cfe3ff' },
  rare:   { id: 'rare',   name: '稀有', short: '稀', weight: 32, color: '#9fd8ff' },
  ssr:    { id: 'ssr',    name: '传说', short: '传', weight: 13, color: '#ffd98a' },
};

export const FIREWORK_BOX = [
  // 12 项，字段：{ id, name, rarity: 'common'|'rare'|'ssr', style, desc }
  // style 对应 Fireworks 花型（heart / rainbow / golden 由主程在 fireworks.js 新增）
];
```

12 款内容固定如下（`desc` 为简短中文描述，≤ 20 字）：

| id | 名称 | 稀有度 | style | desc |
|---|---|---|---|---|
| peony | 国色牡丹 | common | peony | 经典大牡丹，开年好彩头 |
| ring | 花好月圆 | common | ring | 一圈圆满，岁岁团圆 |
| willow | 金柳垂丝 | common | willow | 金色柳丝，缓缓垂落 |
| double | 双喜临门 | common | double | 内外双层，好事成双 |
| crackle | 星河碎屑 | common | crackle | 噼啪星屑，热闹非凡 |
| strobe | 银花频闪 | common | strobe | 银色频闪，像雪落星空 |
| crossette | 花开四瓣 | rare | crossette | 一分为四，八方来财 |
| palm | 金棕榈 | rare | palm | 金色枝桠，霸气绽放 |
| heart | 心动玫瑰 | rare | heart | 一颗红心，送给心上人 |
| rainbow | 七彩祥云 | rare | rainbow | 七色流光，好运常伴 |
| grand | 普天同庆 | ssr | grand | 压轴大礼花，满屏盛放 |
| golden | 金龙献瑞 | ssr | golden | 金色龙焰，祥瑞降临 |

```js
/**
 * 按稀有度权重随机抽一款（rng 可注入，默认 Math.random，返回 [0,1)）
 * 先按 RARITY 权重抽稀有度，再在该稀有度的款式里等概率抽取。
 * @returns {object} FIREWORK_BOX 中的一项
 */
export function pickBoxItem(rng = Math.random);

/** 清洗已拥有 id 列表：仅保留 FIREWORK_BOX 中存在的 id，去重保序，非数组 → [] */
export function sanitizeOwned(input);

/** 收集进度：{ owned, total, complete }，owned 只统计有效且不重复的 id */
export function boxProgress(ownedIds);
```

要求：`pickBoxItem` 对 `rng` 返回 0 / 接近 1 的边界稳健（不越界）；`FIREWORK_BOX` 的 id 唯一、总数 12、每个 rarity 都有对应款式。

### 4.3 `src/storage/collection.js`（纯函数）

```js
export const COLLECTION_KEY = 'newyear-box-collection';

/** 读取已拥有 id 列表，损坏 JSON / 抛错 / 非数组 → []，并 sanitizeOwned */
export function loadOwned(storage = globalThis.localStorage);

/** 保存已拥有 id 列表（先 sanitizeOwned）；写入失败不抛错；返回保存后的数组 */
export function saveOwned(ids, storage = globalThis.localStorage);

/** 标记获得某款：无效 id 或已存在时返回等价新数组；否则追加到末尾返回新数组（不修改入参） */
export function markOwned(ids, id);
```

### 4.4 `src/ui/boxPanel.js`（DOM 面板）

```js
export class BoxPanel {
  /**
   * @param {{
   *   owned?: string[],
   *   onDraw?: () => ({ item: object, isNew: boolean, owned: string[], complete?: boolean }) | null
   * }} options
   */
  constructor(options = {});

  get isOpen();
  open(); close(); toggle();
  setOwned(ids);   // 更新进度与图鉴网格，不清空已有结果
  dispose();
}
```

依赖 `index.html`（主程集成时加入）：

```html
<div id="box-modal" class="wish-modal hidden" role="dialog" aria-modal="true" aria-labelledby="box-title">
  <div class="wish-panel box-panel">
    <header class="wish-panel-head">
      <h2 id="box-title">烟花盲盒</h2>
      <button id="box-close" class="wish-close" type="button" aria-label="关闭烟花盲盒">×</button>
    </header>
    <p class="panel-tip">每盒随机一款烟花，集齐 12 款触发隐藏彩蛋</p>
    <div id="box-result" class="box-result" aria-live="polite">
      <span id="box-result-rarity" class="box-rarity"></span>
      <strong id="box-result-name">点击下方按钮开启盲盒</strong>
      <p id="box-result-desc">收集进度会保存在本机</p>
    </div>
    <p id="box-progress" class="box-progress">已收集 0 / 12</p>
    <div id="box-grid" class="box-grid" aria-label="烟花图鉴"></div>
    <footer class="wish-panel-foot">
      <button id="box-draw" class="tool-btn primary" type="button">开盲盒</button>
    </footer>
  </div>
</div>
```

面板行为：

- 网格：对 `FIREWORK_BOX` 每项生成 `div.box-cell.rarity-<rarity>`，未拥有加 `locked`，`data-id` = item.id；内容：`.box-cell-rarity`（`RARITY[rarity].short`）+ `.box-cell-name`（拥有显示名称，否则 `？？？`）；`title` 同理。
- 进度 `#box-progress`：`已收集 N / 12`；当 `boxProgress().complete` 时追加 ` · 已集齐` 并加类 `complete`。
- 点击 `#box-draw`：调用 `onDraw?.()`；若返回结果：
  - `#box-result-rarity` 文本 `RARITY[item.rarity].name + '款'`（或 `普通款`/`稀有款`/`传说款`）；
  - `#box-result-name` 文本：`item.name + (isNew ? ' · 新收录！' : '（已拥有）')`；
  - `#box-result-desc` 文本 `item.desc`；
  - `#box-result` 设置 `data-rarity` 属性为 `item.rarity`（供 CSS 高亮）；
  - 调用 `setOwned(res.owned ?? ...)` 更新图鉴；按钮文案改为「再开一盒」；
  - 空返回则忽略。
- `#box-close`、点击遮罩、`Escape`（仅打开时）→ 关闭。
- 不直接访问 localStorage，不调用 fireworks/sound。

### 4.5 `tests/box.test.mjs`

- 配置完整性：12 项、id 唯一、rarity 合法、name/desc 非空、每个 rarity 至少 1 项、style 在已知列表（`peony, ring, willow, double, crackle, strobe, crossette, palm, heart, rainbow, grand, golden`）内。
- `pickBoxItem`：注入确定性 rng（如 `() => 0` 必为 common，`() => 0.999` 必为 ssr）；统计 10000 次抽样中各稀有度占比靠近 55/32/13（容差 ±4%）；同一稀有度内不同 rng 能抽到不同款式；返回值是 `FIREWORK_BOX` 中的对象。
- `sanitizeOwned`：过滤未知 id、去重、保持顺序、非数组 → `[]`。
- `boxProgress`：0 → `{owned:0,total:12,complete:false}`；部分拥有正确；全部拥有 → complete true；重复与无效 id 不重复计数。
- `loadOwned` / `saveOwned` / `markOwned`：模拟 storage 往返、损坏 JSON、抛错 storage；markOwned 不修改入参、重复添加不增长。
- 静态回归：`boxPanel.js` 含 `box-modal`、`box-grid`、`box-draw`、`box-progress`、`box-result`。

### 4.6 主程集成点

- `fireworks.js` 新增 `_burstHeart` / `_burstRainbow` / `_burstGolden` 三个花型并在 `_explode` 分发。
- `main.js`：`owned = loadOwned()`；`boxPanel = new BoxPanel({ owned, onDraw })`；`onDraw` 内 `item = pickBoxItem()`、`isNew = !owned.includes(item.id)`、`owned = markOwned(owned, item.id)`、`saveOwned(owned)`、`fireworks.launchAt(盲盒爆点, item.style)`、`sound.playBox(item.rarity)`；集齐且首次 → 彩蛋连发；返回 `{ item, isNew, owned, complete }`。
- 工具栏新增 `#btn-box`（文案「盲盒」，快捷键 `K`）。
- `window.__newyear` 暴露 `boxPanel`、`box: { owned: () => owned, draw: () => 触发一次开盒 }`。

---

## 5. F4 新年签与关键词烟花

### 5.1 玩法

- 工具栏「抽签」打开「新年签」面板：输入心愿关键词（可留空），点击「抽新年签」或按回车。
- 关键词匹配签类（如 暴富 → 财运、脱单 → 桃花、上岸 → 学业、平安/健康 → 平安、升职 → 事业），在对应签池中随机抽一签；未匹配则从全部签中随机。避免连续抽到同一签（签池有多个时）。
- 结果展示：签类标签、签级（上上签 / 上签 / 吉签等）、签名、两句签诗、祝福语；同时在夜空放出该签专属文字烟花（`phrase` 点阵，主程集成）并播放风铃音效 `sound.playFortune()`。
- 打开面板时展示上次抽到的签（本地保存）。
- 输入框聚焦时工具栏快捷键不触发（已有逻辑）；面板内回车抽签。

### 5.2 `src/config/fortune.js`（纯配置 + 纯函数）

```js
/** 签类标签：tag → 中文名 */
export const FORTUNE_TAGS = {
  wealth: '财运',
  love: '桃花',
  study: '学业',
  health: '平安',
  career: '事业',
  general: '福签',
};

/** 关键词映射（小写匹配，包含即命中；按此顺序优先，前面的优先） */
export const FORTUNE_KEYWORDS = {
  wealth: ['暴富', '发财', '有钱', '财运', '赚钱', '搞钱', '锦鲤', '红包'],
  love: ['脱单', '恋爱', '桃花', '结婚', '对象', '告白', '爱情', 'cp', '喜欢'],
  study: ['上岸', '考研', '考试', '学业', '毕业', 'offer', '学习', '高考', '四六级', '考公'],
  health: ['健康', '平安', '身体', '无病', '长寿', '早睡', '瘦', '减肥', '减肥成功'],
  career: ['事业', '升职', '加薪', '工作', '跳槽', '老板', '项目', '创业'],
};

/**
 * 签库（≥ 18 条）：每条字段
 * {
 *   id: string,          // 唯一
 *   tag: keyof FORTUNE_TAGS,
 *   level: '上上签' | '上签' | '吉签',
 *   title: string,       // 签名，如「锦鲤附体签」
 *   phrase: string,      // 4–8 个汉字，用于夜空文字烟花（不要含标点/英文）
 *   poem: string,        // 两句签诗，用「，」和「。」分隔
 *   blessing: string,    // 解签祝福语，≤ 40 字
 * }
 * 每个 tag（含 general）至少 3 条；general 至少 4 条。
 */
export const FORTUNES = [ /* ... */ ];

/** 清洗关键词：非字符串 → ''，去空白，转小写，截断到 12 字符 */
export function sanitizeKeyword(input);

/** 关键词 → tag；空串或无命中 → 'general'；大小写/前后空白不敏感 */
export function matchFortuneTag(keyword);

/**
 * 抽签：
 * - 由 keyword 匹配 tag；在该 tag 的签池中随机（rng 可注入，默认 Math.random）
 * - 签池中若有多条且抽中 excludeId，则重抽（保证不与上一次相同）；签池只有 1 条时允许返回它
 * - 签池为空（不应发生）时回退到全体 FORTUNES
 * @returns {object} 一条签
 */
export function drawFortune({ keyword = '', excludeId = null, rng = Math.random } = {});
```

要求：`drawFortune` 对 `rng` 返回 0 / 接近 1 稳健不越界；`excludeId` 不属于当前签池时不影响；`FORTUNES` 中 `phrase` 全部非空、长度 4–8 且无标点；`id` 唯一。

### 5.3 `src/storage/fortune.js`（纯函数）

```js
export const FORTUNE_KEY = 'newyear-fortune';

/** 读取上次抽签记录：{ id: string, keyword: string, at: number } 或 null；容忍损坏数据与抛错 */
export function loadLastFortune(storage = globalThis.localStorage);

/** 保存上次抽签记录（规范化：id 非空字符串，keyword 清洗截断 12，at 有限数默认 Date.now()）；失败不抛错；返回保存后的记录或 null */
export function saveLastFortune(record, storage = globalThis.localStorage);
```

### 5.4 `src/ui/fortunePanel.js`（DOM 面板）

```js
export class FortunePanel {
  /**
   * @param {{
   *   last?: object | null,          // 上次抽到的签（来自 FORTUNES 的一项），用于打开时展示
   *   onDraw?: (keyword: string) => object  // 返回 FORTUNES 的一项；由 main.js 负责抽签、保存与放烟花
   * }} options
   */
  constructor(options = {});

  get isOpen();
  open(); close(); toggle();
  setResult(fortune);   // 渲染结果区（fortune 为 null / 无 title 时隐藏）
  dispose();
}
```

依赖 `index.html`（主程集成时加入）：

```html
<div id="fortune-modal" class="wish-modal hidden" role="dialog" aria-modal="true" aria-labelledby="fortune-title">
  <div class="wish-panel fortune-panel">
    <header class="wish-panel-head">
      <h2 id="fortune-title">新年签</h2>
      <button id="fortune-close" class="wish-close" type="button" aria-label="关闭新年签">×</button>
    </header>
    <p class="panel-tip">写下心愿关键词（如 暴富 / 上岸 / 脱单 / 平安），抽一支专属签与烟花</p>
    <input id="fortune-keyword" class="fortune-keyword" type="text" maxlength="12" placeholder="输入关键词，留空随机抽签" autocomplete="off" />
    <div id="fortune-result" class="fortune-result hidden" aria-live="polite">
      <div class="fortune-result-head">
        <span id="fortune-tag" class="fortune-tag"></span>
        <span id="fortune-level" class="fortune-level"></span>
      </div>
      <h3 id="fortune-result-title" class="fortune-title-text"></h3>
      <p id="fortune-poem" class="fortune-poem"></p>
      <p id="fortune-blessing" class="fortune-blessing"></p>
    </div>
    <footer class="wish-panel-foot">
      <button id="fortune-draw" class="tool-btn primary" type="button">抽新年签</button>
    </footer>
  </div>
</div>
```

面板行为：

- 构造时若 `last` 有效（有 `title`）→ 调 `setResult(last)` 展示上次签文（文案照常）。
- 打开：移除 `hidden`，聚焦并选中 `#fortune-keyword`。
- 点击 `#fortune-draw` 或输入框回车：`const f = onDraw?.(input.value)`；有返回值则 `setResult(f)`，按钮文案改为「再抽一签」，清空并关闭时保留输入（不强制清空）。`onDraw` 缺失或返回空则忽略。
- `setResult(fortune)`：无有效 `fortune?.title` → 加 `hidden`；否则移除 `hidden`，填充：`#fortune-tag` = `FORTUNE_TAGS[fortune.tag] || ''`，`#fortune-level` = `fortune.level || ''`，`#fortune-result-title` = `fortune.title`，`#fortune-poem` = `fortune.poem`，`#fortune-blessing` = `fortune.blessing`；`#fortune-result` 设置 `data-tag` 属性为 `fortune.tag`（供 CSS 配色）。
- `#fortune-close`、点击遮罩、`Escape`（仅打开时）→ 关闭。
- 不直接访问 localStorage，不调用 fireworks/sound。

### 5.5 `tests/fortune.test.mjs`

- 签库完整性：≥ 18 条、id 唯一、tag 合法且每个 tag ≥ 3 条（general ≥ 4）、`level` 在合法集合、`phrase` 纯中文 4–8 字（用正则 `/^[\u4e00-\u9fa5]{4,8}$/` 校验）、`poem` 含 `，` 与 `。`、`blessing` 非空 ≤ 40 字。
- `sanitizeKeyword`：非字符串 / null → `''`；去前后空白；大小写（CP / Offer）；截断 12。
- `matchFortuneTag`：`暴富` → wealth、`我要上岸` → study、`offer` / `Offer` → study、`脱单` → love、`平安` → health、`升职` → career、无命中 / 空 → general。
- `drawFortune`：给定关键词抽到的签 tag 正确；注入 rng `() => 0` 与 `() => 0.999` 都在对应签池内；`excludeId` 生效（同一签池多次抽取不会连续重复；只有一个签的自定义签池测试直接返回它）；`keyword` 为空全库抽；非法参数不抛错。
- `loadLastFortune` / `saveLastFortune`：往返、损坏 JSON、抛错 storage、空记录返回 null / 非法 at 回退。
- 静态回归：`fortunePanel.js` 含 `fortune-modal`、`fortune-keyword`、`fortune-draw`、`fortune-result`、`fortune-tag`、`fortune-poem`、`fortune-blessing`。

### 5.6 主程集成点

- `main.js`：
  - `runFortuneDraw(keyword)`：`sanitizeKeyword` → `drawFortune({ keyword, excludeId: lastFortune?.id })` → `saveLastFortune({ id, keyword, at })` → 生成 `phrase` 点阵（`rasterizeWishSample(f.phrase, '')`）并 `fireworks.launchText(sample)` → `sound.playFortune()` → 返回 fortune。
  - `new FortunePanel({ last: FORTUNES.find(f => f.id === lastRecord?.id) ?? null, onDraw: runFortuneDraw })`，注意 `onDraw` 返回值同时被面板 `setResult`。
- 工具栏新增 `#btn-fortune`（文案「抽签」，快捷键 `J`）。
- `window.__newyear` 暴露 `fortunePanel`、`fortune: { draw: runFortuneDraw, last: () => lastFortune }`。

---

## 6. 主程集成清单（Phase 2）

### 6.1 共享文件修改

1. `src/interaction/pointerControls.js`：构造选项增加 `canClick`；`_onUp` 中仅当 `isClick && (this.canClick?.() ?? true)` 触发 `onClick`。
2. `src/scene/fireworks.js`：
   - `launchAt(target, style = null, { scale = 1 } = {})`，rocket 携带 `scale`；爆炸前设 `this.burstScale = rk.scale`，在 `_sphereBurst` / `_ringBurst` / `_crossetteLayer` / `_burstPalm` / `_emitBurstFx` 中按 `burstScale` 缩放数量（有上限）、速度、尺寸、寿命、爆心特效；结束后复位 1。
   - 新增花型：`heart`（心形曲线粒子，相机右/上平面）、`rainbow`（七色球状牡丹）、`golden`（全金色组合：柳 + 环 + 金屑），并在 `_explode` 中分发。
3. `src/audio/soundEngine.js`：
   - `startCharge()` / `setCharge(power)` / `stopCharge(fired = true)`：蓄力上滑音，松手放开发射短音。
   - `playFortune()`：明亮风铃琶音；`playLantern()`：轻柔两音钟；`playBox(rarity)`：普通短爆音 / 稀有双音 / 传说上行琶音。
   - 全部在 `_ensure()` 与 `hidden` 保护下安全返回。
4. `src/ui/toolbar.js`：新增选项 `onLantern` / `onBox` / `onFortune`；绑定 `#btn-lantern` / `#btn-box` / `#btn-fortune`；新增快捷键 `L` / `K` / `J`（输入框聚焦时不触发，沿用现有逻辑）。
5. `index.html`：工具栏加入三个按钮（位于「愿望」之后、「散开」之前），加入三个弹窗（位于 `#toast` 之前），提示文案更新为「拖拽旋转 · 双击复位 · 长按蓄力烟花」。
6. `src/style.css`：蓄力环 `.charge-ring`（固定定位、圆形、随 `--charge` 缩放/发光/旋转进度）、弹窗补充样式（`.panel-tip`、`.panel-empty`、`.lantern-list`、`.lantern-item`、`.box-panel`、`.box-result`、`.box-grid`、`.box-cell` 与稀有度配色、`.fortune-*`）、移动端适配。
7. `src/main.js`：按各节集成点组装；`window.__newyear` 增加 `charge`、`wishLanterns`、`lanternPanel`、`lanternList`、`boxPanel`、`box`、`fortunePanel`、`fortune`。
8. `tests/smoke.test.mjs`：补充新模块与 `index.html` 新控件 id 的回归断言。
9. `docs/DESIGN.md`、`README.md`：更新功能、模块、快捷键、测试列表。
10. 弹窗互斥与焦点：打开任一面板前关闭其余面板；任一面板打开时工具栏只响应 `Escape`；中文输入法组合输入（`isComposing`）回车不触发抽签；愿望面板「恢复默认」不记录 / 不放天灯。
11. 工具栏 `.toolbar` 基础样式允许 `flex-wrap: wrap`，按钮增多后在 561–900px 窄屏自动换行不被裁切；`#scene` 禁止选中与长按呼出菜单。

### 6.2 验收标准

- `npm test` 全部通过（原 38 项 + 新增测试）。
- `npm run build` 成功无警告级错误。
- 浏览器实测（Playwright + `window.__newyear`，桌面与窄屏）：
  - 短按点击仍放普通烟花；长按 ≥ 1.4s 松开放出 `grand` 大烟花且不重复触发普通点击；拖拽旋转不误触发蓄力；蓄力环随进度显示/隐藏。
  - 保存愿望 / 点击「放飞当前愿望」后天灯升起并有倒影；面板列表与 localStorage 一致；可再放一次、删除；刷新后列表保留。
  - 盲盒开盒结果与夜色烟花对应；图鉴进度与 localStorage 一致；集齐 12 款触发彩蛋。
  - 输入「暴富」抽签得到财运签并放出文字烟花；结果展示完整；刷新后面板显示上次签文；连续抽签不重复。
  - 控制台无报错；现有功能（跨年演出、主题切换、日夜、自动旋转、倒影、隐藏界面）无回归。

---

## 7. 性能与降级

- 天灯最多同时 12 盏（Sprite + 共享纹理），超出移除最旧，避免移动端过载；天灯参与倒影渲染（layer 1）。
- 盲盒与抽签烟花走现有火箭/粒子池与预算，不新增持续负载。
- 蓄力环为单个 DOM 元素，仅在蓄力期间显示；低帧率按真实时间蓄满。
- 所有新存储写入 try/catch；面板与场景模块不因缺失 DOM / 空数据抛错。
