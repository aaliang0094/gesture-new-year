# 2027 跨年 · 愿望烟花

一个打开网页就能玩的 3D 粒子跨年互动页：极光照片全景背景、点击 / 长按放烟花、一键跨年演出、愿望定格夜空、祝福天灯、烟花盲盒与随机新年签。

- **在线体验**：https://aaliang0094.github.io/gesture-new-year/
- **开发设计文档**：[docs/DESIGN.md](./docs/DESIGN.md)
- **互动玩法设计**：[docs/INTERACTIONS.md](./docs/INTERACTIONS.md)
- **第三方声明**：[THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)

## 功能

| 模块 | 内容 |
|---|---|
| 3D 场景 | 实拍极光照片 360° 圆柱全景背景（随视角自动旋转、随主题着色、极光动态流动）、飘雪、星尘、光斑、流星、轻烟、Bloom 泛光；视角绕湖面中心自动环绕，可拖拽旋转 |
| 点击互动 | 点击天空放烟花（8 种花型轮换，在点击处绽放，湖面带烟花倒影）、点击照片湖面从水面喷起金色烟花喷泉 + 多圈涟漪、长按蓄力发射更大礼花（蓄满放压轴大礼花）、点击流星触发三连许愿烟花 |
| 烟花音阶 | 点击天空（或长按蓄力松手）按屏幕高度触发 F 大调五声音阶音高，越靠上音越高 |
| 跨年演出 | 3-2-1 倒数 → 钟声 + 湖面涟漪 → 开场礼炮 → 「2027」文字烟花 → 压轴大礼花 + 金色烟花瀑布从天空倾泻 + 愿望语与署名定格（1 秒后淡出） |
| 愿望 | 编辑标题 / 愿望语 / 署名（仅存本地 localStorage），夜空定格文字 + 文字烟花 |
| 天灯 | 点击「天灯」直接放飞一盏孔明灯：灯下挂着写有随机祝福语（平安喜乐 / 步步高升 / 新年快乐…）的飘扬布幡，从湖面升起带倒影，飘向上空淡出 |
| 烟花盲盒 | 点击「盲盒」直接在屏幕左侧绽放一款随机烟花（12 款：普通 / 稀有 / 传说，含心形、七彩、金龙三款新花型），底部轻提示款名与图鉴进度，集齐 12 款触发隐藏彩蛋连发 |
| 新年签 | 点击「抽签」直接随机弹出祝福签（签级、签名、签诗与祝福语，自动淡出），同时放出签文文字烟花，连续抽签不重复 |
| 主题 | 鎏金红 / 紫霞星夜 / 极光冰蓝，0.9 秒平滑过渡 |
| 音频 | Web Audio 实时合成音效与八音盒《Auld Lang Syne》背景音乐（无外部音频文件）；音乐播放时烟花随节拍左右交替自动发射，关闭后恢复随机氛围烟花 |
| 界面 | 顶部跨年倒计时、工具栏（含白天 / 黑夜背景亮度切换）、键盘快捷键、隐藏界面（方便录屏） |

**快捷键**：`C` 跨年 · `B` 愿望 · `L` 天灯 · `K` 盲盒 · `J` 抽签 · `M` 音乐 · `D` 白天/黑夜 · `H` 隐藏界面 · `1/2/3` 主题 · `Esc` 关闭。

## 本地运行

```bash
npm install
npm run dev      # http://127.0.0.1:5173
npm test         # 单元测试（node --test）
npm run build    # 生产构建，输出到 dist/
```

## 技术栈

- [Vite](https://vitejs.dev/) 6 + 原生 ES Module JavaScript
- [Three.js](https://threejs.org/)（WebGL2、ShaderMaterial、EffectComposer + UnrealBloomPass、Reflector）
- Web Audio API 实时合成
- GitHub Actions 自动部署 GitHub Pages（`.github/workflows/deploy.yml`）

## 目录结构

```
src/            源码（core / config / scene / interaction / audio / storage / ui / time / utils）
tests/          单元测试（纯 Node，无浏览器依赖）
docs/           设计文档
.github/        GitHub Actions 部署工作流
```

## 隐私

愿望内容与音乐偏好只保存在浏览器 localStorage，不上传任何服务器。

## 许可证

[MIT](./LICENSE)
