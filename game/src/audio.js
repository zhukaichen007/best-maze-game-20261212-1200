// audio.js — every sound is synthesised with WebAudio: soft footsteps on
// moss, dewlight chimes, a brass key, a gate swinging open, a wisp's sting,
// and a slow night-pad under it all. No files, no network.

export class LanternAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.orbStep = 0;
    this.padNodes = null;
  }

  // Browsers only allow sound after a gesture; the first key or click wakes it.
  wake() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);
    this.startPad();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.55;
    return this.muted;
  }

  tone(freq, { type = 'sine', dur = 0.2, gain = 0.15, slide = 0, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(env).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noise({ dur = 0.12, gain = 0.1, freq = 800, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = 0.8;
    const env = this.ctx.createGain();
    env.gain.value = gain;
    src.connect(filter).connect(env).connect(this.master);
    src.start(t0);
  }

  // A quiet two-chord pad that breathes under the whole run.
  startPad() {
    if (!this.ctx || this.padNodes) return;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.035;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 620;
    gain.connect(filter).connect(this.master);
    const oscs = [110, 164.81, 220, 261.63].map((freq) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      osc.connect(gain);
      osc.start();
      return osc;
    });
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain).connect(filter.frequency);
    lfo.start();
    this.padNodes = { gain, oscs, lfo };
  }

  footstep(sprinting) {
    this.noise({ dur: 0.07, gain: sprinting ? 0.05 : 0.032, freq: sprinting ? 520 : 380 });
  }

  bump() {
    this.noise({ dur: 0.09, gain: 0.07, freq: 190 });
    this.tone(82, { type: 'sine', dur: 0.1, gain: 0.05, slide: -30 });
  }

  // Dewlight orbs climb a pentatonic ladder the longer the chain runs.
  orb() {
    const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];
    const freq = scale[this.orbStep % scale.length];
    this.orbStep += 1;
    this.tone(freq, { dur: 0.34, gain: 0.11 });
    this.tone(freq * 2, { dur: 0.2, gain: 0.035 });
  }

  resetOrbChain() { this.orbStep = 0; }

  key() {
    this.tone(1318.51, { type: 'triangle', dur: 0.16, gain: 0.12 });
    this.tone(1760, { type: 'triangle', dur: 0.3, gain: 0.12, delay: 0.09 });
    this.noise({ dur: 0.06, gain: 0.05, freq: 3400, delay: 0.02 });
  }

  lockedGate() {
    this.tone(196, { type: 'square', dur: 0.12, gain: 0.05 });
    this.tone(147, { type: 'square', dur: 0.16, gain: 0.05, delay: 0.11 });
    this.noise({ dur: 0.1, gain: 0.06, freq: 900 });
  }

  gateOpen() {
    this.noise({ dur: 0.7, gain: 0.05, freq: 300 });
    [392, 523.25, 659.25, 783.99].forEach((freq, i) => {
      this.tone(freq, { type: 'triangle', dur: 0.5, gain: 0.11, delay: i * 0.1 });
    });
  }

  wispSting() {
    this.tone(880, { type: 'sawtooth', dur: 0.28, gain: 0.07, slide: -520 });
    this.noise({ dur: 0.22, gain: 0.09, freq: 2200 });
  }

  wispNear() {
    this.tone(1567.98, { type: 'sine', dur: 0.4, gain: 0.028, slide: 240 });
  }

  lowOil() {
    this.tone(659.25, { dur: 0.14, gain: 0.07 });
    this.tone(659.25, { dur: 0.14, gain: 0.07, delay: 0.18 });
  }

  click() { this.tone(740, { type: 'triangle', dur: 0.07, gain: 0.07 }); }

  levelClear() {
    [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((freq, i) => {
      this.tone(freq, { type: 'triangle', dur: 0.55, gain: 0.12, delay: i * 0.11 });
    });
  }

  darkOut() {
    this.tone(330, { type: 'triangle', dur: 0.9, gain: 0.12, slide: -220 });
    this.noise({ dur: 0.8, gain: 0.04, freq: 240 });
  }

  dawnWin() {
    [392, 523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1567.98].forEach((freq, i) => {
      this.tone(freq, { type: 'triangle', dur: 0.7, gain: 0.12, delay: i * 0.14 });
    });
  }
}
