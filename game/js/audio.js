// audio.js — all sound is synthesised live with WebAudio: no audio files,
// no network. Engine hum, scan ping, survey chime, discovery fanfare, alarm.
export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      // Engine hum: two detuned saws through a low-pass, gain follows thrust.
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = "sawtooth";
      this.engineOsc.frequency.value = 52;
      const osc2 = this.ctx.createOscillator();
      osc2.type = "sawtooth";
      osc2.frequency.value = 55;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 320;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(filter);
      osc2.connect(filter);
      filter.connect(this.engineGain);
      this.engineGain.connect(this.ctx.destination);
      this.engineOsc.start();
      osc2.start();
      this.engineOsc2 = osc2;
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
  }

  setEngine(on, speedRatio) {
    if (!this.ctx || !this.engineGain) return;
    const target = this.muted ? 0 : (on ? 0.035 + speedRatio * 0.05 : 0.012);
    this.engineGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.12);
    this.engineOsc.frequency.setTargetAtTime(52 + speedRatio * 46, this.ctx.currentTime, 0.15);
  }

  blip(freq, dur, type, vol, when = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type || "sine";
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol || 0.12, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(this.ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  scanPing() {
    this.blip(880, 0.5, "sine", 0.14);
    this.blip(1320, 0.7, "sine", 0.08, 0.12);
  }

  surveyTick() { this.blip(660, 0.12, "triangle", 0.07); }

  discovery() {
    [523, 659, 784, 1046].forEach((f, i) => this.blip(f, 0.5, "triangle", 0.12, i * 0.09));
  }

  warp() {
    [220, 330, 440, 660, 880].forEach((f, i) => this.blip(f, 0.35, "sine", 0.1, i * 0.07));
  }

  mission() {
    [784, 988, 1175].forEach((f, i) => this.blip(f, 0.3, "triangle", 0.11, i * 0.08));
  }

  coin() {
    this.blip(1244, 0.16, "square", 0.06);
    this.blip(1661, 0.24, "square", 0.05, 0.08);
  }

  alarm() {
    this.blip(220, 0.3, "sawtooth", 0.09);
    this.blip(180, 0.3, "sawtooth", 0.09, 0.16);
  }

  thud() { this.blip(90, 0.25, "sine", 0.2); }

  toggleMute() {
    this.muted = !this.muted;
    if (this.engineGain) this.engineGain.gain.value = 0;
    return this.muted;
  }
}
