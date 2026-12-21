/**
 * Web Audio 音效与背景音乐引擎（全部实时合成，不依赖任何外部音频文件）
 * - 点击水波：水滴"bloop" + 滤波噪声
 * - 烟花升空：上扬呼啸声 + 哨音
 * - 烟花爆炸：低频轰鸣 + 爆裂噪声 + 噼啪余响 + 远处回响
 * - 倒数滴答 / 跨年钟声
 * - 背景音乐：八音盒音色演奏《Auld Lang Syne》（友谊地久天长，公有领域传统旋律）+ 铺底和弦 + 低音
 */

export const MUSIC_BEAT = 0.42; // 每拍秒数

/**
 * 《Auld Lang Syne》旋律事件：[midi 音高, 拍数]
 * 首拍是弱起 C4（"Should"），随后 4 句 × 16 拍 = 64 拍，共 65 拍
 */
export const MUSIC_MELODY = [
  // 弱起
  [60, 1],
  // 第 1 句：F F F A | G F G A | G F F A | C D
  [65, 1], [65, 1], [65, 1], [69, 1],
  [67, 1], [65, 1], [67, 1], [69, 1],
  [67, 1], [65, 1], [65, 1], [69, 1],
  [72, 1], [74, 3],
  // 第 2 句：D C A A | F G F G | A G F D | D C F
  [74, 1], [72, 1], [69, 1], [69, 1],
  [65, 1], [67, 1], [65, 1], [67, 1],
  [69, 1], [67, 1], [65, 1], [62, 1],
  [62, 1], [60, 1], [65, 2],
  // 第 3 句（副歌）：D C A A | F G F G | D C A A | C D
  [74, 1], [72, 1], [69, 1], [69, 1],
  [65, 1], [67, 1], [65, 1], [67, 1],
  [74, 1], [72, 1], [69, 1], [69, 1],
  [72, 1], [74, 3],
  // 第 4 句：D C A A | F G F G | A G F D | D C F
  [74, 1], [72, 1], [69, 1], [69, 1],
  [65, 1], [67, 1], [65, 1], [67, 1],
  [69, 1], [67, 1], [65, 1], [62, 1],
  [62, 1], [60, 1], [65, 2],
];

export const MUSIC_CHORDS = {
  F: { pad: [53, 57, 60], bass: 41 },
  Bb: { pad: [58, 62, 65], bass: 46 },
  C: { pad: [48, 52, 55], bass: 36 },
  Dm: { pad: [50, 53, 57], bass: 38 },
};

/** 每小节和弦进行（16 小节；最后一小节 F 同时衔接弱起） */
export const MUSIC_BARS = ['F', 'C', 'F', 'C', 'F', 'C', 'F', 'F', 'Bb', 'C', 'Bb', 'C', 'F', 'C', 'F', 'F'];

/** 弱起之后的旋律总拍数（4 句 × 16 拍） */
export const MUSIC_PHRASE_BEATS = 64;

export const MUSIC_TOTAL_BEATS = MUSIC_MELODY.reduce((sum, [, beats]) => sum + beats, 0);

const midiToFreq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

/** 把旋律展开成按拍索引的查找表 */
const MELODY_AT_BEAT = (() => {
  const table = new Array(MUSIC_TOTAL_BEATS).fill(null);
  let beat = 0;
  for (const [midi, beats] of MUSIC_MELODY) {
    table[beat] = { midi, beats };
    beat += beats;
  }
  return table;
})();

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.noiseBuffer = null;
    this.musicOn = false;
    this.musicTimer = 0;
    this.beatCursor = 0;
    this.nextNoteTime = 0;
    this.hidden = false;
    this.charge = null;
    this.onBeat = null;
    this.musicSession = 0;
  }

  _ensure() {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    this.ctx = new AC();

    this.master = this.ctx.createGain();
    this.master.gain.value = 0.85;
    this.master.connect(this.ctx.destination);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0;
    this.musicGain.connect(this.master);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.9;
    this.sfxGain.connect(this.master);

    const len = Math.floor(this.ctx.sampleRate * 2);
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    return this.ctx;
  }

  /** 在用户首次交互时调用，解除浏览器自动播放限制 */
  unlock() {
    const ctx = this._ensure();
    if (!ctx) return;
    if (ctx.state === 'suspended' && !this.hidden) ctx.resume().catch(() => {});
  }

  setPageHidden(hidden) {
    this.hidden = hidden;
    if (!this.ctx) return;
    if (hidden) this.ctx.suspend().catch(() => {});
    else this.ctx.resume().catch(() => {});
  }

  // ---------- 合成基础单元 ----------

  _tone({ type = 'sine', freq, freqEnd = null, duration = 0.3, gain = 0.2, when = 0, attack = 0.006, dest }) {
    const ctx = this.ctx;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(g).connect(dest || this.sfxGain);
    osc.start(t0);
    osc.stop(t0 + duration + 0.05);
  }

  _noise(duration, { gain = 0.2, filterType = 'bandpass', freq = 1000, freqEnd = null, q = 1, attack = 0.005, when = 0 } = {}) {
    const ctx = this.ctx;
    const t0 = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, t0);
    if (freqEnd) filter.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + duration);
    filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter).connect(g).connect(this.sfxGain);
    src.start(t0, Math.random() * 1.5);
    src.stop(t0 + duration + 0.05);
  }

  // ---------- 交互音效 ----------

  /** 点击水波荡漾：水滴"bloop" + 水面沙沙声 */
  playRipple() {
    if (!this._ensure() || this.hidden) return;
    const r = 0.9 + Math.random() * 0.2;
    this._tone({ type: 'sine', freq: 290 * r, freqEnd: 760 * r, duration: 0.14, gain: 0.2, attack: 0.008 });
    this._tone({ type: 'sine', freq: 760 * r, freqEnd: 380 * r, duration: 0.34, gain: 0.16, when: 0.1, attack: 0.012 });
    this._noise(0.55, { gain: 0.09, filterType: 'bandpass', freq: 2200 * r, freqEnd: 780 * r, q: 0.9, attack: 0.02 });
    this._noise(0.28, { gain: 0.045, filterType: 'highpass', freq: 3200, q: 0.5, attack: 0.03, when: 0.04 });
  }

  /** 烟花升空呼啸 */
  playLaunch() {
    if (!this._ensure() || this.hidden) return;
    const r = 0.88 + Math.random() * 0.24;
    this._noise(0.75, { gain: 0.11, filterType: 'bandpass', freq: 340 * r, freqEnd: 1900 * r, q: 1.4, attack: 0.08 });
    this._tone({ type: 'sine', freq: 520 * r, freqEnd: 1500 * r, duration: 0.72, gain: 0.04, attack: 0.1 });
  }

  /** 烟花爆炸：低频轰鸣 + 爆裂噪声 + 噼啪余响 + 远处回响 */
  playExplosion() {
    if (!this._ensure() || this.hidden) return;
    const r = 0.86 + Math.random() * 0.28;
    this._tone({ type: 'sine', freq: 150 * r, freqEnd: 42 * r, duration: 0.55, gain: 0.4, attack: 0.008 });
    this._tone({ type: 'triangle', freq: 96 * r, freqEnd: 34 * r, duration: 0.7, gain: 0.2, attack: 0.01 });
    this._noise(0.65, { gain: 0.38, filterType: 'lowpass', freq: 1500 * r, freqEnd: 220, q: 0.7, attack: 0.006 });
    this._noise(0.25, { gain: 0.2, filterType: 'bandpass', freq: 2600 * r, freqEnd: 900, q: 0.8, attack: 0.004 });

    const ticks = 12 + Math.floor(Math.random() * 8);
    for (let i = 0; i < ticks; i++) {
      const when = 0.12 + Math.random() * 0.85;
      const dur = 0.02 + Math.random() * 0.035;
      this._noise(dur, {
        gain: 0.05 + Math.random() * 0.09,
        filterType: 'highpass',
        freq: 2500 + Math.random() * 3500,
        q: 0.5,
        attack: 0.002,
        when,
      });
    }

    // 远处回响：延迟一点的低声滚动尾音
    const echoAt = 0.2 + Math.random() * 0.14;
    this._noise(0.95, { gain: 0.11, filterType: 'lowpass', freq: 320 * r, freqEnd: 90, q: 0.5, attack: 0.06, when: echoAt });
    this._tone({ type: 'sine', freq: 58 * r, freqEnd: 32, duration: 0.9, gain: 0.1, attack: 0.08, when: echoAt });
  }

  /** 倒数滴答（3-2-1） */
  playTick() {
    if (!this._ensure() || this.hidden) return;
    this._tone({ type: 'sine', freq: 880, freqEnd: 660, duration: 0.1, gain: 0.18, attack: 0.003 });
    this._noise(0.045, { gain: 0.06, filterType: 'highpass', freq: 3200, q: 0.6, attack: 0.002 });
  }

  /** 跨年钟声：低沉的钟体泛音，长衰减 */
  playBell() {
    if (!this._ensure() || this.hidden) return;
    const base = 220;
    const partials = [
      [0.5, 0.3, 3.4],
      [1, 0.22, 2.8],
      [1.19, 0.13, 2.2],
      [1.5, 0.08, 1.6],
      [2, 0.07, 1.1],
      [2.74, 0.04, 0.7],
    ];
    for (const [mul, gain, dur] of partials) {
      this._tone({ type: 'sine', freq: base * mul, duration: dur, gain, attack: 0.004 });
    }
    this._noise(0.18, { gain: 0.08, filterType: 'bandpass', freq: 1800, q: 0.8, attack: 0.004 });
  }

  // ---------- 互动玩法音效 ----------

  /** 烟花音阶音：八音盒感单音（按点击高度映射 MIDI 音高） */
  playNote(midi, { gain = 0.12, when = 0 } = {}) {
    if (!this._ensure() || this.hidden) return;
    const m = Number.isFinite(midi) ? Math.min(108, Math.max(0, midi)) : 69;
    const freq = midiToFreq(m);
    this._tone({ type: 'sine', freq, duration: 0.55, gain, when, attack: 0.004 });
    this._tone({ type: 'sine', freq: freq * 2, duration: 0.3, gain: gain * 0.28, when, attack: 0.003 });
    this._tone({ type: 'sine', freq: freq * 3.01, duration: 0.18, gain: gain * 0.1, when, attack: 0.002 });
  }

  /** 湖面喷泉：上冲水花噪声 + 细碎清亮水珠 */
  playFountain() {
    if (!this._ensure() || this.hidden) return;
    const r = 0.92 + Math.random() * 0.16;
    this._tone({ type: 'sine', freq: 260 * r, freqEnd: 540 * r, duration: 0.3, gain: 0.12, attack: 0.02 });
    this._noise(1.25, { gain: 0.1, filterType: 'bandpass', freq: 650 * r, freqEnd: 2600 * r, q: 1.1, attack: 0.08 });
    for (let i = 0; i < 9; i++) {
      const when = 0.08 + Math.random() * 1.0;
      this._noise(0.03 + Math.random() * 0.03, {
        gain: 0.03 + Math.random() * 0.04,
        filterType: 'highpass',
        freq: 2600 + Math.random() * 2400,
        q: 0.6,
        attack: 0.002,
        when,
      });
    }
  }

  /** 压轴烟花瀑布：开场轰鸣 + 持续下行的簌簌声与噼啪星光 */
  playWaterfall() {
    if (!this._ensure() || this.hidden) return;
    this._tone({ type: 'sine', freq: 140, freqEnd: 42, duration: 0.9, gain: 0.28, attack: 0.01 });
    this._noise(0.9, { gain: 0.2, filterType: 'lowpass', freq: 1600, freqEnd: 240, q: 0.7, attack: 0.02 });
    this._noise(3.2, { gain: 0.15, filterType: 'bandpass', freq: 4200, freqEnd: 1400, q: 0.6, attack: 0.15 });
    this._noise(2.8, { gain: 0.09, filterType: 'highpass', freq: 5200, q: 0.5, attack: 0.25 });
    for (let i = 0; i < 42; i++) {
      const when = 0.08 + Math.random() * 3.0;
      this._noise(0.025 + Math.random() * 0.03, {
        gain: 0.035 + Math.random() * 0.055,
        filterType: 'highpass',
        freq: 3000 + Math.random() * 3500,
        q: 0.5,
        attack: 0.002,
        when,
      });
    }
  }

  /** 长按蓄力开始：持续上滑音 */
  startCharge() {
    if (!this._ensure() || this.hidden) return;
    this.stopCharge(false);
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(180, t0);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.075, t0 + 0.12);
    osc.connect(g).connect(this.sfxGain);
    osc.start(t0);
    this.charge = { osc, gain: g };
  }

  /** 蓄力进度 0..1 → 音高与音量上滑 */
  setCharge(power) {
    if (!this.charge || !this.ctx) return;
    const p = Math.min(1, Math.max(0, Number(power) || 0));
    const now = this.ctx.currentTime;
    this.charge.osc.frequency.setTargetAtTime(180 + p * 920, now, 0.04);
    this.charge.gain.gain.setTargetAtTime(0.06 + p * 0.05, now, 0.05);
  }

  /** 结束蓄力：fired 为 true 时追加发射短音，否则只淡出 */
  stopCharge(fired = true) {
    const ch = this.charge;
    if (!ch || !this.ctx) return;
    this.charge = null;
    const now = this.ctx.currentTime;
    ch.gain.gain.cancelScheduledValues(now);
    ch.gain.gain.setTargetAtTime(0.0001, now, 0.025);
    ch.osc.stop(now + 0.16);
    if (fired) {
      this._tone({ type: 'sine', freq: 96, freqEnd: 44, duration: 0.22, gain: 0.2, attack: 0.006 });
      this._noise(0.25, { gain: 0.14, filterType: 'lowpass', freq: 1400, freqEnd: 260, q: 0.7, attack: 0.006 });
    }
  }

  /** 新年签风铃：明亮上行琶音 */
  playFortune() {
    if (!this._ensure() || this.hidden) return;
    const notes = [72, 76, 79, 84];
    notes.forEach((midi, i) => {
      this._tone({ type: 'sine', freq: midiToFreq(midi), duration: 0.9, gain: 0.12, when: i * 0.09, attack: 0.004 });
      this._tone({ type: 'triangle', freq: midiToFreq(midi + 12), duration: 0.5, gain: 0.035, when: i * 0.09, attack: 0.004 });
    });
    this._noise(0.06, { gain: 0.04, filterType: 'highpass', freq: 5200, q: 0.6, attack: 0.002, when: 0.27 });
  }

  /** 天灯升空：轻柔两音钟 */
  playLantern() {
    if (!this._ensure() || this.hidden) return;
    this._tone({ type: 'sine', freq: 523.25, duration: 0.55, gain: 0.08, attack: 0.02 });
    this._tone({ type: 'sine', freq: 783.99, duration: 0.75, gain: 0.065, when: 0.12, attack: 0.02 });
    this._noise(0.5, { gain: 0.03, filterType: 'bandpass', freq: 2400, q: 0.8, attack: 0.1 });
  }

  /** 盲盒开启：普通短促爆音 / 稀有双音 / 传说上行琶音 */
  playBox(rarity = 'common') {
    if (!this._ensure() || this.hidden) return;
    this._noise(0.14, { gain: 0.1, filterType: 'bandpass', freq: 1600, freqEnd: 600, q: 1.1, attack: 0.004 });
    if (rarity === 'rare') {
      this._tone({ type: 'sine', freq: 659.25, duration: 0.45, gain: 0.1, attack: 0.005, when: 0.05 });
      this._tone({ type: 'sine', freq: 987.77, duration: 0.6, gain: 0.09, attack: 0.005, when: 0.16 });
    } else if (rarity === 'ssr') {
      [60, 64, 67, 72, 76].forEach((midi, i) => {
        this._tone({ type: 'sine', freq: midiToFreq(midi), duration: 0.8, gain: 0.11, attack: 0.004, when: 0.05 + i * 0.08 });
      });
      this._noise(0.4, { gain: 0.05, filterType: 'highpass', freq: 4200, q: 0.7, attack: 0.01, when: 0.3 });
    } else {
      this._tone({ type: 'sine', freq: 440, duration: 0.22, gain: 0.09, attack: 0.004, when: 0.03 });
    }
  }

  // ---------- 背景音乐 ----------

  startMusic() {
    const ctx = this._ensure();
    if (!ctx) return;
    if (ctx.state === 'suspended' && !this.hidden) ctx.resume().catch(() => {});
    if (this.musicOn) return;
    this.musicOn = true;
    this.musicSession += 1;
    this.beatCursor = 0;
    this.nextNoteTime = ctx.currentTime + 0.15;
    const now = ctx.currentTime;
    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setValueAtTime(0.0001, now);
    this.musicGain.gain.linearRampToValueAtTime(0.9, now + 0.6);
    this.musicTimer = setInterval(() => this._schedule(), 100);
    this._schedule();
  }

  stopMusic() {
    if (!this.musicOn) return;
    this.musicOn = false;
    this.musicSession += 1;
    clearInterval(this.musicTimer);
    this.musicTimer = 0;
    if (this.ctx) {
      const now = this.ctx.currentTime;
      this.musicGain.gain.cancelScheduledValues(now);
      this.musicGain.gain.setValueAtTime(Math.max(0.0001, this.musicGain.gain.value), now);
      this.musicGain.gain.linearRampToValueAtTime(0.0001, now + 0.25);
    }
  }

  /** 切换音乐开关，返回切换后的状态 */
  toggleMusic() {
    if (this.musicOn) {
      this.stopMusic();
      return false;
    }
    this.startMusic();
    return this.musicOn;
  }

  _schedule() {
    const ctx = this.ctx;
    if (!ctx || !this.musicOn) return;
    while (this.nextNoteTime < ctx.currentTime + 0.5) {
      const beat = this.beatCursor;
      // 第 0 拍是弱起，之后 64 拍按小节对齐和弦
      const phraseBeat = (((beat - 1) % MUSIC_PHRASE_BEATS) + MUSIC_PHRASE_BEATS) % MUSIC_PHRASE_BEATS;
      const bar = Math.floor(phraseBeat / 4);
      const beatInBar = phraseBeat % 4;
      const when = this.nextNoteTime;

      const note = MELODY_AT_BEAT[beat];
      if (note) this._scheduleNote(note.midi, note.beats, when);

      const chord = MUSIC_CHORDS[MUSIC_BARS[bar]];
      if (beatInBar === 0) this._schedulePad(chord.pad, when, MUSIC_BEAT * 4);
      if (beatInBar === 0 || beatInBar === 2) this._scheduleBass(chord.bass, when);
      this._scheduleShimmer(when, beatInBar % 2 === 1);
      if (typeof this.onBeat === 'function') {
        this.onBeat({
          beat,
          bar,
          beatInBar,
          delayMs: Math.max(0, (when - ctx.currentTime) * 1000),
          session: this.musicSession,
        });
      }

      this.nextNoteTime += MUSIC_BEAT;
      this.beatCursor = (beat + 1) % MUSIC_TOTAL_BEATS;
    }
  }

  _scheduleNote(midi, beats, when) {
    const ctx = this.ctx;
    const freq = midiToFreq(midi);
    const dur = Math.max(0.3, beats * MUSIC_BEAT * 0.95 + 0.25);
    // 八音盒音色：基音 + 两个高次泛音，指数衰减
    const partials = [
      [1, 1.0],
      [2, 0.28],
      [3.01, 0.1],
    ];
    for (const [mul, amp] of partials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq * mul;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(0.15 * amp, when + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      osc.connect(g).connect(this.musicGain);
      osc.start(when);
      osc.stop(when + dur + 0.05);
    }
  }

  _schedulePad(notes, when, dur) {
    const ctx = this.ctx;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1100;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(0.035, when + 0.35);
    g.gain.setValueAtTime(0.035, when + Math.max(0.4, dur - 0.25));
    g.gain.linearRampToValueAtTime(0.0001, when + dur);
    filter.connect(g).connect(this.musicGain);
    for (const m of notes) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = midiToFreq(m);
      osc.detune.value = (Math.random() - 0.5) * 6;
      osc.connect(filter);
      osc.start(when);
      osc.stop(when + dur + 0.05);
    }
  }

  _scheduleBass(midi, when) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = midiToFreq(midi);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(0.11, when + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.55);
    osc.connect(g).connect(this.musicGain);
    osc.start(when);
    osc.stop(when + 0.6);
  }

  /** 细碎的铃音点缀 */
  _scheduleShimmer(when, accent) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 6200;
    filter.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(accent ? 0.045 : 0.028, when + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.09);
    src.connect(filter).connect(g).connect(this.musicGain);
    src.start(when, Math.random() * 1.5);
    src.stop(when + 0.12);
  }
}
