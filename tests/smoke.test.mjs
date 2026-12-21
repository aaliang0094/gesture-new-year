import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('package.json 声明了基础脚本与依赖', async () => {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.type, 'module');
  assert.ok(pkg.scripts.dev);
  assert.ok(pkg.scripts.build);
  assert.ok(pkg.scripts.test);
  assert.ok(pkg.dependencies.three);
});

test('index.html 包含入口挂载点与主要控件', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="scene"/);
  assert.match(html, /src="\/src\/main\.js"/);
  for (const id of ['btn-cross', 'btn-wish', 'btn-mode', 'btn-music', 'btn-day', 'btn-rotate', 'wish-modal', 'countdown']) {
    assert.match(html, new RegExp(`id="${id}"`), `缺少 #${id}`);
  }
});

test('烟花片元着色器保留圆形光带形状且粒子材质双面渲染', async () => {
  const src = await readFile(new URL('../src/scene/fireworks.js', import.meta.url), 'utf8');
  // 回归：局部坐标映射会翻转三角形绕序，必须双面渲染，否则粒子被背面剔除
  assert.match(src, /side:\s*THREE\.DoubleSide/);
  // 回归：不能残留调试用的纯色 return
  assert.doesNotMatch(src, /gl_FragColor = vec4\(0\.05, 1\.0, 0\.2, 1\.0\)/);
  assert.match(src, /if \(d > 1\.0\) discard;/);
});

test('年份雕塑始终面向相机，且不再显示湖面粒子文字', async () => {
  const sculpture = await readFile(new URL('../src/scene/sculpture.js', import.meta.url), 'utf8');
  // 回归：公告板变换放在相机坐标系，旋转视角后年份仍可读
  assert.match(sculpture, /uniform float uCenterY;/);
  assert.match(sculpture, /viewMatrix \* vec4\(center, 1\.0\) \+ vec4\(q\.x, q\.y, q\.z, 0\.0\)/);

  const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.doesNotMatch(main, /TextParticles/);
  // 回归：每次点击跨年都先回到旧年份，保证 2026 → 2027
  assert.match(main, /sculpture\.snapTo\(prevYear, layoutPrev\)/);
});

test('照片全景背景 + 绕湖面中心自动旋转回归', async () => {
  const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /new PhotoBackground\(/);
  // 照片自带天空 / 雪山 / 湖面：程序化对应部分隐藏
  assert.match(main, /backdrop\.sky\.visible = false/);
  assert.match(main, /mountains\.mesh\.visible = false/);
  assert.match(main, /lake\.reflector\.visible = false/);

  const controls = await readFile(new URL('../src/interaction/pointerControls.js', import.meta.url), 'utf8');
  assert.match(controls, /this\.autoRotate = true/);
  assert.doesNotMatch(controls, /yawLimit/);

  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  // 提供「暂停旋转 / 继续旋转」按钮，可随时恢复自动环绕
  assert.match(html, /id="btn-rotate"/);

  const bg = await readFile(new URL('../src/scene/background.js', import.meta.url), 'utf8');
  // 水平方向圆柱全景（随 yaw 旋转、左右镜像平铺无缝）
  assert.match(bg, /uPhotoAngle/);
  assert.match(bg, /uZoom/);
  assert.match(bg, /1\.0 - abs\(mod\(t, 2\.0\) - 1\.0\)/);
  assert.match(bg, /texture\.colorSpace = THREE\.SRGBColorSpace/);
  // 背景随主题着色 + 动态流动
  assert.match(bg, /uThemeMix/);
  assert.match(bg, /uTime/);
  assert.match(main, /background\.setTheme\(theme\)/);
  // 白天 / 黑夜：背景曝光平滑切换
  assert.match(bg, /setDaylight\(on\)/);
  assert.match(main, /handleDaylight/);
  assert.match(main, /background\.setDaylight\(daylight\)/);
});

test('烟花湖面倒影回归', async () => {
  const fireworks = await readFile(new URL('../src/scene/fireworks.js', import.meta.url), 'utf8');
  assert.match(fireworks, /this\.mesh\.layers\.enable\(1\)/);
  const meteor = await readFile(new URL('../src/scene/shootingStar.js', import.meta.url), 'utf8');
  assert.match(meteor, /mesh\.layers\.enable\(1\)/);

  const refl = await readFile(new URL('../src/scene/fireworksReflection.js', import.meta.url), 'utf8');
  assert.match(refl, /camera\.layers\.set\(1\)/);
  assert.match(refl, /uMask/);
  assert.match(refl, /aurora-water-mask/);

  const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /new FireworksReflection\(/);
  assert.match(main, /reflection\.render\(engine\.renderer, engine\.scene, engine\.camera\)/);
});

test('第一梯队互动玩法集成回归', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  for (const id of [
    'btn-lantern',
    'btn-box',
    'btn-fortune',
    'lantern-modal',
    'lantern-list',
    'box-modal',
    'box-grid',
    'fortune-modal',
    'fortune-keyword',
  ]) {
    assert.match(html, new RegExp(`id="${id}"`), `缺少 #${id}`);
  }

  const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /new ChargeFireworks\(/);
  assert.match(main, /launchAt\(point, chargedStyle\(power\), \{ scale: chargeScale\(power\) \}\)/);
  assert.match(main, /canClick: \(\) => !charge\.blocksClick/);
  assert.match(main, /new WishLanterns\(/);
  assert.match(main, /new LanternPanel\(/);
  assert.match(main, /new BoxPanel\(/);
  assert.match(main, /new FortunePanel\(/);
  // 长按蓄力不触发普通点击
  const controls = await readFile(new URL('../src/interaction/pointerControls.js', import.meta.url), 'utf8');
  assert.match(controls, /canClick/);

  // 新增花型（盲盒稀有 / 传说款）与规模倍率支持
  const fw = await readFile(new URL('../src/scene/fireworks.js', import.meta.url), 'utf8');
  assert.match(fw, /_burstHeart\(x, y, z\)/);
  assert.match(fw, /_burstRainbow\(x, y, z\)/);
  assert.match(fw, /_burstGolden\(x, y, z\)/);
  assert.match(fw, /launchAt\(target, style = null, \{ scale = 1 \} = \{\}\)/);

  // 天灯挂 layer 1 参与湖面倒影
  const lanterns = await readFile(new URL('../src/scene/wishLanterns.js', import.meta.url), 'utf8');
  assert.match(lanterns, /layers\.enable\(1\)/);

  const toolbar = await readFile(new URL('../src/ui/toolbar.js', import.meta.url), 'utf8');
  assert.match(toolbar, /onLantern/);
  const sound = await readFile(new URL('../src/audio/soundEngine.js', import.meta.url), 'utf8');
  for (const fn of ['startCharge', 'setCharge', 'stopCharge', 'playFortune', 'playLantern', 'playBox']) {
    assert.match(sound, new RegExp(`${fn}\\(`), `缺少音效 ${fn}`);
  }
});
