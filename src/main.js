import './style.css';
import * as THREE from 'three';
import { Engine } from './core/engine.js';
import { Backdrop } from './scene/backdrop.js';
import { Lake } from './scene/lake.js';
import { Ripples } from './scene/ripples.js';
import { Dust } from './scene/dust.js';
import { Bokeh } from './scene/bokeh.js';
import { Snow } from './scene/snow.js';
import { ShootingStars } from './scene/shootingStar.js';
import { Mountains } from './scene/mountains.js';
import { Fireworks, STYLE_LIST } from './scene/fireworks.js';
import { Smoke } from './scene/smoke.js';
import { Sculpture } from './scene/sculpture.js';
import { SkyWish } from './scene/skyWish.js';
import { NewYearShow } from './scene/newYearShow.js';
import { rasterYearMask } from './scene/yearMask.js';
import { generateYearLayout } from './scene/yearLayout.js';
import { pickTarget } from './scene/fireworkTarget.js';
import { soundDelay } from './scene/fireworksMath.js';
import { rasterizeWishSample } from './scene/textRaster.js';
import { PhotoBackground } from './scene/background.js';
import { FireworksReflection } from './scene/fireworksReflection.js';
import { WishLanterns } from './scene/wishLanterns.js';
import auroraBgUrl from './assets/aurora-bg.jpg';
import { PointerControls } from './interaction/pointerControls.js';
import { ChargeFireworks } from './interaction/chargeFireworks.js';
import { chargeScale, chargedStyle } from './interaction/chargeMath.js';
import { Toolbar } from './ui/toolbar.js';
import { Countdown } from './ui/countdown.js';
import { CountdownClock } from './ui/countdownClock.js';
import { WishPanel } from './ui/wishPanel.js';
import { LanternPanel } from './ui/lanternPanel.js';
import { BoxPanel } from './ui/boxPanel.js';
import { FortunePanel } from './ui/fortunePanel.js';
import { SoundEngine } from './audio/soundEngine.js';
import { loadWish, saveWish, sanitizeWish } from './storage/wish.js';
import { loadLanterns, saveLanterns, addLantern, removeLantern } from './storage/lanterns.js';
import { loadOwned, saveOwned, markOwned } from './storage/collection.js';
import { loadLastFortune, saveLastFortune } from './storage/fortune.js';
import { pickBoxItem, boxProgress } from './config/fireworkBox.js';
import { FORTUNES, drawFortune, sanitizeKeyword } from './config/fortune.js';
import { THEMES, THEME_ORDER, mixTheme } from './config/themes.js';
import { YEAR_LAYOUT, QUALITY_PRESETS, pickInitialQuality, SCULPTURE_BOUNDS } from './config/constants.js';
import { targetYear, previousYear } from './config/year.js';

const canvas = document.getElementById('scene');
const errorOverlay = document.getElementById('error-overlay');
const errorText = document.getElementById('error-text');
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

function showError(message) {
  errorText.textContent = message;
  errorOverlay.classList.remove('hidden');
}

const smooth = (t) => t * t * (3 - 2 * t);

function start() {
  const mobile =
    window.matchMedia('(pointer: coarse)').matches ||
    Math.min(window.innerWidth, window.innerHeight) < 640;
  const qualityId = pickInitialQuality({
    mobile,
    cores: navigator.hardwareConcurrency || 4,
    saveData: Boolean(navigator.connection?.saveData),
  });
  const preset = QUALITY_PRESETS[qualityId];
  const sculptureCount = Math.round(preset.sculptureParticles * (mobile ? preset.mobileScale : 1));

  const year = targetYear(new Date());
  const prevYear = previousYear(year);
  const yearStr = String(year);
  const prevYearStr = String(prevYear);

  const engine = new Engine(canvas, { onError: showError });
  engine.setQuality(preset);

  // 背景：实拍极光照片整屏铺底（cover 适配 + 相机小幅转动视差）
  const background = new PhotoBackground(engine.scene, auroraBgUrl);
  background.setViewport(engine.width, engine.height);

  const ripples = new Ripples(engine.scene);
  const lake = new Lake(engine.scene, {
    width: engine.width,
    height: engine.height,
    pixelRatio: engine.pixelRatio,
    rippleUniforms: ripples.uniforms,
  });
  const backdrop = new Backdrop(engine.scene, {
    starCount: preset.starCount,
    pixelRatio: engine.pixelRatio,
    camera: engine.camera,
  });
  const mountains = new Mountains(engine.scene);
  // 照片背景自带天空、雪山与湖面，隐藏程序化场景的对应部分
  backdrop.sky.visible = false;
  backdrop.stars.visible = false;
  mountains.mesh.visible = false;
  mountains.lightPoints.visible = false;
  lake.reflector.visible = false;
  const dust = new Dust(engine.scene, {
    count: Math.round(preset.dustCount * 0.45 * (mobile ? 0.6 : 1)),
    pixelRatio: engine.pixelRatio,
    rippleUniforms: ripples.uniforms,
  });
  const bokeh = new Bokeh(engine.scene, { count: preset.bokehCount, pixelRatio: engine.pixelRatio });
  const snow = new Snow(engine.scene, { count: preset.snowCount, pixelRatio: engine.pixelRatio });
  const sound = new SoundEngine();
  const shootingStars = new ShootingStars(engine.scene);
  const smoke = new Smoke(engine.scene);

  // ---------- 粒子年份雕塑：2026 ↔ 2027 ----------
  const makeLayout = (text) => {
    const { mask, width, height } = rasterYearMask(text);
    return generateYearLayout(sculptureCount, { mask, width, height, ...YEAR_LAYOUT });
  };
  const layoutPrev = makeLayout(prevYearStr);
  const layoutTarget = makeLayout(yearStr);
  const sculpture = new Sculpture(engine.scene, {
    count: sculptureCount,
    layout: layoutPrev,
    pixelRatio: engine.pixelRatio,
    rippleUniforms: ripples.uniforms,
    centerY: YEAR_LAYOUT.centerY,
  });
  sculpture.year = prevYear;

  const skyWish = new SkyWish(engine.scene, { pixelRatio: engine.pixelRatio });

  // ---------- 烟花：真实感光丝拖尾 + 爆炸传色给雪山与声音 ----------
  let mountainsRef = mountains;
  const fireworks = new Fireworks(engine.scene, {
    pixelRatio: engine.pixelRatio,
    smoke,
    onLaunch: () => sound.playLaunch(),
    onExplode: (color, pos) => {
      mountainsRef.flash(color, 0.25);
      const dist = engine.camera.position.distanceTo(new THREE.Vector3(pos.x, pos.y, pos.z));
      const delay = soundDelay(dist) * 1000;
      setTimeout(() => sound.playExplosion(), delay);
    },
  });
  fireworks.camera = engine.camera;
  fireworks.setViewport(engine.width, engine.height, engine.pixelRatio);
  // 烟花在湖面的倒影（单独渲染烟花层后按水带翻转叠加）
  const reflection = new FireworksReflection(engine.scene, { pixelRatio: engine.pixelRatio });
  reflection.setViewport(engine.width, engine.height, engine.pixelRatio);
  // 愿望天灯：从湖面升起，挂 layer 1 供倒影渲染
  const wishLanterns = new WishLanterns(engine.scene, { pixelRatio: engine.pixelRatio });

  // ---------- 愿望：输入 → 湖面粒子文字 + 愿望文字烟花 + 夜空定格 ----------
  const brandEl = document.querySelector('.brand');
  const titleEl = document.querySelector('.eyebrow');
  document.title = `${yearStr} 跨年 · 愿望烟花`;
  if (titleEl) titleEl.textContent = `Happy New Year ${yearStr}`;

  let wish = sanitizeWish(loadWish());
  if (wish.greeting === '2027 新年快乐' && yearStr !== '2027') wish.greeting = `${yearStr} 新年快乐`;

  const rasterWish = () => {
    try {
      return rasterizeWishSample(wish.message, wish.from);
    } catch (err) {
      console.warn('愿望点阵生成失败：', err);
      return null;
    }
  };
  const launchWishFirework = () => {
    const sample = rasterWish();
    if (sample && sample.count > 0) fireworks.launchText(sample);
  };

  const applyWish = (next) => {
    wish = sanitizeWish(next);
    brandEl.textContent = wish.greeting;
    document.title = `${wish.greeting} · 愿望烟花`;
    skyWish.setWish(wish);
    return wish;
  };
  applyWish(wish);

  // ---------- 愿望天灯与许愿墙 ----------
  let lanternList = loadLanterns();
  let lanternPanel = null;
  const recordLantern = (item) => {
    lanternList = addLantern(lanternList, { message: item.message, from: item.from });
    saveLanterns(lanternList);
    wishLanterns.release({ message: item.message, from: item.from });
    lanternPanel?.setList(lanternList);
    sound.playLantern();
  };

  const saveAndApplyWish = (next, { blossom = false, lantern = true } = {}) => {
    applyWish(next);
    saveWish(wish);
    wishPanel.setValue(wish);
    if (blossom) {
      launchWishFirework();
      // 保存愿望时同步放飞一盏天灯并记录到许愿墙（恢复默认不记录）
      if (lantern) recordLantern(wish);
    }
  };

  // ---------- 点击交互 ----------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let skyStyleIdx = 0;

  const triggerMeteorWish = (pos) => {
    const stage = { x: clamp(pos.x, -7, 7), y: clamp(pos.y, 7.2, 12.5), z: clamp(pos.z, -6, 2) };
    fireworks.launchAt(stage, 'ring');
    sound.playRipple();
    setTimeout(() => {
      fireworks.launchAt({ x: clamp(stage.x - 3.4, -8, 8), y: clamp(stage.y - 0.8, 7.2, 12.5), z: stage.z }, 'crackle');
    }, 160);
    setTimeout(() => {
      fireworks.launchAt({ x: clamp(stage.x + 3.4, -8, 8), y: clamp(stage.y + 0.5, 7.2, 12.5), z: stage.z }, 'peony');
    }, 320);
  };

  const handleClick = (clientX, clientY) => {
    const meteor = shootingStars.pick(clientX, clientY, canvas, engine.camera);
    if (meteor) {
      triggerMeteorWish(meteor);
      return;
    }
    const rect = canvas.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, engine.camera);
    const halfW = Math.min(11.5, Math.max(2.6, 7.2 * engine.aspect));
    // 年份雕塑始终面向相机：按相机的右/上基向量构造判定平面
    engine.camera.updateMatrixWorld();
    const ce = engine.camera.matrixWorld.elements;
    const target = pickTarget(raycaster.ray.origin, raycaster.ray.direction, {
      sculptureFrame: {
        center: { x: 0, y: YEAR_LAYOUT.centerY, z: 0 },
        right: { x: ce[0], y: ce[1], z: ce[2] },
        up: { x: ce[4], y: ce[5], z: ce[6] },
        halfW: SCULPTURE_BOUNDS.maxX,
        halfH: (SCULPTURE_BOUNDS.maxY - SCULPTURE_BOUNDS.minY) / 2,
      },
      lakeRadius: 0,
      skyHalfW: halfW,
      skyRight: { x: ce[0], y: ce[1], z: ce[2] },
    });
    if (target.kind === 'sculpture') {
      ripples.spawn(new THREE.Vector3(target.point.x, target.point.y, target.point.z), 1.35);
      sound.playRipple();
    } else {
      const style = STYLE_LIST[skyStyleIdx++ % STYLE_LIST.length];
      fireworks.launchAt(target.point, style);
    }
  };

  /** 长按蓄力松手：把屏幕位置换算成天空舞台点（不判定雕塑，直接按天空夹取） */
  const pickSkyPoint = (clientX, clientY) => {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, engine.camera);
    const halfW = Math.min(11.5, Math.max(2.6, 7.2 * engine.aspect));
    engine.camera.updateMatrixWorld();
    const ce = engine.camera.matrixWorld.elements;
    const target = pickTarget(raycaster.ray.origin, raycaster.ray.direction, {
      sculptureFrame: null,
      lakeRadius: 0,
      skyHalfW: halfW,
      skyRight: { x: ce[0], y: ce[1], z: ce[2] },
    });
    return target.point;
  };

  const charge = new ChargeFireworks(canvas, {
    onStart: () => sound.startCharge(),
    onProgress: (power) => sound.setCharge(power),
    onRelease: ({ clientX, clientY, power }) => {
      sound.stopCharge(true);
      const point = pickSkyPoint(clientX, clientY);
      fireworks.launchAt(point, chargedStyle(power), { scale: chargeScale(power) });
    },
    onCancel: () => sound.stopCharge(false),
  });

  const controls = new PointerControls(canvas, engine.camera, {
    onClick: handleClick,
    canClick: () => !charge.blocksClick,
  });
  controls.setAspect(engine.aspect);

  engine.add(ripples);
  engine.add(lake);
  engine.add(backdrop);
  engine.add(mountains);
  engine.add(dust);
  engine.add(bokeh);
  engine.add(snow);
  engine.add(shootingStars);
  engine.add(smoke);
  engine.add(fireworks);
  engine.add(wishLanterns);
  engine.add(sculpture);
  engine.add({ update: (dt, time) => skyWish.update(dt, time, engine.camera) });
  engine.add(controls);
  engine.add({
    update: (dt, time) => {
      background.setTime(time, dt);
      background.updateView(engine.camera, controls.yaw, controls.pitch, controls.baseDistance / controls.distance);
      reflection.setTime(time);
      reflection.updateView(background.uniforms, controls.yaw, controls.pitch);
      reflection.render(engine.renderer, engine.scene, engine.camera);
    },
  });

  // ---------- 主题状态与平滑过渡 ----------
  let themeFrom = THEMES[THEME_ORDER[0]];
  let themeTo = themeFrom;
  let themeCurrent = themeFrom;
  let themeT = 1;
  const THEME_DURATION = 0.9;

  const applyTheme = (theme) => {
    sculpture.setPalette(theme.palette);
    dust.setPalette(theme.palette);
    bokeh.setPalette(theme.palette);
    backdrop.setColors(theme);
    snow.setColor(theme.snow);
    shootingStars.setColors(theme);
    ripples.setColor(theme.star);
    lake.setTheme(theme);
    mountains.setTheme(theme);
    smoke.setTheme(theme);
    fireworks.setPalette(theme.palette, theme.star);
    skyWish.setPalette(theme.palette);
    wishLanterns.setTheme(theme);
    background.setTheme(theme);
    const root = document.documentElement.style;
    root.setProperty('--accent', theme.accent);
    root.setProperty('--accent-soft', theme.accentSoft);
    root.setProperty('--text', theme.textColor);
    root.setProperty('--text-glow', theme.textShadow);
  };
  applyTheme(themeCurrent);

  engine.add({
    update(dt) {
      if (themeT >= 1) return;
      themeT = Math.min(1, themeT + dt / THEME_DURATION);
      themeCurrent = mixTheme(themeFrom, themeTo, smooth(themeT));
      applyTheme(themeCurrent);
    },
  });

  let mode = 'year';
  const setMode = (next) => {
    mode = next;
    sculpture.setMorphTarget(next === 'scatter' ? 1 : 0);
    toolbar.setMode(next);
  };
  const setTheme = (id) => {
    if (!THEMES[id] || (id === themeTo.id && themeT >= 1)) return;
    themeFrom = themeCurrent;
    themeTo = THEMES[id];
    themeT = 0;
    toolbar.setTheme(id);
  };

  // ---------- 跨年演出 ----------
  const countdown = new Countdown(document.getElementById('countdown'), document.getElementById('countdown-num'));
  let showState = 'idle';
  const show = new NewYearShow({
    fireworks,
    skyWish,
    onStateChange: (s) => {
      showState = s;
      toolbar.setShowState(s);
    },
  });
  engine.add({ update: (dt) => show.update(dt) });

  const handleCrossYear = () => {
    if (showState === 'playing') {
      show.stop();
      return;
    }
    if (showState === 'counting') {
      countdown.cancel();
      const cancelled = sculpture.pending ? sculpture.cancelMorph() : true;
      if (cancelled) {
        showState = 'idle';
        toolbar.setShowState('idle');
      }
      return;
    }
    if (sculpture.pending) return;

    // 已跨过年（雕塑显示新年份）时先回到旧年份，保证每次点击都演出 2026 → 2027
    if (sculpture.year !== prevYear) {
      sculpture.snapTo(prevYear, layoutPrev);
      setMode('year');
    }

    const { yearSample } = show.prepare(wish, year);
    const begin = () => {
      if (sculpture.year !== year) {
        // 2026 散开成星云 → 重组成 2027 → 涟漪 + 钟声 → 开场礼炮 → 压轴礼花 → 愿望定格
        sculpture.morphTo(year, layoutTarget, () => {
          ripples.spawn(new THREE.Vector3(0, 0.6, 0), 1.2);
          ripples.spawn(new THREE.Vector3(0, YEAR_LAYOUT.centerY, 0), 0.9);
          sound.playBell();
          show.start({ yearSample });
        });
      } else {
        show.start({ yearSample });
      }
    };

    if (sculpture.year !== year) {
      showState = 'counting';
      toolbar.setShowState('counting');
      countdown.start(
        3,
        () => {
          if (showState !== 'counting') return;
          begin();
        },
        () => sound.playTick()
      );
    } else {
      begin();
    }
  };

  // ---------- 声音与音乐 ----------
  const MUSIC_KEY = 'newyear-music';
  const savedMusic = (() => {
    try {
      return localStorage.getItem(MUSIC_KEY) === 'on';
    } catch {
      return false;
    }
  })();
  let musicOn = false;
  let autoStartPending = savedMusic;
  const stopFirstGestureWatch = () => {
    window.removeEventListener('pointerdown', onFirstGesture);
    window.removeEventListener('keydown', onFirstGesture);
  };
  const handleMusic = () => {
    autoStartPending = false;
    stopFirstGestureWatch();
    sound.unlock();
    musicOn = sound.toggleMusic();
    toolbar.setMusic(musicOn);
    try {
      localStorage.setItem(MUSIC_KEY, musicOn ? 'on' : 'off');
    } catch {
      /* 忽略隐私模式下的存储失败 */
    }
  };
  function onFirstGesture(e) {
    sound.unlock();
    if (!autoStartPending) return;
    if (e.target instanceof Element && e.target.closest('#btn-music')) {
      autoStartPending = false;
      stopFirstGestureWatch();
      return;
    }
    autoStartPending = false;
    stopFirstGestureWatch();
    if (!musicOn && !sound.musicOn) {
      sound.startMusic();
      musicOn = true;
      toolbar.setMusic(true);
    }
  }
  window.addEventListener('pointerdown', onFirstGesture);
  window.addEventListener('keydown', onFirstGesture);

  // ---------- 氛围倒计时 + 氛围烟花 ----------
  const countdownClock = new CountdownClock(document.getElementById('clock'));
  countdownClock.start();

  let ambientTimer = 4.6;
  engine.add({
    update(dt) {
      if (showState !== 'idle' || document.hidden) return;
      ambientTimer -= dt;
      if (ambientTimer <= 0) {
        ambientTimer = 6 + Math.random() * 5;
        const style = STYLE_LIST[Math.floor(Math.random() * STYLE_LIST.length)];
        fireworks.launch(style, Math.floor(Math.random() * 3) - 1);
      }
    },
  });

  // ---------- 标题就地编辑 ----------
  brandEl.title = '点击修改标题';
  let greetingBeforeEdit = '';
  brandEl.addEventListener('click', () => {
    if (brandEl.isContentEditable) return;
    greetingBeforeEdit = wish.greeting;
    brandEl.contentEditable = 'true';
    brandEl.focus();
    const range = document.createRange();
    range.selectNodeContents(brandEl);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  });
  const finishGreetingEdit = (commit) => {
    if (!brandEl.isContentEditable) return;
    brandEl.contentEditable = 'false';
    if (commit) {
      saveAndApplyWish({ ...wish, greeting: brandEl.textContent });
    } else {
      brandEl.textContent = greetingBeforeEdit;
    }
  };
  brandEl.addEventListener('keydown', (e) => {
    if (!brandEl.isContentEditable) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      finishGreetingEdit(true);
      brandEl.blur();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      finishGreetingEdit(false);
      brandEl.blur();
    }
  });
  brandEl.addEventListener('blur', () => finishGreetingEdit(true));

  const wishPanel = new WishPanel({
    initial: wish,
    onSave: (next, meta) => saveAndApplyWish(next, { blossom: true, lantern: !meta?.reset }),
  });

  // ---------- 愿望天灯面板（许愿墙） ----------
  lanternPanel = new LanternPanel({
    list: lanternList,
    onReleaseCurrent: () => recordLantern(wish),
    onRerelease: (item) => {
      wishLanterns.release({ message: item.message, from: item.from });
      sound.playLantern();
    },
    onRemove: (id) => {
      lanternList = removeLantern(lanternList, id);
      saveLanterns(lanternList);
      lanternPanel?.setList(lanternList);
    },
  });

  // ---------- 烟花盲盒与图鉴 ----------
  let boxOwned = loadOwned();
  let boxPanel = null;
  const launchBoxItem = (item) => {
    const point = { x: (Math.random() - 0.5) * 4, y: 9.2 + Math.random() * 1.4, z: -1.5 };
    fireworks.launchAt(point, item.style);
    sound.playBox(item.rarity);
  };
  const triggerBoxFinale = () => {
    const showcase = ['heart', 'rainbow', 'golden', 'grand', 'rainbow', 'golden'];
    showcase.forEach((style, i) => {
      setTimeout(() => {
        const side = i % 2 ? 1 : -1;
        fireworks.launchAt({ x: side * (1.5 + (i % 3) * 1.2), y: 8.6 + (i % 3) * 1.1, z: -1.5 }, style);
      }, 500 + i * 520);
    });
  };
  const drawBox = () => {
    const item = pickBoxItem();
    const isNew = !boxOwned.includes(item.id);
    if (isNew) {
      boxOwned = markOwned(boxOwned, item.id);
      saveOwned(boxOwned);
    }
    boxPanel?.setOwned(boxOwned);
    launchBoxItem(item);
    const complete = boxProgress(boxOwned).complete;
    if (isNew && complete) triggerBoxFinale();
    return { item, isNew, owned: boxOwned, complete };
  };
  boxPanel = new BoxPanel({ owned: boxOwned, onDraw: drawBox });

  // ---------- 新年签与关键词烟花 ----------
  const lastFortuneRecord = loadLastFortune();
  let lastFortune = FORTUNES.find((f) => f.id === lastFortuneRecord?.id) || null;
  let fortunePanel = null;
  const launchFortuneFirework = (fortune) => {
    try {
      const sample = rasterizeWishSample(fortune.phrase, '');
      if (sample && sample.count > 0) fireworks.launchText(sample);
    } catch (err) {
      console.warn('签文点阵生成失败：', err);
    }
    sound.playFortune();
  };
  const runFortuneDraw = (keyword = '') => {
    const cleaned = sanitizeKeyword(keyword);
    const fortune = drawFortune({ keyword: cleaned, excludeId: lastFortune?.id ?? null });
    lastFortune = fortune;
    saveLastFortune({ id: fortune.id, keyword: cleaned, at: Date.now() });
    launchFortuneFirework(fortune);
    return fortune;
  };
  fortunePanel = new FortunePanel({ last: lastFortune, onDraw: runFortuneDraw });

  // ---------- 白天 / 黑夜（背景亮度） ----------
  const DAY_KEY = 'newyear-daylight';
  let daylight = (() => {
    try {
      return localStorage.getItem(DAY_KEY) === 'on';
    } catch {
      return false;
    }
  })();
  const handleDaylight = () => {
    daylight = !daylight;
    background.setDaylight(daylight);
    toolbar.setDaylight(daylight);
    try {
      localStorage.setItem(DAY_KEY, daylight ? 'on' : 'off');
    } catch {
      /* 忽略隐私模式下的存储失败 */
    }
  };
  background.setDaylight(daylight);

  // 四个弹窗互斥：打开一个前先关闭其余弹窗，避免层叠遮挡与快捷键误触
  const closePanels = (except = null) => {
    if (except !== wishPanel) wishPanel.close();
    if (except !== lanternPanel) lanternPanel.close();
    if (except !== boxPanel) boxPanel.close();
    if (except !== fortunePanel) fortunePanel.close();
  };
  const togglePanel = (panel) => {
    closePanels(panel);
    panel.toggle();
  };

  const toolbar = new Toolbar({
    initialTheme: themeCurrent.id,
    onMode: setMode,
    onTheme: setTheme,
    onCross: handleCrossYear,
    onWish: () => togglePanel(wishPanel),
    onLantern: () => togglePanel(lanternPanel),
    onBox: () => togglePanel(boxPanel),
    onFortune: () => togglePanel(fortunePanel),
    onMusic: handleMusic,
    onDaylight: handleDaylight,
    onRotate: (on) => {
      controls.autoRotate = on;
    },
  });
  toolbar.setDaylight(daylight);
  toolbar.setRotate(controls.autoRotate);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && wishPanel.isOpen) return;
  });

  // ---------- 开场动画：星尘汇聚成 2026 + 镜头推近 + 湖面涟漪 ----------
  const intro = (() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const DURATION = 3.2;
    const CONVERGE_START = 0.35;
    const CONVERGE_END = 2.35;
    let time = 0;
    let done = false;
    let autoRotateBefore = true;
    let rippleA = false;
    let rippleB = false;

    const clamp01 = (v) => Math.min(1, Math.max(0, v));
    const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

    const finish = () => {
      if (done) return;
      done = true;
      sculpture.morph = 0;
      sculpture.morphTarget = mode === 'scatter' ? 1 : 0;
      sculpture.uniforms.uMorph.value = sculpture.morph;
      controls.targetYaw = 0;
      controls.targetPitch = 0.12;
      controls.targetDistance = controls.baseDistance;
      controls.autoRotate = autoRotateBefore;
      toolbar.setRotate(controls.autoRotate);
      document.body.classList.remove('intro');
      window.removeEventListener('pointerdown', finish, true);
      window.removeEventListener('keydown', finish, true);
    };

    const begin = () => {
      autoRotateBefore = controls.autoRotate;
      controls.autoRotate = false;
      toolbar.setRotate(false);
      document.body.classList.add('intro');
      sculpture.morph = 1;
      sculpture.morphTarget = 1;
      sculpture.uniforms.uMorph.value = 1;
      controls.yaw = controls.targetYaw = -0.55;
      controls.pitch = controls.targetPitch = 0.34;
      controls.distance = controls.targetDistance = controls.baseDistance * 1.55;
      window.addEventListener('pointerdown', finish, true);
      window.addEventListener('keydown', finish, true);

      engine.add({
        update(dt) {
          if (done) return;
          time += dt;
          const camK = easeInOut(clamp01(time / 2.7));
          controls.targetYaw = -0.55 * (1 - camK);
          controls.targetPitch = 0.12 + 0.22 * (1 - camK);
          controls.targetDistance = controls.baseDistance * (1 + 0.55 * (1 - camK));

          const p = easeInOut(clamp01((time - CONVERGE_START) / (CONVERGE_END - CONVERGE_START)));
          sculpture.morph = 1 - p;
          sculpture.morphTarget = sculpture.morph;
          sculpture.uniforms.uMorph.value = sculpture.morph;

          if (!rippleA && time >= CONVERGE_END) {
            rippleA = true;
            ripples.spawn(new THREE.Vector3(0, 0.7, 0), 1);
          }
          if (!rippleB && time >= CONVERGE_END + 0.3) {
            rippleB = true;
            ripples.spawn(new THREE.Vector3(0, 0.5, 0), 0.8);
          }
          if (time >= DURATION) finish();
        },
      });
    };

    if (reduceMotion) {
      done = true;
      document.body.classList.remove('intro');
    } else {
      begin();
    }
    return { skip: finish, get done() { return done; } };
  })();

  // ---------- 尺寸与可见性 ----------
  const syncSizes = () => {
    sculpture.setPixelRatio(engine.pixelRatio);
    snow.setPixelRatio(engine.pixelRatio);
    dust.setPixelRatio(engine.pixelRatio);
    bokeh.setPixelRatio(engine.pixelRatio);
    backdrop.setPixelRatio(engine.pixelRatio);
    fireworks.setPixelRatio(engine.pixelRatio);
    fireworks.setViewport(engine.width, engine.height, engine.pixelRatio);
    reflection.setViewport(engine.width, engine.height, engine.pixelRatio);
    mountains.setPixelRatio(engine.pixelRatio);
    lake.resize(engine.width, engine.height, engine.pixelRatio);
    skyWish.setPixelRatio(engine.pixelRatio);
    wishLanterns.setPixelRatio(engine.pixelRatio);
    controls.setAspect(engine.aspect);
    background.setViewport(engine.width, engine.height);
  };
  window.addEventListener('resize', syncSizes);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) engine.pause();
    else engine.start();
    sound.setPageHidden(document.hidden);
  });

  engine.start();
  window.__newyear = {
    engine,
    background,
    reflection,
    sculpture,
    skyWish,
    mountains,
    smoke,
    fireworks,
    show,
    wish: () => wish,
    daylight: () => daylight,
    shootingStars,
    controls,
    ripples,
    lake,
    toolbar,
    sound,
    countdown,
    countdownClock,
    wishPanel,
    lanternPanel,
    lanternList: () => lanternList,
    wishLanterns,
    boxPanel,
    box: { owned: () => boxOwned, draw: drawBox },
    fortunePanel,
    fortune: { draw: runFortuneDraw, last: () => lastFortune },
    charge,
    intro,
    handleCrossYear,
    launchWishFirework,
    pickTarget,
    prevYear,
    year,
    qualityId,
  };
}

try {
  start();
} catch (err) {
  console.error(err);
  showError(err?.message || '初始化 3D 场景失败，请刷新页面重试。');
}
