import { DEFAULT_WISH, sanitizeWish } from '../storage/wish.js';

/**
 * 愿望编辑面板：页面标题、愿望语、署名
 */
export class WishPanel {
  constructor({ initial, onSave }) {
    this.value = sanitizeWish(initial);
    this.onSave = onSave;

    this.modal = document.getElementById('wish-modal');
    this.inputGreeting = document.getElementById('wish-greeting');
    this.inputMessage = document.getElementById('wish-message');
    this.inputFrom = document.getElementById('wish-from');
    this.btnClose = document.getElementById('wish-close');
    this.btnSave = document.getElementById('wish-save');
    this.btnReset = document.getElementById('wish-reset');

    this._bind();
  }

  get isOpen() {
    return !this.modal.classList.contains('hidden');
  }

  open() {
    this._fill(this.value);
    this.modal.classList.remove('hidden');
    this.inputMessage.focus();
    this.inputMessage.select?.();
  }

  close() {
    this.modal.classList.add('hidden');
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  setValue(value) {
    this.value = sanitizeWish(value);
    if (this.isOpen) this._fill(this.value);
  }

  _fill(value) {
    this.inputGreeting.value = value.greeting || '';
    this.inputMessage.value = value.message || '';
    this.inputFrom.value = value.from || '';
  }

  _collect() {
    return sanitizeWish({
      greeting: this.inputGreeting.value,
      message: this.inputMessage.value,
      from: this.inputFrom.value,
    });
  }

  _save() {
    this.value = this._collect();
    this.onSave(this.value);
    this.close();
  }

  _reset() {
    const defaults = { ...DEFAULT_WISH };
    this._fill(defaults);
    this.value = defaults;
    this.onSave(defaults, { reset: true });
  }

  _bind() {
    this.btnClose.addEventListener('click', () => this.close());
    this.modal.addEventListener('pointerdown', (e) => {
      if (e.target === this.modal) this.close();
    });
    this.btnSave.addEventListener('click', () => this._save());
    this.btnReset.addEventListener('click', () => this._reset());

    for (const input of [this.inputGreeting, this.inputMessage, this.inputFrom]) {
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this._save();
        }
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isOpen) {
        e.preventDefault();
        this.close();
      }
    });
  }
}
