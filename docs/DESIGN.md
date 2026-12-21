# 设计文档 · 2027 跨年 · 愿望烟花

> 状态：v1.0 功能完成（2026-12-20）；v1.1 新增第一梯队互动玩法（2026-12-21，详见 [INTERACTIONS.md](./INTERACTIONS.md)）
>
> **原创声明**：场景、着色器、音效与文案均为本项目原创实现，仅复用本人此前项目（gesture-christmas-tree）中的通用引擎思路；不引入任何第三方素材或音频文件。第三方依赖只有官方 npm 包（见 `THIRD_PARTY_NOTICES.md`）。

---

## 1. 项目目标

做一个**打开网页就能玩**的 3D 粒子跨年互动页，面向抖音竖屏录屏传播：

- 实拍极光照片整屏背景（随主题着色：鎏金红 = 暗暖色夜空 + 金红极光、紫霞星夜 = 深紫夜空 + 青紫极光、极光冰蓝 = 深蓝夜空 + 冰蓝极光），中央是粒子年份大字（今年 → 明年）；
- 点击任意位置放烟花（在点击处绽放）、长按蓄力发射更大礼花、点击雕塑弹开粒子、点击流星触发「流星许愿」；
- 一键「跨年」：3-2-1 倒数 → 2026 散成星云重组成 2027 → 开场礼炮 → 「2027」造型烟花 → 压轴大礼花 → 愿望语定格夜空；
- 可编辑标题、愿望语、署名（只存本地 localStorage），愿望语以夜空定格文字呈现（保存时绽放文字烟花），并放飞带湖面倒影的愿望天灯，许愿墙可回看 / 再放一次 / 删除；
- 烟花盲盒与图鉴：12 款烟花（普通 / 稀有 / 传说，含心形、七彩、金龙三款新花型），开盒即放并记录收集，集齐 12 款触发隐藏彩蛋连发；
- 新年签：输入关键词（暴富 / 上岸 / 脱单 / 平安 / 升职等）抽签，展示签级、签诗、祝福语并放签文文字烟花，记录上次签文；
- 三套主题配色平滑切换；Web Audio 实时合成音效与《Auld Lang Syne》八音盒背景音乐；
- 纯前端静态页，GitHub Actions 自动部署 GitHub Pages。

### 1.1 明确不做

- 账号、云端存储、后端接口
- 摄像头手势（本项目无 MediaPipe 依赖）
- 竖屏视频录制（后续可按需从 christmas_tree_2 的 `shortVideo.js` 移植）

---

## 2. 用户体验流程

```
打开页面
  ├─ 开场：镜头推近 + 星尘汇聚成「2026」（约 3.2s，任意点击/按键跳过）
  ├─ 默认：2026 粒子雕塑居中，相机缓慢环绕；顶部「距 2027 还有 X 天 HH:MM:SS」
  ├─ 点击雕塑 → 粒子弹开 + 涟漪；点击其他地方 → 烟花（在点击处绽放）；点击流星 → 三连许愿烟花
  ├─ 点击「跨年」→ 3-2-1 倒数 → 2026 散开 → 2027 聚拢 → 钟声 + 整场演出（约 12s；再次点击会先回到 2026 再演一遍）
  ├─ 点击「愿望」→ 编辑标题 / 愿望语 / 署名 → 保存并绽放（夜空定格文字重建 + 文字烟花 + 放飞愿望天灯）
  ├─ 长按画布不动 ≥ 0.25s → 蓄力环出现、音调上滑 → 松开在指针处放出更大烟花（蓄满为压轴大礼花）；拖动超过 14px 取消蓄力
  ├─ 点击「天灯」→ 愿望天灯 / 许愿墙：查看记录、再放一次、删除、放飞当前愿望；点击「盲盒」→ 开盒放烟花与 12 款图鉴收集；点击「抽签」→ 输入关键词抽新年签并放签文烟花
  ├─ 「散开 / 聚拢」切换年份粒子的星云形态；主题色块切换三套配色（背景 / 粒子 / 烟花 / 界面强调色）；白天 / 黑夜切换背景亮度；音乐开关；隐藏界面；视角绕湖面中心自动环绕（工具栏「暂停旋转 / 继续旋转」可开关），可拖拽旋转
  └─ 无 WebGL2 → 显示错误提示遮罩
```

**键盘快捷键**（输入框聚焦时禁用）：`X`/`T` 散开/聚拢，`H` 隐藏/显示界面，`M` 音乐，`D` 白天/黑夜，`B` 愿望面板，`L` 天灯面板，`K` 盲盒面板，`J` 新年签面板，`C` 跨年，`1/2/3` 切换主题，`Esc` 关闭面板/恢复界面。

---

## 3. 技术架构

- Vite 6 + 原生 ES Module（JSDoc 注释，无框架）
- Three.js（WebGL2）：ShaderMaterial 点精灵 / 实例化光带、EffectComposer + UnrealBloomPass + OutputPass（ACES）、Reflector 镜面湖
- Web Audio API 实时合成（无音频文件）
- localStorage 保存愿望与音乐偏好
- `node --test` 纯 Node 单测，核心逻辑抽成不依赖 DOM / three 的纯函数

### 3.1 模块

```
src/
├─ main.js                  组装模块、主题过渡、跨年演出/愿望/声音编排、开场动画（window.__newyear 调试句柄）
├─ style.css                界面样式（暗色玻璃拟态、工具栏、愿望弹窗、倒计时）
├─ core/engine.js           渲染器、相机、泛光后期、主循环、尺寸与像素比、画质档位
├─ config/
│  ├─ themes.js             3 套主题（线性空间 RGB）+ mixTheme 插值（纯函数）
│  ├─ constants.js          年份雕塑布局/包围盒、湖面范围、画质三档、pickInitialQuality（纯函数）
│  ├─ fireworkBox.js        盲盒稀有度权重、12 款烟花图鉴、pickBoxItem / sanitizeOwned / boxProgress（纯函数）
│  ├─ fortune.js            新年签签库（23 条）、关键词匹配、drawFortune（纯函数）
│  └─ year.js               targetYear / previousYear（纯函数）
├─ time/clock.js            下一个元旦、剩余毫秒、倒计时格式化（纯函数）
├─ utils/random.js          TAU、mulberry32（确定性随机）
├─ scene/
│  ├─ background.js         实拍极光照片整屏背景（cover 适配 + 相机小幅移动视差）
│  ├─ backdrop.js           夜空穹顶：渐变 + 星云 + 极光幕帘 + 闪烁星空（照片模式下隐藏）
│  ├─ mountains.js / mountainLayout.js   环湖雪山（雪线/极光染色/烟花闪光）+ 山脚暖光（照片模式下隐藏）
│  ├─ lake.js               Reflector 镜面湖（水波、涟漪、菲涅尔、倒影渐隐）
│  ├─ ripples.js            点击涟漪（粒子/湖面共享 uniform）
│  ├─ sculpture.js          年份粒子雕塑（聚拢 ↔ 星云 morph、按序号着色、闪烁）
│  ├─ yearMask.js / yearLayout.js        年份文字栅格化蒙版 + 粒子布局（纯函数）
│  ├─ fireworks.js / fireworksMath.js    实例化光带烟花：火箭 + 8 种花型 + 大礼花 + 造型烟花
│  ├─ fireworkTarget.js     点击射线 → 雕塑 / 湖面 / 天空目标（纯函数）
│  ├─ fireworksReflection.js 烟花湖面倒影（烟花单独渲染到离屏纹理，按水带翻转叠加）
│  ├─ newYearShow.js        跨年演出时间线编排
│  ├─ skyWish.js            夜空定格愿望文字 + fitFormationScale（纯函数）
│  ├─ wishLanterns.js       愿望天灯精灵群（从湖面升起，挂 layer 1 参与湖面倒影）
│  ├─ textRaster.js / textLayout.js   文字点阵采样与栅格化（文字烟花与定格文字共用）
│  ├─ smoke.js              爆炸轻烟
│  ├─ snow.js / dust.js / bokeh.js / shootingStar.js     雪、星尘、光斑、流星
├─ interaction/
│  ├─ pointerControls.js    拖拽小幅调整视角 / 滚轮与双指微调缩放 / 双击复位 / 点击判定（canClick 协调蓄力）
│  ├─ chargeMath.js         长按蓄力曲线、规模倍率、花型映射（纯函数）
│  └─ chargeFireworks.js    长按蓄力交互与蓄力环
├─ audio/soundEngine.js     Web Audio 合成音效 + 八音盒《Auld Lang Syne》
├─ storage/
│  ├─ wish.js               愿望读写与清洗（纯函数）
│  ├─ lanterns.js           许愿墙天灯记录读写、去重与清洗（纯函数）
│  ├─ collection.js         盲盒图鉴已拥有 id 读写（纯函数）
│  └─ fortune.js            上次抽签记录读写（纯函数）
└─ ui/                      toolbar / wishPanel / lanternPanel / boxPanel / fortunePanel / countdown / countdownClock
```

### 3.2 主循环与渲染

- `Engine` 维护 `updatables`，每帧 `update(dt, time)` 后 `composer.render()`；`dt` 上限 0.05s。
- 每帧顺序：ripples → lake → backdrop → mountains → dust → bokeh → snow → shootingStars → smoke → fireworks → sculpture → skyWish → controls → 主题过渡 → 演出/氛围烟花。
- 年份雕塑在顶点着色器里做公告板（相对雕塑中心的位置放进相机坐标系），相机转到任意角度都能正面看清年份；点击判定按相机的右/上基向量构造同一平面（`pickTarget` 的 `sculptureFrame`）。
- 背景：`PhotoBackground` 用全屏四边形把 `src/assets/aurora-bg.jpg` 映射成绕湖面中心的 360° 圆柱全景：水平方向按相机 yaw 平移、照片左右镜像平铺无缝衔接（每 2 倍照片视角宽度重复一次），垂直方向保持 cover 比例；滚轮 / 双指缩放时按基准距离 / 当前距离同步缩放背景（倒影蒙版坐标一起缩放），缩小时垂直方向镜像平铺无缝衔接；程序化天空、星空、雪山、镜面湖仍保留在代码中但 `visible = false`。
- 白天 / 黑夜：工具栏「黑夜 / 白天」按钮（快捷键 `D`）切换背景曝光（默认黑夜 0.15 = 白天 0.45 的 1/3，平滑过渡约 0.6s），偏好存 localStorage。
- 背景随主题着色 + 动态：片元着色器按照片亮度把暗部映射到主题夜空色、亮部映射到主题极光色（`bgMix` 控制与原照片的混合比例，随 `mixTheme` 一起插值，暖色灯光保持原样）；极光区域叠加轻微流动扭曲、漂移的竖直光柱与闪烁星点，树 / 村庄 / 湖面保持静止。
- 视角绕湖面中心：相机在湖面中心上方自动环绕（0.05 rad/s，按真实时间推进，不受帧率影响），拖拽可 360° 自由旋转，俯仰 0–0.26，缩放限制在基准距离 ±8%；背景全景随视角同步旋转。
- 泛光 `UnrealBloomPass(res, 0.55, 0.45, 1.05)`：阈值 1.05 让照片高光不触发泛光，只让 HDR 粒子与烟花发光；画质预设里 `bloomScale` 固定 1.0（低分辨率 mip 会把亮点放大成方块）。
- 页面隐藏时暂停渲染并挂起音频。

### 3.3 烟花（fireworks.js）

- 12000 粒子固定池，CPU 更新位置/速度/寿命；GPU 用 `InstancedBufferGeometry`，每颗粒子是一条沿速度方向拉伸的屏幕空间光带（尾端 → 头部胶囊），形状在片元里用胶囊 SDF 裁剪成圆形光带。
- 顶点着色器把 `position.x → 垂直方向`、`position.y → 速度方向`，该映射会翻转三角形绕序，材质必须 `side: THREE.DoubleSide`（否则全部被背面剔除）。
- 生命周期：白热（`hotFlash`，`uHotBoost` 控制过曝强度）→ 本色 → 暗红余烬（`emberMix`）并碎出余烬子粒子；十字裂变（`splitSchedule`）。
- 花型：牡丹 peony / 圆环 ring / 垂柳 willow / 双层 double / 星屑爆 crackle / 频闪 strobe / 十字裂变 crossette / 棕榈 palm，压轴大礼花 grand；盲盒专属：心动玫瑰 heart（相机平面心形曲线）/ 七彩祥云 rainbow（色相环逐粒子上色）/ 金龙献瑞 golden（全金组合）；另有文字造型 `launchText`（相机基向量摆点、定格后散开）。
- 规模倍率：`launchAt(target, style, { scale })` 为单发火箭携带 `scale`，爆炸时通过 `burstScale` 缩放粒子数量（含上限）、速度、尺寸、寿命与爆心特效；长按蓄力按 `chargeScale(power) = 1 + 1.1 * power` 调用。
- 爆心特效：闪光 + 冲击环（`fx` 小池）+ 轻烟 + `mountains.flash(color)` 染亮雪山；`onExplode` 按距离延迟播放爆炸声（`soundDelay`）。
- 湖面倒影：烟花网格、爆心特效与流星同时挂在 layer 1，每帧用主相机只渲染 layer 1 到半分辨率 HDR 离屏纹理；全屏叠加层按照片湖面水体蒙版（`src/assets/aurora-water-mask.png`，与照片同坐标，随全景旋转对齐）把纹理纵向翻转压进照片的水面，叠加水波晃动、纵向/横向多采样模糊与边缘渐隐，加色混合回主画面（不触发泛光阈值以外的额外泛光，随 OutputPass 一起色调映射）。
- 加色混合下片元输出 `vec4(col * intensity, 1.0)`：alpha 恒为 1，避免 `intensity²` 把峰值推到过曝。

### 3.4 跨年演出（newYearShow.js）

| 时间 | 事件 |
|---|---|
| 倒数 3-2-1 | 居中大数字 + 滴答声 |
| 倒数结束 | 2026 散成星云 → 换成 2027 布局 → 聚拢成 2027 → 涟漪 + 钟声 |
| 0–1.46s | 开场礼炮：9 发不同花型左右交替升空 |
| 2.4s | 「2027」文字造型烟花 |
| 2.4–5.6s | 两侧持续烘托（willow / ring / peony / double / crackle / strobe / crossette / palm） |
| 6.6s | 压轴大礼花在夜空正中炸开 |
| 7.33s | 压轴礼花爆心迸出的火星汇聚成愿望语 + 署名（`SkyWish.reveal`），定格 1 秒后淡出消失 |
| 7.6–10.25s | 两侧柔和伴放 |
| 11.8s | 演出结束，按钮回到「跨年」 |

### 3.5 愿望与主题

- `wish.js`：`sanitizeWish` 去空白、限长（标题 24 / 愿望语 24 / 署名 16）、空值回退默认；`loadWish/saveWish` 容忍损坏 JSON 与隐私模式。
- `textRaster.js`：离屏 canvas 栅格化（衬线 700 字重、step 2 采样）→ 归一化点阵，文字烟花与定格文字共用。
- 主题：`THEMES` 三套（鎏金红 / 紫霞星夜 / 极光冰蓝），`mixTheme` 在 0.9s 内插值整套配色并逐帧分发到照片背景（重新着色）、年份雕塑、烟花、粒子与界面强调色。背景配色：鎏金红 `skyTop [0.03, 0.008, 0.014]`、极光金 `[1.0, 0.52, 0.1]` → 红 `[0.95, 0.16, 0.12]`；紫霞星夜青绿 → 紫罗兰；极光冰蓝青 → 蓝。

### 3.6 音频

- 全部 Web Audio 实时合成：水波、升空呼啸、爆炸轰鸣 + 噼啪 + 回响、倒数滴答、跨年钟声；蓄力上滑音 + 发射短音、新年签风铃、天灯两音钟、盲盒按稀有度区分的开盒音。
- 背景音乐：八音盒音色 + 铺底和弦 + 低音演奏公有领域传统旋律《Auld Lang Syne》，65 拍循环，`setInterval` 提前 0.5s 调度。
- 浏览器自动播放策略：首次交互解锁 AudioContext；音乐偏好存 localStorage。

---

## 4. 性能与适配

- 画质三档（`QUALITY_PRESETS`）：按移动端 / 省流量 / CPU 核心数选择粒子数量与 DPR 上限（`pickInitialQuality`）。
- 窄屏自动拉远相机（`PointerControls.setAspect`），竖屏时文字与造型烟花按视口宽度等比缩放。
- 全屏天空 shader 每帧执行（含反射相机二次渲染），噪声函数保持轻量。

---

## 5. 测试

`npm test`（`node --test tests/*.test.mjs`）覆盖纯函数与回归项：

- `scene.test.mjs`：主题配置与插值、画质档位、随机数、年份布局、山脊布局、山脚灯火、文字蒙版采样
- `fireworks.test.mjs`：烟花数学函数、点击目标判定、涟漪参数
- `wish.test.mjs`：愿望清洗/存储、定格文字缩放
- `clock.test.mjs`：跨年倒计时与年份计算
- `audio.test.mjs`：旋律/和弦数据完整性、无 AudioContext 时安全构造
- `charge.test.mjs`：蓄力曲线、规模倍率、花型边界与蓄力模块静态回归
- `lanterns.test.mjs`：天灯记录清洗/去重/上限/存储、许愿墙面板与天灯场景模块静态回归
- `box.test.mjs`：12 款图鉴配置完整性、盲盒权重分布、已拥有 id 存储与面板静态回归
- `fortune.test.mjs`：签库完整性、关键词匹配、抽签去重、上次签文存储与面板静态回归
- `smoke.test.mjs`：package.json / index.html、烟花着色器回归（双面渲染、无调试残留）、照片全景背景与自动旋转回归、倒影回归、第一梯队互动玩法集成回归

浏览器实测用 Playwright + `window.__newyear` 调试句柄（截图、读取/驱动各模块）。

---

## 6. 已知限制 / 后续

- 背景是单张横图：360° 环绕时左右镜像平铺重复；竖屏下水平只显示照片中间约 1/3。
- 3D 镜面湖与程序化天空 / 雪山已隐藏：烟花有湖面倒影（照片水带叠加层），年份雕塑暂无倒影。
- 移动端真机与性能自动降档尚未实测。
- 竖屏视频录制导出未实现。
- 真实零点自动演出、分享海报 / 录屏、烟花音阶演奏、摇一摇烟花雨等后续玩法尚未实现（见 `docs/INTERACTIONS.md` 之外的讨论记录）。
- 愿望天灯与许愿墙数据仅保存在本机 localStorage，不做多端同步。
