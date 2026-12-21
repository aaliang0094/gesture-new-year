import { FORTUNE_TAGS } from '../config/fortune.js';

/**
 * 新年签面板：输入心愿关键词抽签，展示签类、签级、签名、签诗与祝福语
 */
export class FortunePanel {
  /**
   * @param {{
   *   last?: object | null,          // 上次抽到的签（来自 FORTUNES 的一项），用于打开时展示
   *   onDraw?: (keyword: string) => object  // 返回 FORTUNES 的一项；由 main.js 负责抽签、保存与放烟花
   * }} [options]
   */
  constructor({ last = null, onDraw = null } = {}) {
    this.onDraw = typeof onDraw === 'function' ? onDraw : null;

    const doc = typeof document !== 'undefined' ? document : null;
    this._doc = doc;
    this.modal = doc?.getElementById('fortune-modal') ?? null;
    this.input = doc?.getElementById('fortune-keyword') ?? null;
    this.result = doc?.getElementById('fortune-result') ?? null;
    this.tagEl = doc?.getElementById('fortune-tag') ?? null;
    this.levelEl = doc?.getElementById('fortune-level') ?? null;
    this.titleEl = doc?.getElementById('fortune-result-title') ?? null;
    this.poemEl = doc?.getElementById('fortune-poem') ?? null;
    this.blessingEl = doc?.getElementById('fortune-blessing') ?? null;
    this.btnDraw = doc?.getElementById('fortune-draw') ?? null;
    this.btnClose = doc?.getElementById('fortune-close') ?? null;

    this._ac = new AbortController();
    this._bind();
    // 打开面板时先展示上次抽到的签
    if (last) this.setResult(last);
  }

  /** #fortune-modal 是否可见 */
  get isOpen() {
    return !!this.modal && !this.modal.classList.contains('hidden');
  }

  /** 打开面板：显示并聚焦、选中关键词输入框 */
  open() {
    if (!this.modal) return;
    this.modal.classList.remove('hidden');
    this.input?.focus();
    this.input?.select?.();
  }

  close() {
    this.modal?.classList.add('hidden');
    // 关闭后释放焦点，避免工具栏快捷键被输入框拦截
    this.input?.blur?.();
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  /** 渲染结果区（fortune 为 null / 无 title 时隐藏） */
  setResult(fortune) {
    if (!this.result) return;
    if (!fortune || typeof fortune !== 'object' || !fortune.title) {
      this.result.classList.add('hidden');
      return;
    }
    this.result.classList.remove('hidden');
    this.result.setAttribute('data-tag', fortune.tag || '');
    if (this.tagEl) this.tagEl.textContent = FORTUNE_TAGS[fortune.tag] || '';
    if (this.levelEl) this.levelEl.textContent = fortune.level || '';
    if (this.titleEl) this.titleEl.textContent = fortune.title;
    if (this.poemEl) this.poemEl.textContent = fortune.poem || '';
    if (this.blessingEl) this.blessingEl.textContent = fortune.blessing || '';
  }

  /** 移除全部事件监听 */
  dispose() {
    this._ac?.abort();
  }

  _draw() {
    if (!this.onDraw) return;
    const fortune = this.onDraw(this.input ? this.input.value : '');
    if (!fortune || !fortune.title) return;
    this.setResult(fortune);
    if (this.btnDraw) this.btnDraw.textContent = '再抽一签';
  }

  _bind() {
    const { signal } = this._ac;

    this.btnDraw?.addEventListener('click', () => this._draw(), { signal });
    this.btnClose?.addEventListener('click', () => this.close(), { signal });

    // 点击遮罩关闭
    this.modal?.addEventListener(
      'pointerdown',
      (e) => {
        if (e.target === this.modal) this.close();
      },
      { signal },
    );

    // 输入框回车抽签（中文输入法选词回车上屏时不触发）
    this.input?.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
          e.preventDefault();
          this._draw();
        }
      },
      { signal },
    );

    // Escape 关闭（仅面板打开时）
    this._doc?.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape' && this.isOpen) {
          e.preventDefault();
          this.close();
        }
      },
      { signal },
    );
  }
}
