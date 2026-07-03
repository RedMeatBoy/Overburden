// audio.js — WebAudio synth: pick clinks, blast thumps, the cash-register
// ding of fiscal joy, and the Receiver's ominous compliance drone.

export class AudioSystem {
  constructor() {
    this.ctx = null; this.master = null; this.muted = false;
    this.last = new Map();
    this.drone = null;
  }
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    this.master.connect(this.ctx.destination);
    const n = this.ctx.sampleRate * 0.5;
    this.noise = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.55; }

  tone(f, t, dur, type, vol, slide) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }
  noiseB(t, dur, vol, freq, low) {
    if (!this.ctx) return;
    const s = this.ctx.createBufferSource(); s.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = low ? 'lowpass' : 'highpass'; f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master);
    s.start(t); s.stop(t + dur + 0.02);
  }

  sfx(name) {
    if (!this.ctx || this.muted) return;
    const now = performance.now();
    if (now - (this.last.get(name) || 0) < 50) return;
    this.last.set(name, now);
    const t = this.ctx.currentTime;
    switch (name) {
      case 'pick': this.tone(1800 + Math.random() * 600, t, 0.05, 'triangle', 0.1, 900); this.noiseB(t, 0.03, 0.06, 4000); break;
      case 'break': this.noiseB(t, 0.15, 0.16, 900, true); this.tone(140, t, 0.1, 'square', 0.08, 80); break;
      case 'jump': this.tone(300, t, 0.09, 'sine', 0.07, 480); break;
      case 'step': this.noiseB(t, 0.04, 0.05, 1200, true); break;
      case 'grab': this.tone(500, t, 0.05, 'sine', 0.06, 620); break;
      case 'blast': this.noiseB(t, 0.5, 0.4, 500, true); this.tone(70, t, 0.4, 'sine', 0.3, 30); break;
      case 'fuse': this.noiseB(t, 0.1, 0.05, 5000); break;
      case 'whoosh': this.noiseB(t, 0.28, 0.2, 700, true); break;
      case 'rumble': this.noiseB(t, 0.8, 0.16, 220, true); break;
      case 'collapse': this.noiseB(t, 0.55, 0.34, 350, true); this.tone(60, t, 0.4, 'sine', 0.2, 35); break;
      case 'clink': this.tone(1300, t, 0.06, 'triangle', 0.1, 1700); break;
      case 'ding': // the cheerful cash register
        this.tone(1320, t, 0.1, 'square', 0.09);
        this.tone(1760, t + 0.09, 0.18, 'square', 0.08);
        this.noiseB(t + 0.02, 0.05, 0.04, 5000);
        break;
      case 'coin': this.tone(990, t, 0.05, 'square', 0.07); this.tone(1480, t + 0.05, 0.1, 'square', 0.06); break;
      case 'hurt': this.tone(220, t, 0.15, 'sawtooth', 0.14, 90); break;
      case 'squawk': this.tone(900, t, 0.08, 'sawtooth', 0.09, 1300); this.tone(700, t + 0.09, 0.07, 'sawtooth', 0.08, 500); break;
      case 'chitter': for (let i = 0; i < 3; i++) this.tone(1200 + i * 200, t + i * 0.05, 0.04, 'square', 0.05); break;
      case 'rev': this.tone(90, t, 0.5, 'sawtooth', 0.1, 260); break;
      case 'clank': this.tone(420, t, 0.08, 'square', 0.12, 180); this.noiseB(t, 0.06, 0.08, 2500); break;
      case 'whinny': this.tone(700, t, 0.12, 'sawtooth', 0.07, 1100); this.tone(880, t + 0.12, 0.14, 'sawtooth', 0.06, 500); break;
      case 'splash': this.noiseB(t, 0.25, 0.14, 1000, true); break;
      case 'pop': this.tone(500, t, 0.06, 'triangle', 0.1, 850); break;
      case 'rope': this.noiseB(t, 0.12, 0.08, 2000); this.tone(240, t + 0.1, 0.05, 'square', 0.05); break;
      case 'buy': this.tone(780, t, 0.06, 'square', 0.08); this.tone(1170, t + 0.06, 0.1, 'square', 0.07); break;
      case 'deny': this.tone(180, t, 0.14, 'square', 0.1, 120); break;
      case 'gavel': this.noiseB(t, 0.1, 0.2, 600, true); this.tone(120, t, 0.15, 'square', 0.12, 60); break;
      case 'fanfare': [392, 494, 587, 784].forEach((f, i) => this.tone(f, t + i * 0.11, 0.2, 'square', 0.09)); break;
      case 'sad': [330, 311, 294, 233].forEach((f, i) => this.tone(f, t + i * 0.22, 0.28, 'sawtooth', 0.08, f * 0.95)); break;
      case 'boss': this.tone(55, t, 0.8, 'sawtooth', 0.16, 40); this.noiseB(t, 0.6, 0.12, 300, true); break;
    }
  }

  // The Receiver's drone: sustained dread while it stalks you.
  startDrone() {
    if (!this.ctx || this.drone) return;
    const o1 = this.ctx.createOscillator(), o2 = this.ctx.createOscillator(), g = this.ctx.createGain();
    o1.type = 'sawtooth'; o1.frequency.value = 55;
    o2.type = 'sine'; o2.frequency.value = 58; // beat frequency = discomfort
    g.gain.value = 0;
    g.gain.setTargetAtTime(this.muted ? 0 : 0.06, this.ctx.currentTime, 0.5);
    o1.connect(g); o2.connect(g); g.connect(this.master);
    o1.start(); o2.start();
    this.drone = { o1, o2, g };
  }
  stopDrone() {
    if (!this.drone) return;
    const d = this.drone;
    this.drone = null;
    d.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3);
    setTimeout(() => { try { d.o1.stop(); d.o2.stop(); } catch (e) {} }, 900);
  }
}
