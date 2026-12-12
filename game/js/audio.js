// Tiny WebAudio synthesizer. No samples, no network, starts only after a gesture.

export class SoundEngine {
  constructor() {
    this.context = null;
    this.master = null;
    this.ambientGain = null;
    this.ambientOscillators = [];
    this.muted = false;
    this.started = false;
    this.stepCounter = 0;
    this.depth = 1;
    try {
      this.muted = localStorage.getItem('lantern-muted') === '1';
    } catch (error) {
      this.muted = false;
    }
  }

  init() {
    if (this.started) {
      if (this.context && this.context.state === 'suspended') this.context.resume();
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    this.context = new AudioCtor();
    this.master = this.context.createGain();
    this.master.gain.value = this.muted ? 0 : 0.42;
    this.master.connect(this.context.destination);
    this.started = true;
    this.startAmbient();
  }

  startAmbient() {
    if (!this.context || this.ambientGain) return;
    const ctx = this.context;
    this.ambientGain = ctx.createGain();
    this.ambientGain.gain.value = 0.18;
    this.ambientGain.connect(this.master);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;
    filter.Q.value = 0.7;
    filter.connect(this.ambientGain);

    const frequencies = [55, 82.4, 110, 164.8];
    frequencies.forEach((frequency, index) => {
      const oscillator = ctx.createOscillator();
      oscillator.type = index % 2 === 0 ? 'sine' : 'triangle';
      oscillator.frequency.value = frequency;
      const gain = ctx.createGain();
      gain.gain.value = 0.15 / (index + 1);
      oscillator.connect(gain);
      gain.connect(filter);
      oscillator.start();
      this.ambientOscillators.push(oscillator);
    });

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.06;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 90;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();
  }

  setDepth(depth) {
    this.depth = depth;
    if (!this.context || !this.ambientOscillators.length) return;
    const root = 55 * Math.pow(0.94, Math.min(11, depth - 1));
    const ratios = [1, 1.498, 2, 2.996];
    this.ambientOscillators.forEach((oscillator, index) => {
      oscillator.frequency.setTargetAtTime(root * ratios[index], this.context.currentTime, 1.4);
    });
    if (this.ambientGain) this.ambientGain.gain.setTargetAtTime(0.18 + Math.min(0.08, depth * 0.006), this.context.currentTime, 1.2);
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.context) this.master.gain.setTargetAtTime(muted ? 0 : 0.42, this.context.currentTime, 0.04);
    try {
      localStorage.setItem('lantern-muted', muted ? '1' : '0');
    } catch (error) {
      // Storage can be unavailable in private windows; audio still works.
    }
  }

  toggleMuted() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  tone(frequency, duration, options = {}) {
    if (!this.context || !this.master || this.muted) return;
    const ctx = this.context;
    const now = ctx.currentTime + (options.delay || 0);
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = options.type || 'sine';
    oscillator.frequency.setValueAtTime(frequency, now);
    if (options.to) oscillator.frequency.exponentialRampToValueAtTime(Math.max(24, options.to), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, options.gain || 0.08), now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain);
    gain.connect(this.master);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
  }

  noise(duration, options = {}) {
    if (!this.context || !this.master || this.muted) return;
    const ctx = this.context;
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let index = 0; index < length; index += 1) {
      channel[index] = (Math.random() * 2 - 1) * (1 - index / length);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = options.filter || 'lowpass';
    filter.frequency.setValueAtTime(options.frequency || 900, ctx.currentTime);
    if (options.toFrequency) filter.frequency.exponentialRampToValueAtTime(options.toFrequency, ctx.currentTime + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(options.gain || 0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start();
  }

  step() {
    this.stepCounter += 1;
    const frequency = this.stepCounter % 2 === 0 ? 92 : 84;
    this.noise(0.035, { gain: 0.035, frequency: 440, filter: 'bandpass' });
    this.tone(frequency, 0.05, { type: 'sine', gain: 0.025 });
  }

  key() {
    this.tone(1046, 0.18, { type: 'triangle', gain: 0.11 });
    this.tone(1568, 0.28, { type: 'sine', gain: 0.08, delay: 0.06 });
  }

  gate() {
    this.noise(0.34, { gain: 0.12, frequency: 360, filter: 'lowpass' });
    this.tone(120, 0.36, { type: 'sawtooth', gain: 0.06, to: 64 });
  }

  gem() {
    this.tone(880, 0.14, { type: 'sine', gain: 0.1 });
    this.tone(1320, 0.22, { type: 'sine', gain: 0.08, delay: 0.055 });
    this.tone(1760, 0.3, { type: 'triangle', gain: 0.055, delay: 0.11 });
  }

  bomb() {
    this.noise(0.5, { gain: 0.2, frequency: 1800, toFrequency: 90, filter: 'lowpass' });
    this.tone(80, 0.5, { type: 'sawtooth', gain: 0.14, to: 38 });
  }

  catch() {
    this.tone(240, 0.5, { type: 'sawtooth', gain: 0.13, to: 70 });
    this.noise(0.4, { gain: 0.15, frequency: 600, filter: 'bandpass' });
  }

  portal() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((note, index) => this.tone(note, 0.45, { type: 'sine', gain: 0.08, delay: index * 0.075 }));
  }

  trap() {
    this.noise(0.22, { gain: 0.13, frequency: 2600, filter: 'highpass' });
    this.tone(180, 0.2, { type: 'square', gain: 0.045, to: 90 });
  }

  oil() {
    this.tone(392, 0.3, { type: 'sine', gain: 0.09 });
    this.tone(587, 0.42, { type: 'triangle', gain: 0.07, delay: 0.06 });
  }

  rune() {
    this.tone(660, 0.5, { type: 'sine', gain: 0.08, to: 1320 });
    this.tone(990, 0.55, { type: 'triangle', gain: 0.05, to: 1980 });
  }

  ui() {
    this.tone(640, 0.06, { type: 'square', gain: 0.03 });
  }

  descend() {
    [392, 329.6, 261.6].forEach((note, index) => this.tone(note, 0.5, { type: 'triangle', gain: 0.08, delay: index * 0.1 }));
  }

  victory() {
    const melody = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    melody.forEach((note, index) => this.tone(note, 0.7, { type: index % 2 ? 'sine' : 'triangle', gain: 0.1, delay: index * 0.13 }));
    this.tone(261.63, 1.6, { type: 'sine', gain: 0.07, delay: 0.2 });
  }
}
