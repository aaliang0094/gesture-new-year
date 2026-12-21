# 2027 跨年 · 愿望烟花

一个打开网页就能玩的 3D 粒子跨年互动页：极光照片全景背景、粒子年份大字、点击放烟花、一键跨年演出、愿望定格夜空。

- **在线体验**：https://aaliang0094.github.io/gesture-new-year/
- **开发设计文档**：[docs/DESIGN.md](./docs/DESIGN.md)
- **第三方声明**：[THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)

## 功能

| 模块 | 内容 |
|---|---|
| 3D 场景 | 实拍极光照片 360° 圆柱全景背景（随视角自动旋转、随主题着色、极光动态流动）、飘雪、星尘、光斑、流星、轻烟、Bloom 泛光；视角绕湖面中心自动环绕，可拖拽旋转 |
| 年份雕塑 | 粒子「2026」；点击跨年后散成星云重组成「2027」，可手动散开 / 聚拢 |
| 点击互动 | 点击任意位置放烟花（8 种花型轮换，在点击处绽放，湖面带烟花倒影）、点击年份雕塑起涟漪并弹开粒子、点击流星触发三连许愿烟花 |
| 跨年演出 | 3-2-1 倒数 → 年份变形 + 钟声 → 开场礼炮 → 「2027」文字烟花 → 压轴大礼花爆心迸出愿望语与署名（定格 1 秒后淡出消失） |
| 愿望 | 编辑标题 / 愿望语 / 署名（仅存本地 localStorage），夜空定格文字 + 文字烟花 |
| 主题 | 鎏金红 / 紫霞星夜 / 极光冰蓝，0.9 秒平滑过渡 |
| 音频 | Web Audio 实时合成音效与八音盒《Auld Lang Syne》背景音乐（无外部音频文件） |
| 界面 | 顶部跨年倒计时、工具栏（含白天 / 黑夜背景亮度切换）、键盘快捷键、隐藏界面（方便录屏） |

**快捷键**：`X` 散开/聚拢 · `C` 跨年 · `B` 愿望 · `M` 音乐 · `D` 白天/黑夜 · `H` 隐藏界面 · `1/2/3` 主题 · `Esc` 关闭。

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
