// Fully procedural audio: a gentle medieval-inspired generative score and
// synthesized sound effects. No external audio assets are required.
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

export class AudioEngine {
  constructor() {
    this.ctx = null; this.started = false; this.enabled = true;
    this.musicVol = 0.55; this.sfxVol = 0.7;
    this.nextChord = 0; this.nextNote = 0; this.chordIndex = 0; this.noteIndex = 0;
    this.padOsc = [];
  }
  init() {
    if (this.started) { this.ctx?.resume().catch(() => {}); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.9; this.master.connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = this.musicVol * 0.8; this.musicGain.connect(this.master);
      this.sfxGain = this.ctx.createGain(); this.sfxGain.gain.value = this.sfxVol; this.sfxGain.connect(this.master);
      // noise buffer
      const len = this.ctx.sampleRate * 1.5;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      // simple pluck delay
      this.delay = this.ctx.createDelay(1.0); this.delay.delayTime.value = 0.34;
      this.delayFb = this.ctx.createGain(); this.delayFb.gain.value = 0.32;
      this.delayWet = this.ctx.createGain(); this.delayWet.gain.value = 0.35;
      this.delay.connect(this.delayFb); this.delayFb.connect(this.delay);
      this.delay.connect(this.delayWet); this.delayWet.connect(this.musicGain);
      // soft pad voices
      const padGain = this.ctx.createGain(); padGain.gain.value = 0.12;
      const filter = this.ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 620; filter.Q.value = 0.4;
      padGain.connect(filter); filter.connect(this.musicGain);
      this.padGain = padGain;
      for (let i = 0; i < 4; i++) {
        const osc = this.ctx.createOscillator(); osc.type = i === 0 ? 'sine' : 'triangle';
        const g = this.ctx.createGain(); g.gain.value = i === 0 ? 0.32 : 0.15;
        osc.connect(g); g.connect(padGain); osc.start();
        this.padOsc.push({ osc, gain: g });
      }
      this.chords = [
        [50, 57, 62, 65], // D A D F
        [46, 53, 58, 62], // Bb F Bb D
        [48, 55, 60, 64], // C G C E
        [45, 52, 57, 60], // A E A C
        [50, 57, 62, 69], // D A D A (open)
        [43, 50, 55, 59], // G D G B
      ];
      this.scale = [62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81];
      this.started = true;
      this.nextChord = this.ctx.currentTime + 0.1; this.nextNote = this.ctx.currentTime + 1.6;
      this.setChord(0);
    } catch (e) { console.warn('Audio init failed', e); }
  }
  setChord(i) {
    if (!this.ctx) return;
    const chord = this.chords[i % this.chords.length];
    const t = this.ctx.currentTime;
    this.padOsc.forEach((p, k) => { p.osc.frequency.setTargetAtTime(midi(chord[k]), t, 1.6); });
  }
  setMusicVolume(v) { this.musicVol = v; if (this.musicGain) this.musicGain.gain.setTargetAtTime(v * 0.8, this.ctx.currentTime, 0.08); }
  setSfxVolume(v) { this.sfxVol = v; if (this.sfxGain) this.sfxGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  setEnabled(on) { this.enabled = on; if (this.master) this.master.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.05); }
  update(dt, ctxState = {}) {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    if (ctxState.paused) return;
    if (now >= this.nextChord) {
      this.chordIndex = (this.chordIndex + 1) % this.chords.length;
      this.setChord(this.chordIndex);
      this.nextChord = now + 9.5;
    }
    if (now >= this.nextNote) {
      const tension = ctxState.tension || 0; // 0 calm, 1 combat
      const step = ctxState.combat ? 0.3 : (ctxState.night ? 1.15 : 0.72);
      this.nextNote = now + step * (0.75 + Math.random() * 0.5);
      const pattern = this.chordIndex;
      const chance = ctxState.combat ? 0.72 : (ctxState.night ? 0.42 : 0.58);
      if (Math.random() < chance) {
        const idx = (this.noteIndex + Math.floor(Math.random() * 3)) % this.scale.length;
        this.noteIndex = idx;
        const note = this.scale[idx] - (pattern === 3 ? 2 : 0);
        this.pluck(midi(note), ctxState.combat ? 0.035 : 0.05, ctxState.combat ? 0.7 : 1.5);
        if (tension > 0.5 && Math.random() < 0.4) this.pluck(midi(note - 5), 0.028, 0.9);
      }
    }
  }
  pluck(freq, vol = 0.045, dur = 1.4) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const [type, det, mul] of [['triangle', 0, 1], ['sine', 7, 2]]) {
      const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = freq * mul; o.detune.value = det;
      const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol * (mul === 1 ? 1 : 0.35), t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.musicGain); g.connect(this.delay);
      o.start(t); o.stop(t + dur + 0.05);
    }
  }
  tone({ freq = 440, freqEnd = null, type = 'sine', dur = 0.2, vol = 0.2, attack = 0.005, delay = 0, dest = null, curve = 'exp' }) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + dur);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack);
    if (curve === 'exp') g.gain.exponentialRampToValueAtTime(0.0001, t + dur); else g.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || this.sfxGain);
    o.start(t); o.stop(t + dur + 0.05);
  }
  noise({ dur = 0.2, vol = 0.2, freq = 800, freqEnd = null, q = 1, type = 'bandpass', delay = 0 }) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.sfxGain);
    src.start(t, Math.random() * 0.6); src.stop(t + dur + 0.05);
  }
  sfx(name, data = {}) {
    if (!this.ctx || !this.enabled) return;
    switch (name) {
      case 'click': this.tone({ freq: 520, freqEnd: 360, type: 'triangle', dur: 0.08, vol: 0.08 }); break;
      case 'swing':
        this.noise({ dur: 0.2, vol: 0.22, freq: 700 + Math.random() * 300, freqEnd: 2600, q: 1.4 });
        this.tone({ freq: 260, freqEnd: 110, type: 'sine', dur: 0.16, vol: 0.06 });
        break;
      case 'hit':
        this.tone({ freq: 150, freqEnd: 52, type: 'sine', dur: 0.19, vol: 0.4 });
        this.noise({ dur: 0.13, vol: 0.3, freq: 1900, freqEnd: 500, q: 0.9 });
        this.tone({ freq: 820, freqEnd: 410, type: 'triangle', dur: 0.1, vol: 0.12 });
        break;
      case 'heavyHit':
        this.tone({ freq: 120, freqEnd: 38, type: 'sine', dur: 0.34, vol: 0.55 });
        this.noise({ dur: 0.22, vol: 0.36, freq: 1400, freqEnd: 260, q: 0.7 });
        break;
      case 'hurt':
        this.tone({ freq: 230, freqEnd: 85, type: 'sawtooth', dur: 0.26, vol: 0.18 });
        this.noise({ dur: 0.15, vol: 0.25, freq: 600, freqEnd: 240, q: 0.8 });
        break;
      case 'block':
        this.tone({ freq: 880, freqEnd: 720, type: 'square', dur: 0.13, vol: 0.1 });
        this.tone({ freq: 1650, freqEnd: 1300, type: 'sine', dur: 0.22, vol: 0.12 });
        this.noise({ dur: 0.1, vol: 0.16, freq: 2800, q: 2 });
        break;
      case 'dodge': this.noise({ dur: 0.26, vol: 0.18, freq: 380, freqEnd: 900, q: 0.8 }); break;
      case 'jump': this.tone({ freq: 180, freqEnd: 300, type: 'triangle', dur: 0.14, vol: 0.1 }); break;
      case 'step': this.noise({ dur: 0.09, vol: 0.06 + (data.run ? 0.04 : 0), freq: 380 + Math.random() * 120, freqEnd: 180, q: 1.2, type: 'lowpass' }); break;
      case 'coin':
        this.tone({ freq: 1318, type: 'triangle', dur: 0.14, vol: 0.14 }); this.tone({ freq: 1760, type: 'triangle', dur: 0.28, vol: 0.13, delay: 0.08 });
        break;
      case 'pickup':
        [72, 76, 79, 84].forEach((n, i) => this.tone({ freq: midi(n), type: 'triangle', dur: 0.35, vol: 0.13, delay: i * 0.07 }));
        break;
      case 'herb':
        [81, 84, 88, 91].forEach((n, i) => this.tone({ freq: midi(n), type: 'sine', dur: 0.45, vol: 0.11, delay: i * 0.06 }));
        break;
      case 'chest':
        this.tone({ freq: 170, freqEnd: 120, type: 'sawtooth', dur: 0.28, vol: 0.07 });
        [67, 72, 76, 79, 84].forEach((n, i) => this.tone({ freq: midi(n), type: 'triangle', dur: 0.5, vol: 0.14, delay: 0.22 + i * 0.085 }));
        break;
      case 'quest':
        [62, 69, 74, 78, 81].forEach((n, i) => this.tone({ freq: midi(n), type: 'triangle', dur: 1.1, vol: 0.12, delay: i * 0.11 }));
        this.tone({ freq: midi(50), type: 'sine', dur: 1.8, vol: 0.16, delay: 0.1 });
        break;
      case 'victory':
        [50, 57, 62, 66, 69, 74, 78, 81, 86].forEach((n, i) => this.tone({ freq: midi(n), type: 'triangle', dur: 2.2, vol: 0.11, delay: i * 0.15 }));
        break;
      case 'heal':
        [76, 79, 84].forEach((n, i) => this.tone({ freq: midi(n), type: 'sine', dur: 0.55, vol: 0.13, delay: i * 0.08 }));
        break;
      case 'error': this.tone({ freq: 160, freqEnd: 110, type: 'square', dur: 0.16, vol: 0.08 }); break;
      case 'roar':
        this.tone({ freq: 85, freqEnd: 48, type: 'sawtooth', dur: 1.0, vol: 0.3 });
        this.tone({ freq: 130, freqEnd: 60, type: 'square', dur: 0.8, vol: 0.12 });
        this.noise({ dur: 1.0, vol: 0.26, freq: 240, freqEnd: 110, q: 0.7, type: 'lowpass' });
        break;
      case 'wolf': this.tone({ freq: 320, freqEnd: 190, type: 'sawtooth', dur: 0.34, vol: 0.1 }); break;
      case 'slam':
        this.tone({ freq: 95, freqEnd: 30, type: 'sine', dur: 0.6, vol: 0.6 });
        this.noise({ dur: 0.5, vol: 0.42, freq: 500, freqEnd: 100, q: 0.6, type: 'lowpass' });
        break;
      case 'gate':
        this.tone({ freq: 70, freqEnd: 55, type: 'sawtooth', dur: 1.2, vol: 0.16 });
        this.noise({ dur: 1.1, vol: 0.16, freq: 260, freqEnd: 160, q: 2.5 });
        break;
      case 'death':
        [62, 60, 57, 50, 45].forEach((n, i) => this.tone({ freq: midi(n), type: 'triangle', dur: 1.0, vol: 0.14, delay: i * 0.22 }));
        break;
      default: break;
    }
  }
}
