import { CHARGE, chargePower } from './chargeMath.js';

/**
 * 长按蓄力烟花交互：监听画布指针事件、驱动蓄力环与蓄力进度，
 * 蓄力中松开时通过 onRelease 通知外部发射烟花（不依赖 three / sound）。
 */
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
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.onStart = options?.onStart || null;
    this.onProgress = options?.onProgress || null;
    this.onRelease = options?.onRelease || null;
    this.onCancel = options?.onCancel || null;
    this.ringEl = options?.ringEl || null;
    this._ownedRing = false;

    this._activeId = null; // 当前跟踪的指针 id（null 表示未按下）
    this._charging = false;
    this._power = 0;
    this._downX = 0;
    this._downY = 0;
    this._x = 0; // 指针当前位置（用于蓄力环定位）
    this._y = 0;
    this._downTime = 0;
    this._raf = 0;
    this._suppressClick = false; // 蓄力松手后抑制同一手势的普通点击

    // 未传入蓄力环时自行创建；无 DOM 环境下跳过，保证模块可直接被 Node import
    if (!this.ringEl && typeof document !== 'undefined') {
      const ring = document.createElement('div');
      ring.id = 'charge-ring';
      ring.className = 'charge-ring hidden';
      ring.setAttribute('aria-hidden', 'true');
      document.body?.appendChild(ring);
      this.ringEl = ring;
      this._ownedRing = true;
    }

    this._bind();
  }

  /** 当前是否处于蓄力中（超过 startDelay 之后才为 true） */
  get isCharging() {
    return this._charging;
  }

  /** 是否应由蓄力模块接管本次点击（蓄力中或刚蓄力松手，供 PointerControls 的 canClick 判断） */
  get blocksClick() {
    return this._charging || this._suppressClick;
  }

  /** 当前蓄力值 0..1（未蓄力为 0） */
  get power() {
    return this._power;
  }

  /** 取消当前按下 / 蓄力（不触发 onRelease） */
  cancel() {
    const wasCharging = this._charging;
    this._suppressClick = false;
    this._reset();
    if (wasCharging) this.onCancel?.();
  }

  /** 移除全部事件监听、取消 rAF、隐藏并移除自建蓄力环 */
  dispose() {
    const c = this.canvas;
    const w = typeof window !== 'undefined' ? window : null;
    c.removeEventListener('pointerdown', this._onDown);
    c.removeEventListener('pointermove', this._onMove);
    c.removeEventListener('pointerup', this._onUp);
    c.removeEventListener('pointercancel', this._onCancel);
    c.removeEventListener('contextmenu', this._onContextMenu);
    w?.removeEventListener('blur', this._onCancel);

    if (this._raf) {
      cancelAnimationFrame(this._raf);
      this._raf = 0;
    }
    this._activeId = null;
    this._charging = false;
    this._power = 0;
    this._suppressClick = false;
    this._hideRing();
    if (this._ownedRing) {
      this.ringEl?.remove?.();
      this.ringEl = null;
      this._ownedRing = false;
    }
  }

  _bind() {
    const c = this.canvas;

    this._onDown = (e) => {
      // 只响应鼠标左键或触摸
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      // 已有指针按下时再按下第二个指针 → 立即取消当前蓄力
      if (this._activeId !== null) {
        this.cancel();
        return;
      }
      this._activeId = e.pointerId;
      this._downX = this._x = e.clientX;
      this._downY = this._y = e.clientY;
      this._downTime = performance.now();
      this._charging = false;
      this._power = 0;
      this._suppressClick = false;
      this._startLoop();
    };

    this._onMove = (e) => {
      if (e.pointerId !== this._activeId) return;
      this._x = e.clientX;
      this._y = e.clientY;
      if (Math.hypot(e.clientX - this._downX, e.clientY - this._downY) > CHARGE.moveCancel) {
        // 位移超过阈值：蓄力中触发 onCancel；未蓄力阶段静默放弃跟踪直到抬起
        if (this._charging) this.cancel();
        else this._reset();
        return;
      }
      if (this._charging) this._updateRing();
    };

    this._onUp = (e) => {
      if (e.pointerId !== this._activeId) return;
      const elapsed = (performance.now() - this._downTime) / 1000;
      const power = chargePower(elapsed);
      // 超过 startDelay 即视为蓄力（低帧率下 rAF 尚未标记时同样成立）
      if (this._charging || power > 0) {
        if (!this._charging) this.onStart?.();
        // 标记本次手势已由蓄力接管：即使监听器先于 PointerControls 执行，也不会再触发普通点击
        this._suppressClick = true;
        this._reset();
        this.onRelease?.({ clientX: e.clientX, clientY: e.clientY, power });
      } else {
        // 短按：只清理状态，普通点击交给 PointerControls
        this._reset();
      }
    };

    this._onCancel = () => this.cancel();
    // 长按时阻止系统右键菜单，避免 Android 触摸长按被 contextmenu 打断
    this._onContextMenu = (e) => {
      e.preventDefault?.();
      this.cancel();
    };

    c.addEventListener('pointerdown', this._onDown);
    c.addEventListener('pointermove', this._onMove);
    c.addEventListener('pointerup', this._onUp);
    c.addEventListener('pointercancel', this._onCancel);
    c.addEventListener('contextmenu', this._onContextMenu);
    if (typeof window !== 'undefined') window.addEventListener('blur', this._onCancel);
  }

  /** 启动基于 requestAnimationFrame 的蓄力更新循环（按真实时间计算，不累积固定步长） */
  _startLoop() {
    if (typeof requestAnimationFrame !== 'function') return;
    const tick = () => {
      this._raf = 0;
      this._tick();
      if (this._activeId !== null) this._raf = requestAnimationFrame(tick);
    };
    this._raf = requestAnimationFrame(tick);
  }

  _tick() {
    if (this._activeId === null) return;
    const elapsed = (performance.now() - this._downTime) / 1000;
    if (!this._charging) {
      if (elapsed <= CHARGE.startDelay) return;
      this._charging = true;
      this._showRing();
      this.onStart?.();
      if (!this._charging || this._activeId === null) return;
    }
    this._power = chargePower(elapsed);
    this._updateRing();
    this.onProgress?.(this._power);
  }

  /** 清理跟踪状态、停止 rAF 并隐藏蓄力环（不触发任何回调） */
  _reset() {
    if (this._raf) {
      cancelAnimationFrame(this._raf);
      this._raf = 0;
    }
    this._activeId = null;
    this._charging = false;
    this._power = 0;
    this._hideRing();
  }

  _showRing() {
    this.ringEl?.classList.remove('hidden');
  }

  _hideRing() {
    this.ringEl?.classList.add('hidden');
  }

  _updateRing() {
    const style = this.ringEl?.style;
    if (!style) return;
    style.setProperty('--charge', String(this._power));
    style.setProperty('--x', `${this._x}px`);
    style.setProperty('--y', `${this._y}px`);
  }
}
