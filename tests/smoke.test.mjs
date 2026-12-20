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
  for (const id of ['btn-cross', 'btn-wish', 'btn-mode', 'btn-music', 'wish-modal', 'countdown']) {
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
