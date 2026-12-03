/**
 * Procedural Web Audio Maritime Soundscape & SFX Synthesizer.
 * Generates ambient ocean surf, wind whoosh, harmonic checkpoint chimes,
 * golden relic sparkles, wind boost gusts, hull collision thuds, and victory fanfare.
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this._master = null;
    this._surfGain = null;
    this._surfFilter = null;
    this._windGain = null;
    this._windFilter = null;
    this._unlocked = false;
  }

  unlock() {
    if (this._unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this._master = this.ctx.createGain();
      this._master.gain.value = this.muted ? 0 : 0.42;
      this._master.connect(this.ctx.destination);

      // Build looped brown-ish noise buffer for realistic ocean surf & sea wind
      const bufferSize = this.ctx.sampleRate * 3;
      const noiseBuf = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.03 * white) / 1.03;
        lastOut = data[i];
        data[i] *= 2.8;
      }

      // 1. Ocean surf bed
      const surfSrc = this.ctx.createBufferSource();
      surfSrc.buffer = noiseBuf;
      surfSrc.loop = true;

      this._surfFilter = this.ctx.createBiquadFilter();
      this._surfFilter.type = 'lowpass';
      this._surfFilter.frequency.value = 340;

      this._surfGain = this.ctx.createGain();
      this._surfGain.gain.value = 0.16;

      surfSrc.connect(this._surfFilter);
      this._surfFilter.connect(this._surfGain);
      this._surfGain.connect(this._master);
      surfSrc.start();

      // 2. Sail wind rush
      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = noiseBuf;
      windSrc.loop = true;

      this._windFilter = this.ctx.createBiquadFilter();
      this._windFilter.type = 'bandpass';
      this._windFilter.frequency.value = 620;
      this._windFilter.Q.value = 1.4;

      this._windGain = this.ctx.createGain();
      this._windGain.gain.value = 0.04;

      windSrc.connect(this._windFilter);
      this._windFilter.connect(this._windGain);
      this._windGain.connect(this._master);
      windSrc.start();

      this._unlocked = true;
    } catch {
      // Silently ignore if browser blocks audio
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this._master && this.ctx) {
      this._master.gain.setTargetAtTime(this.muted ? 0 : 0.42, this.ctx.currentTime, 0.06);
    }
    return this.muted;
  }

  updateAmbient(time, shipSpeedKnots, boostActive) {
    if (!this._unlocked || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const speedNorm = Math.min(1, Math.abs(shipSpeedKnots) / 30);

    // Gentle ocean swell breathing
    const waveBreath = 0.5 + 0.5 * Math.sin(time * 0.65);
    this._surfFilter.frequency.setTargetAtTime(240 + waveBreath * 220 + speedNorm * 180, now, 0.15);
    this._surfGain.gain.setTargetAtTime(0.14 + waveBreath * 0.07 + speedNorm * 0.08, now, 0.15);

    const windVol = 0.03 + speedNorm * 0.14 + (boostActive ? 0.14 : 0);
    this._windFilter.frequency.setTargetAtTime(480 + speedNorm * 580 + (boostActive ? 340 : 0), now, 0.12);
    this._windGain.gain.setTargetAtTime(windVol, now, 0.12);
  }

  playGatePass(combo = 1) {
    if (!this._unlocked || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const baseFreq = 440 * Math.pow(1.06, Math.min(combo, 8));
    const notes = [baseFreq, baseFreq * 1.25, baseFreq * 1.5];

    notes.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.075);

      gain.gain.setValueAtTime(0.001, now + idx * 0.075);
      gain.gain.exponentialRampToValueAtTime(0.22, now + idx * 0.075 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.075 + 0.48);

      osc.connect(gain);
      gain.connect(this._master);
      osc.start(now + idx * 0.075);
      osc.stop(now + idx * 0.075 + 0.5);
    });
  }

  playRelicPickup() {
    if (!this._unlocked || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    [660, 990].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.055);
      gain.gain.setValueAtTime(0.001, now + idx * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.055 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.32);
      osc.connect(gain);
      gain.connect(this._master);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.35);
    });
  }

  playBoost() {
    if (!this._unlocked || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.38);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 600;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.12, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this._master);
    osc.start(now);
    osc.stop(now + 0.48);
  }

  playCollision() {
    if (!this._unlocked || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.24);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(this._master);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  playVictory() {
    if (!this._unlocked || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);
      gain.gain.setValueAtTime(0.001, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.22, now + idx * 0.09 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.95);
      osc.connect(gain);
      gain.connect(this._master);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 1.0);
    });
  }
}
