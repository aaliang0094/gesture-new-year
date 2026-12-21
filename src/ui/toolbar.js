import { THEMES, THEME_ORDER } from '../config/themes.js';

/**
 * 工具栏、主题色块与键盘快捷键
 */
export class Toolbar {
  constructor({ onTheme, onCross, onWish, onMode, onMusic, onDaylight, onRotate, onLantern, onBox, onFortune, initialTheme }) {
    this.onTheme = onTheme;
    this.onCross = onCross;
    this.onWish = onWish;
    this.onMode = onMode;
    this.onMusic = onMusic;
    this.onDaylight = onDaylight;
    this.onRotate = onRotate;
    this.onLantern = onLantern;
    this.onBox = onBox;
    this.onFortune = onFortune;
    this.musicOn = false;
    this.daylight = false;
    this.rotating = true;
    this.mode = 'year';
    this.uiHidden = false;

    this.btnCross = document.getElementById('btn-cross');
    this.btnWish = document.getElementById('btn-wish');
    this.btnLantern = document.getElementById('btn-lantern');
    this.btnBox = document.getElementById('btn-box');
    this.btnFortune = document.getElementById('btn-fortune');
    this.btnMode = document.getElementById('btn-mode');
    this.btnMusic = document.getElementById('btn-music');
    this.btnDay = document.getElementById('btn-day');
    this.btnRotate = document.getElementById('btn-rotate');
    this.btnHide = document.getElementById('btn-hide');
    this.btnShow = document.getElementById('btn-show');
    this.themeGroup = document.getElementById('theme-group');

    this._buildThemes(initialTheme);
    this.btnMode.setAttribute('aria-pressed', 'false');
    this._bind();
  }

  _buildThemes(initialTheme) {
    this.themeButtons = new Map();
    for (const id of THEME_ORDER) {
      const theme = THEMES[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'theme-swatch';
      btn.dataset.theme = id;
      btn.title = `主题：${theme.name}`;
      btn.setAttribute('aria-label', `切换主题：${theme.name}`);
      btn.style.background = theme.swatch;
      btn.addEventListener('click', () => this.onTheme(id));
      this.themeGroup.appendChild(btn);
      this.themeButtons.set(id, btn);
    }
    this.setTheme(initialTheme);
  }

  _bind() {
    this.btnCross.addEventListener('click', () => this.onCross?.());
    this.btnWish.addEventListener('click', () => this.onWish?.());
    this.btnLantern?.addEventListener('click', () => this.onLantern?.());
    this.btnBox?.addEventListener('click', () => this.onBox?.());
    this.btnFortune?.addEventListener('click', () => this.onFortune?.());
    this.btnMode.addEventListener('click', () => {
      this.onMode(this.mode === 'year' ? 'scatter' : 'year');
    });
    this.btnMusic.addEventListener('click', () => this.onMusic?.());
    this.btnDay.addEventListener('click', () => this.onDaylight?.());
    this.btnRotate.addEventListener('click', () => this.setRotate(!this.rotating));
    this.btnHide.addEventListener('click', () => this.setUIHidden(true));
    this.btnShow.addEventListener('click', () => this.setUIHidden(false));

    this._onKey = (e) => {
      const tag = document.activeElement?.tagName;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || document.activeElement?.isContentEditable) return;

      const k = e.key.toLowerCase();
      // 弹窗打开时只允许 Esc 关闭，避免在面板背后触发跨年 / 主题等全局快捷键
      if (k !== 'escape' && document.querySelector('.wish-modal:not(.hidden)')) return;
      if (k === 'x' || k === 't') {
        this.onMode(this.mode === 'year' ? 'scatter' : 'year');
      } else if (k === 'h') {
        this.setUIHidden(!this.uiHidden);
      } else if (k === 'm') {
        this.onMusic?.();
      } else if (k === 'd') {
        this.onDaylight?.();
      } else if (k === 'b') {
        this.onWish?.();
      } else if (k === 'l') {
        this.onLantern?.();
      } else if (k === 'k') {
        this.onBox?.();
      } else if (k === 'j') {
        this.onFortune?.();
      } else if (k === 'c') {
        this.onCross?.();
      } else if (k === 'escape' && this.uiHidden) {
        this.setUIHidden(false);
      } else if (k >= '1' && k <= '9') {
        const id = THEME_ORDER[Number(k) - 1];
        if (id) this.onTheme(id);
      }
    };
    document.addEventListener('keydown', this._onKey);
  }

  setMode(mode) {
    this.mode = mode;
    this.btnMode.textContent = mode === 'year' ? '散开' : '聚拢';
    this.btnMode.setAttribute('aria-pressed', String(mode === 'scatter'));
  }

  /** 跨年按钮状态：idle / counting / playing */
  setShowState(state) {
    this.btnCross.classList.toggle('active', state === 'playing');
    this.btnCross.textContent = state === 'playing' ? '停止演出' : state === 'counting' ? '取消跨年' : '跨年';
    this.btnCross.setAttribute('aria-pressed', String(state !== 'idle'));
  }

  setMusic(on) {
    this.musicOn = on;
    this.btnMusic.classList.toggle('active', on);
    this.btnMusic.textContent = on ? '音乐 开' : '音乐';
    this.btnMusic.setAttribute('aria-pressed', String(on));
  }

  setRotate(on) {
    this.rotating = on;
    this.btnRotate.classList.toggle('active', on);
    this.btnRotate.textContent = on ? '暂停旋转' : '继续旋转';
    this.btnRotate.setAttribute('aria-pressed', String(on));
    this.onRotate?.(on);
  }

  setDaylight(on) {
    this.daylight = on;
    this.btnDay.classList.toggle('active', on);
    this.btnDay.textContent = on ? '白天' : '黑夜';
    this.btnDay.setAttribute('aria-pressed', String(on));
  }

  setTheme(id) {
    for (const [key, btn] of this.themeButtons) {
      btn.classList.toggle('active', key === id);
      btn.setAttribute('aria-pressed', String(key === id));
    }
  }

  setUIHidden(hidden) {
    this.uiHidden = hidden;
    document.body.classList.toggle('ui-hidden', hidden);
    this.btnShow.classList.toggle('hidden', !hidden);
  }

  dispose() {
    document.removeEventListener('keydown', this._onKey);
  }
}
