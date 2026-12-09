// The valley soundscape is synthesized locally. A single master gain also controls mute.
class ForestAudio {
  constructor() {
    this.enabled = true;
    this.context = null;
  }
  unlock() {
    if (!this.context) {
      const ctx = new AudioContext();
      this.context = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.enabled ? 0.65 : 0;
      this.master.connect(ctx.destination);
      const length = Math.floor(ctx.sampleRate * 3.71),
        buffer = ctx.createBuffer(1, length, ctx.sampleRate),
        data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < length; i++) {
        last = (last + Math.random() * 0.05 - 0.025) / 1.024;
        data[i] = last * 5;
      }
      this.noise = buffer;
      const air = ctx.createBufferSource(),
        filter = ctx.createBiquadFilter(),
        bed = ctx.createGain();
      air.buffer = buffer;
      air.loop = true;
      filter.type = 'lowpass';
      filter.frequency.value = 1200;
      bed.gain.value = 0.1;
      air.connect(filter).connect(bed).connect(this.master);
      air.start();
      this.bird();
      this.birds = setInterval(() => this.bird(), 7400);
    }
    if (this.context.state === 'suspended')
      this.context.resume().catch(() => {});
  }
  tone(start, hz, end, length, volume, wave = 'sine') {
    const c = this.context,
      o = c.createOscillator(),
      g = c.createGain();
    o.type = wave;
    o.frequency.setValueAtTime(hz, start);
    o.frequency.exponentialRampToValueAtTime(end, start + length);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(volume, start + 0.014);
    g.gain.exponentialRampToValueAtTime(0.0001, start + length);
    o.connect(g).connect(this.master);
    o.start(start);
    o.stop(start + length + 0.02);
    o.onended = () => {
      o.disconnect();
      g.disconnect();
    };
  }
  bird() {
    if (!this.enabled || document.hidden) return;
    const t = this.context.currentTime + 0.2;
    this.tone(t, 1780, 2460, 0.11, 0.024);
    this.tone(t + 0.16, 2210, 1660, 0.16, 0.019);
  }
  burst(type, freq, length, volume) {
    const c = this.context,
      t = c.currentTime,
      s = c.createBufferSource(),
      f = c.createBiquadFilter(),
      g = c.createGain();
    s.buffer = this.noise;
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(freq * 0.31, t + length);
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    s.connect(f).connect(g).connect(this.master);
    s.start(t);
    s.stop(t + length);
    s.onended = () => {
      s.disconnect();
      f.disconnect();
      g.disconnect();
    };
  }
  play(name) {
    if (!this.enabled || !this.context) return;
    const t = this.context.currentTime;
    if (name === 'ignite') {
      this.burst('highpass', 850, 0.55, 0.72);
      this.tone(t, 155, 66, 0.18, 0.09, 'triangle');
    }
    if (name === 'water') {
      this.burst('bandpass', 2200, 0.48, 1.1);
      this.tone(t + 0.1, 680, 960, 0.24, 0.1);
      this.tone(t + 0.23, 960, 1220, 0.26, 0.075);
    }
    if (name === 'warning') {
      this.tone(t, 660, 660, 0.14, 0.13, 'triangle');
      this.tone(t + 0.19, 830, 830, 0.18, 0.12, 'triangle');
    }
  }
  toggle() {
    this.enabled = !this.enabled;
    this.master?.gain.setTargetAtTime(
      this.enabled ? 0.65 : 0,
      this.context.currentTime,
      0.025
    );
  }
}
export const sound = new ForestAudio();
