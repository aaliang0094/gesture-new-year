import { RARITY, FIREWORK_BOX, sanitizeOwned, boxProgress } from '../config/fireworkBox.js';

/**
 * 烟花盲盒面板：图鉴网格、收集进度、开盒结果展示
 */
export class BoxPanel {
  /**
   * @param {{
   *   owned?: string[],
   *   onDraw?: () => ({ item: object, isNew: boolean, owned: string[], complete?: boolean }) | null
   * }} options
   */
  constructor({ owned = [], onDraw } = {}) {
    this.onDraw = onDraw;
    this.owned = sanitizeOwned(owned);
    this._ac = new AbortController();

    const doc = typeof document !== 'undefined' ? document : null;
    this._doc = doc;
    this.modal = doc?.getElementById('box-modal') ?? null;
    this.btnClose = doc?.getElementById('box-close') ?? null;
    this.result = doc?.getElementById('box-result') ?? null;
    this.resultRarity = doc?.getElementById('box-result-rarity') ?? null;
    this.resultName = doc?.getElementById('box-result-name') ?? null;
    this.resultDesc = doc?.getElementById('box-result-desc') ?? null;
    this.progress = doc?.getElementById('box-progress') ?? null;
    this.grid = doc?.getElementById('box-grid') ?? null;
    this.btnDraw = doc?.getElementById('box-draw') ?? null;

    this._bind();
    this.setOwned(this.owned);
  }

  get isOpen() {
    return Boolean(this.modal) && !this.modal.classList.contains('hidden');
  }

  open() {
    this.modal?.classList.remove('hidden');
    this.btnDraw?.focus?.();
  }

  close() {
    this.modal?.classList.add('hidden');
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  /** 更新进度与图鉴网格，不清空已有结果 */
  setOwned(ids) {
    this.owned = sanitizeOwned(ids);
    const ownedSet = new Set(this.owned);
    const progress = boxProgress(this.owned);

    if (this.progress) {
      this.progress.textContent = `已收集 ${progress.owned} / ${progress.total}${progress.complete ? ' · 已集齐' : ''}`;
      this.progress.classList.toggle('complete', progress.complete);
    }

    if (this.grid) {
      this.grid.replaceChildren(
        ...FIREWORK_BOX.map((item) => {
          const unlocked = ownedSet.has(item.id);
          const cell = document.createElement('div');
          cell.className = `box-cell rarity-${item.rarity}${unlocked ? '' : ' locked'}`;
          cell.dataset.id = item.id;

          const rarityEl = document.createElement('span');
          rarityEl.className = 'box-cell-rarity';
          rarityEl.textContent = RARITY[item.rarity].short;

          const nameEl = document.createElement('span');
          nameEl.className = 'box-cell-name';
          nameEl.textContent = unlocked ? item.name : '？？？';

          cell.title = nameEl.textContent;
          cell.append(rarityEl, nameEl);
          return cell;
        }),
      );
    }
  }

  dispose() {
    this._ac?.abort();
  }

  _draw() {
    const res = this.onDraw?.();
    if (!res || !res.item) return;
    const { item, isNew } = res;
    const rarity = RARITY[item.rarity];

    if (this.resultRarity) this.resultRarity.textContent = rarity ? `${rarity.name}款` : '';
    if (this.resultName) this.resultName.textContent = `${item.name}${isNew ? ' · 新收录！' : '（已拥有）'}`;
    if (this.resultDesc) this.resultDesc.textContent = item.desc ?? '';
    if (this.result && rarity) this.result.setAttribute('data-rarity', item.rarity);
    if (this.btnDraw) this.btnDraw.textContent = '再开一盒';

    this.setOwned(res.owned ?? [...this.owned, item.id]);
  }

  _bind() {
    const opts = { signal: this._ac.signal };
    this.btnClose?.addEventListener('click', () => this.close(), opts);
    this.modal?.addEventListener(
      'pointerdown',
      (e) => {
        if (e.target === this.modal) this.close();
      },
      opts,
    );
    this.btnDraw?.addEventListener('click', () => this._draw(), opts);
    this._doc?.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape' && this.isOpen) {
          e.preventDefault();
          this.close();
        }
      },
      opts,
    );
  }
}
