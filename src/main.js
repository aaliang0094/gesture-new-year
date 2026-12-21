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
import { SkyWish } from './scene/skyWish.js';
import { NewYearShow } from './scene/newYearShow.js';
import { pickTarget } from './scene/fireworkTarget.js';
import { soundDelay } from './scene/fireworksMath.js';
import { rasterizeWishSample } from './scene/textRaster.js';
import { PhotoBackground } from './scene/background.js';
import { FireworksReflection } from './scene/fireworksReflection.js';
import { WishLanterns } from './scene/wishLanterns.js';
import { LakePicker, waterPointFromRay } from './scene/lakePick.js';
import auroraBgUrl from './assets/aurora-bg.jpg';
import waterMaskUrl from './assets/aurora-water-mask.png';
import { PointerControls } from './interaction/pointerControls.js';
import { ChargeFireworks } from './interaction/chargeFireworks.js';
import { chargeScale, chargedStyle } from './interaction/chargeMath.js';
import { Toolbar } from './ui/toolbar.js';
import { Countdown } from './ui/countdown.js';
import { CountdownClock } from './ui/countdownClock.js';
import { WishPanel } from './ui/wishPanel.js';
import { SoundEngine } from './audio/soundEngine.js';
import { noteMidiForHeight, beatFireworkPlan } from './audio/rhythm.js';
import { loadWish, saveWish, sanitizeWish } from './storage/wish.js';
import { loadOwned, saveOwned, markOwned } from './storage/collection.js';
import { RARITY, pickBoxItem, boxProgress } from './config/fireworkBox.js';
import { FORTUNE_TAGS, drawRandomFortune } from './config/fortune.js';
import { THEMES, THEME_ORDER, mixTheme } from './config/themes.js';
import { QUALITY_PRESETS, pickInitialQuality } from './config/constants.js';
import { targetYear } from './config/year.js';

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

  const year = targetYear(new Date());
  const yearStr = String(year);

  const engine = new Engine(canvas, { onError: showError });
  engine.setQuality(preset);

  // 背景：实拍极光照片整屏铺底（cover 适配 + 相机小幅转动视差）
  const background = new PhotoBackground(engine.scene, auroraBgUrl);
  background.setViewport(engine.width, engine.height);
  // 湖面点击判定：按照片水面蒙版识别点击位置是否在湖面上
  const lakePicker = new LakePicker(waterMaskUrl);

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

  const skyWish = new SkyWish(engine.scene, { pixelRatio: engine.pixelRatio });

  // ---------- 烟花：真实感光丝拖尾 + 爆炸传色给雪山与声音 ----------
  let mountainsRef = mountains;
  const fireworks = new Fireworks(engine.scene, {
    pixelRatio: engine.pixelRatio,
    smoke,
    onLaunch: () => sound.playLaunch(),
    onWaterfall: () => sound.playWaterfall(),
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

  const saveAndApplyWish = (next, { blossom = false } = {}) => {
    applyWish(next);
    saveWish(wish);
    wishPanel.setValue(wish);
    if (blossom) launchWishFirework();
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

  /** 把屏幕位置换算成天空舞台点（中央不再有年份雕塑，所有点击都朝天空发射） */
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

  /** 相机相对方向上的天空舞台点（lateral > 0 偏右、< 0 偏左，up 抬高） */
  const skyPointAt = (lateral, up) => {
    const cam = engine.camera;
    cam.updateMatrixWorld();
    const e = cam.matrixWorld.elements;
    // 相机局部轴：右 e[0..2]、上 e[4..6]、前 -e[8..10]
    const dir = {
      x: -e[8] + e[0] * lateral + e[4] * up,
      y: -e[9] + e[1] * lateral + e[5] * up,
      z: -e[10] + e[2] * lateral + e[6] * up,
    };
    const halfW = Math.min(11.5, Math.max(2.6, 7.2 * engine.aspect));
    const target = pickTarget(cam.position, dir, {
      sculptureFrame: null,
      lakeRadius: 0,
      skyHalfW: halfW,
      skyRight: { x: e[0], y: e[1], z: e[2] },
    });
    return target.point;
  };

  /** 屏幕点击射线与湖面 y=0 平面求交（湖面喷泉的世界坐标落点） */
  const pickLakeWaterPoint = (clientX, clientY) => {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, engine.camera);
    return waterPointFromRay(raycaster.ray.origin, raycaster.ray.direction);
  };

  /** 湖面烟花喷泉：喷泉粒子 + 多圈涟漪 + 水花音效 */
  const triggerLakeFountain = (point) => {
    if (!fireworks.launchFountain(point)) return;
    ripples.spawn(new THREE.Vector3(point.x, 0.08, point.z), 1.35);
    sound.unlock();
    sound.playFountain();
    const scales = [1.05, 0.82];
    [0.45, 0.9].forEach((delay, i) => {
      setTimeout(() => {
        ripples.spawn(new THREE.Vector3(point.x, 0.08, point.z), scales[i]);
      }, delay * 1000);
    });
  };

  const handleClick = (clientX, clientY) => {
    const meteor = shootingStars.pick(clientX, clientY, canvas, engine.camera);
    if (meteor) {
      triggerMeteorWish(meteor);
      return;
    }
    const rect = canvas.getBoundingClientRect();
    // 点击照片湖面 → 水面喷泉；其余区域 → 天空烟花（音高随点击高度变化）
    if (lakePicker.pick(clientX, clientY, rect, background.uniforms)) {
      const point = pickLakeWaterPoint(clientX, clientY);
      if (point) {
        triggerLakeFountain(point);
        return;
      }
    }
    sound.unlock();
    sound.playNote(noteMidiForHeight((clientY - rect.top) / rect.height));
    const style = STYLE_LIST[skyStyleIdx++ % STYLE_LIST.length];
    fireworks.launchAt(pickSkyPoint(clientX, clientY), style);
  };

  const charge = new ChargeFireworks(canvas, {
    onStart: () => sound.startCharge(),
    onProgress: (power) => sound.setCharge(power),
    onRelease: ({ clientX, clientY, power }) => {
      sound.stopCharge(true);
      const rect = canvas.getBoundingClientRect();
      sound.unlock();
      sound.playNote(noteMidiForHeight((clientY - rect.top) / rect.height));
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
      showState = 'idle';
      toolbar.setShowState('idle');
      return;
    }

    const { yearSample } = show.prepare(wish, year);
    const begin = () => {
      // 湖面涟漪 + 钟声 → 开场礼炮 → 「2027」文字烟花 → 压轴礼花 → 愿望定格
      ripples.spawn(new THREE.Vector3(0, 0.6, 0), 1.2);
      ripples.spawn(new THREE.Vector3(0, 1.4, 0), 0.9);
      sound.playBell();
      show.start({ yearSample });
    };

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
      musicOn = sound.musicOn;
      toolbar.setMusic(musicOn);
    }
  }
  window.addEventListener('pointerdown', onFirstGesture);
  window.addEventListener('keydown', onFirstGesture);

  // ---------- 氛围倒计时 + 氛围烟花（音乐播放时改为踩点烟花） ----------
  const countdownClock = new CountdownClock(document.getElementById('clock'));
  countdownClock.start();

  let accentStyleIdx = 0;
  let lightStyleIdx = 0;
  const BEAT_LIGHT_STYLES = ['ring', 'strobe', 'crackle', 'double'];
  sound.onBeat = ({ beat, beatInBar, delayMs, session }) => {
    const plan = beatFireworkPlan({ beat, beatInBar });
    if (!plan) return;
    const wait = Math.max(0, Number.isFinite(delayMs) ? delayMs : 0);
    setTimeout(() => {
      // 音乐被关闭 / 重新开启（session 变化）时丢弃旧会话残留的拍点
      if (session !== undefined && session !== sound.musicSession) return;
      if (!sound.musicOn || showState !== 'idle' || document.hidden) return;
      const style =
        plan.kind === 'accent'
          ? STYLE_LIST[accentStyleIdx++ % STYLE_LIST.length]
          : BEAT_LIGHT_STYLES[lightStyleIdx++ % BEAT_LIGHT_STYLES.length];
      fireworks.launch(style, plan.side);
    }, wait);
  };

  let ambientTimer = 4.6;
  engine.add({
    update(dt) {
      if (showState !== 'idle' || document.hidden || musicOn) return;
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
    onSave: (next) => saveAndApplyWish(next, { blossom: true }),
  });

  // ---------- 轻提示与祝福弹字（不虚化背景、不阻挡操作） ----------
  const toastEl = document.getElementById('toast');
  let toastTimer = 0;
  const showToast = (text, ms = 2600) => {
    if (!toastEl) return;
    toastEl.textContent = text;
    toastEl.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add('hidden'), ms);
  };

  const blessingEl = document.getElementById('blessing-pop');
  let blessingTimer = 0;
  const showBlessing = (fortune) => {
    if (!blessingEl || !fortune) return;
    const setText = (id, value) => {
      const el = document.getElementById(id);
      if (el) el.textContent = value;
    };
    setText('blessing-tag', FORTUNE_TAGS[fortune.tag] || '');
    setText('blessing-level', fortune.level || '');
    setText('blessing-title', fortune.title || '');
    setText('blessing-poem', fortune.poem || '');
    setText('blessing-text', fortune.blessing || '');
    blessingEl.classList.add('hidden');
    blessingEl.classList.remove('show');
    void blessingEl.offsetWidth; // 重置动画
    blessingEl.classList.remove('hidden');
    blessingEl.classList.add('show');
    clearTimeout(blessingTimer);
    blessingTimer = setTimeout(() => {
      blessingEl.classList.add('hidden');
      blessingEl.classList.remove('show');
    }, 4400);
  };

  // ---------- 愿望天灯：点击即放飞（灯下布幡随机祝福语，升空后消失） ----------
  const releaseLantern = () => {
    const text = wishLanterns.release();
    if (text) {
      sound.unlock();
      sound.playLantern();
    }
    return text;
  };

  // ---------- 烟花盲盒与图鉴：点击即开盒，烟花在屏幕左侧绽放 ----------
  let boxOwned = loadOwned();
  const launchBoxItem = (item) => {
    // 偏左天空点：lateral < 0 表示屏幕左侧
    const point = skyPointAt(-(0.42 + Math.random() * 0.1), 0.14 + Math.random() * 0.12);
    fireworks.launchAt(point, item.style);
    sound.playBox(item.rarity);
  };
  const triggerBoxFinale = () => {
    const showcase = ['heart', 'rainbow', 'golden', 'grand', 'rainbow', 'golden'];
    showcase.forEach((style, i) => {
      setTimeout(() => {
        const point = skyPointAt(-(0.25 + (i % 3) * 0.12), 0.12 + (i % 3) * 0.08);
        fireworks.launchAt(point, style);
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
    launchBoxItem(item);
    const progress = boxProgress(boxOwned);
    const rarityName = RARITY[item.rarity]?.name || '';
    showToast(
      `${rarityName}款 · ${item.name}${isNew ? ' · 新收录' : ' · 已拥有'} · 图鉴 ${progress.owned}/${progress.total}`
    );
    if (isNew && progress.complete) triggerBoxFinale();
    return { item, isNew, owned: boxOwned, complete: progress.complete };
  };

  // ---------- 新年签：点击即随机弹出祝福并放签文烟花 ----------
  let lastFortune = null;
  const launchFortuneFirework = (fortune) => {
    try {
      const sample = rasterizeWishSample(fortune.phrase, '');
      if (sample && sample.count > 0) fireworks.launchText(sample);
    } catch (err) {
      console.warn('签文点阵生成失败：', err);
    }
    sound.playFortune();
  };
  const runFortuneDraw = () => {
    const fortune = drawRandomFortune({ excludeId: lastFortune?.id ?? null });
    lastFortune = fortune;
    launchFortuneFirework(fortune);
    showBlessing(fortune);
    return fortune;
  };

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

  const toolbar = new Toolbar({
    initialTheme: themeCurrent.id,
    onTheme: setTheme,
    onCross: handleCrossYear,
    onWish: () => wishPanel.toggle(),
    onLantern: releaseLantern,
    onBox: drawBox,
    onFortune: runFortuneDraw,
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

  // ---------- 开场动画：镜头推近 + 湖面涟漪 ----------
  const intro = (() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const DURATION = 3.2;
    const RIPPLE_END = 2.35;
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

          if (!rippleA && time >= RIPPLE_END) {
            rippleA = true;
            ripples.spawn(new THREE.Vector3(0, 0.7, 0), 1);
          }
          if (!rippleB && time >= RIPPLE_END + 0.3) {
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
    wishLanterns,
    releaseLantern,
    lakePicker,
    lakeFountain: triggerLakeFountain,
    box: { owned: () => boxOwned, draw: drawBox },
    fortune: { draw: runFortuneDraw, last: () => lastFortune },
    charge,
    intro,
    handleCrossYear,
    launchWishFirework,
    pickTarget,
    skyPointAt,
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
