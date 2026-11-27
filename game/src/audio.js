// audio.js — all sound is synthesised with WebAudio; there are no audio
// assets. An engine hum follows the throttle, plus small cues for ring
// passes, touchdown and the stall warning. Created lazily on the first
// user gesture, and fully optional: the game runs silently without it.

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.warnTimer = 0;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    this.engineOsc.connect(filter).connect(this.engineGain).connect(this.ctx.destination);
    this.engineOsc.start();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.engineGain) this.engineGain.gain.value = 0;
    return this.muted;
  }

  engine(throttle, speed) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    this.engineOsc.frequency.setTargetAtTime(38 + throttle * 64 + speed * 0.35, t, 0.08);
    this.engineGain.gain.setTargetAtTime(0.015 + throttle * 0.05, t, 0.1);
  }

  blip(freqA, freqB, duration = 0.16) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqA, t);
    osc.frequency.setValueAtTime(freqB, t + duration * 0.5);
    gain.gain.setValueAtTime(0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + duration);
  }

  ring() {
    this.blip(880, 1320, 0.18);
  }

  touchdown() {
    this.blip(120, 70, 0.22);
  }

  warning(dt, active) {
    this.warnTimer -= dt;
    if (active && this.warnTimer <= 0) {
      this.blip(620, 620, 0.09);
      this.warnTimer = 0.55;
    }
  }
}
