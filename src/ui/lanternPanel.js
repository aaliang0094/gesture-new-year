import { formatLanternTime } from '../storage/lanterns.js';

/**
 * 愿望天灯面板（许愿墙）：列出本机保存过的愿望天灯记录
 * 只负责展示与事件分发，列表数据由外部维护后经 setList 更新
 */
export class LanternPanel {
  /**
   * @param {{
   *   list?: Array<{ id: string, message: string, from: string, at: number }>,
   *   onReleaseCurrent?: () => void,   // 点击「放飞当前愿望」
   *   onRerelease?: (item: object) => void, // 点击列表项「再放一次」
   *   onRemove?: (id: string) => void       // 点击列表项「删除」
   * }} options
   */
  constructor(options = {}) {
    this.list = Array.isArray(options.list) ? options.list.slice() : [];
    this.onReleaseCurrent = options.onReleaseCurrent;
    this.onRerelease = options.onRerelease;
    this.onRemove = options.onRemove;

    const doc = typeof document !== 'undefined' ? document : null;
    this._doc = doc;
    this.modal = doc?.getElementById('lantern-modal') ?? null;
    this.listEl = doc?.getElementById('lantern-list') ?? null;
    this.emptyEl = doc?.getElementById('lantern-empty') ?? null;
    this.btnClose = doc?.getElementById('lantern-close') ?? null;
    this.btnRelease = doc?.getElementById('lantern-release') ?? null;

    this._abort = new AbortController();
    this._bind();
    this.setList(this.list);
  }

  /** #lantern-modal 是否可见 */
  get isOpen() {
    return Boolean(this.modal && !this.modal.classList.contains('hidden'));
  }

  open() {
    if (!this.modal) return;
    this.modal.classList.remove('hidden');
    this.btnRelease?.focus?.();
  }

  close() {
    this.modal?.classList.add('hidden');
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  /** 重新渲染列表与空状态 */
  setList(list) {
    this.list = Array.isArray(list) ? list.slice() : [];
    this._render();
  }

  dispose() {
    this._abort.abort();
  }

  _bind() {
    const opt = { signal: this._abort.signal };

    this.btnClose?.addEventListener('click', () => this.close(), opt);

    this.modal?.addEventListener(
      'pointerdown',
      (e) => {
        if (e.target === this.modal) this.close();
      },
      opt
    );

    this.btnRelease?.addEventListener('click', () => this.onReleaseCurrent?.(), opt);

    this.listEl?.addEventListener('click', (e) => this._onListClick(e), opt);

    this._doc?.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape' && this.isOpen) {
          e.preventDefault();
          this.close();
        }
      },
      opt
    );
  }

  _onListClick(e) {
    const btn = e.target?.closest?.('button[data-action]');
    if (!btn) return;
    const li = btn.closest('li[data-id]');
    if (!li) return;
    const id = li.dataset.id;
    const item = this.list.find((it) => it && it.id === id);
    if (!item) return;
    const action = btn.dataset.action;
    if (action === 'rerelease') this.onRerelease?.(item);
    else if (action === 'remove') this.onRemove?.(id);
  }

  _render() {
    if (this.listEl) {
      this.listEl.textContent = '';
      for (const item of this.list) {
        if (item) this.listEl.appendChild(this._makeItem(item));
      }
    }
    this.emptyEl?.classList.toggle('hidden', this.list.length > 0);
  }

  _makeItem(item) {
    const li = document.createElement('li');
    li.className = 'lantern-item';
    li.dataset.id = item.id;

    const text = document.createElement('div');
    text.className = 'lantern-item-text';
    const message = document.createElement('strong');
    message.textContent = item.message || '';
    text.appendChild(message);

    const from = typeof item.from === 'string' ? item.from : '';
    const timeText = formatLanternTime(item.at);
    const meta = [from ? `—— ${from}` : '', timeText].filter(Boolean).join(' · ');
    if (meta) {
      const span = document.createElement('span');
      span.textContent = meta;
      text.appendChild(span);
    }
    li.appendChild(text);

    const actions = document.createElement('div');
    actions.className = 'lantern-item-actions';
    actions.appendChild(this._makeButton('rerelease', '再放一次', `再放一次：${item.message || ''}`));
    actions.appendChild(this._makeButton('remove', '删除', `删除：${item.message || ''}`));
    li.appendChild(actions);

    return li;
  }

  _makeButton(action, label, ariaLabel) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tool-btn lantern-item-btn';
    btn.dataset.action = action;
    btn.textContent = label;
    btn.setAttribute('aria-label', ariaLabel);
    return btn;
  }
}
