// Ambient sound, synthesised with the Web Audio API (no audio files):
// birdsong by day, crickets at night, rain or wind, and a soft chime when a prayer begins.

export interface SoundContext {
  daylight: number;
  rain: number;
  /** Snow instead of rain (winter): quieter, more wind than patter. */
  snow: boolean;
  /** Game paused, the Day of Judgement, or viewing from space: nature falls quiet. */
  quiet: boolean;
  dt: number;
}

export function createSound() {
  let ctx: AudioContext | null = null;
  let master: GainNode;
  let rainGain: GainNode;
  let rainFilter: BiquadFilterNode;
  let windGain: GainNode;
  let birdTimer = 1;
  let cricketTimer = 0;
  let level = 0; // fades nature in and out

  function noiseBuffer(c: AudioContext) {
    const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  function loopNoise(c: AudioContext, filter: BiquadFilterNode, gain: GainNode) {
    const src = c.createBufferSource();
    src.buffer = noiseBuffer(c);
    src.loop = true;
    src.connect(filter).connect(gain).connect(master);
    src.start();
  }

  function init() {
    const c = new AudioContext();
    master = c.createGain();
    master.gain.value = 0.5;
    master.connect(c.destination);

    rainFilter = c.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 2400;
    rainFilter.Q.value = 0.6;
    rainGain = c.createGain();
    rainGain.gain.value = 0;
    loopNoise(c, rainFilter, rainGain);

    const windFilter = c.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 420;
    windGain = c.createGain();
    windGain.gain.value = 0;
    loopNoise(c, windFilter, windGain);
    return c;
  }

  /** A short bird call: a few quick rising/falling whistles. */
  function chirp(c: AudioContext, vol: number) {
    const now = c.currentTime;
    const base = 2600 + Math.random() * 1800;
    const notes = 2 + Math.floor(Math.random() * 4);
    const pan = c.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    pan.connect(master);
    for (let i = 0; i < notes; i++) {
      const t = now + i * (0.09 + Math.random() * 0.05);
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'sine';
      const up = Math.random() > 0.4;
      o.frequency.setValueAtTime(base * (up ? 0.8 : 1.2), t);
      o.frequency.exponentialRampToValueAtTime(base * (up ? 1.25 : 0.75), t + 0.07);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.06 * vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
      o.connect(g).connect(pan);
      o.start(t);
      o.stop(t + 0.1);
    }
  }

  /** A cricket: a burst of fast pulses on a high tone. */
  function cricket(c: AudioContext, vol: number) {
    const now = c.currentTime;
    const o = c.createOscillator();
    const g = c.createGain();
    const pan = c.createStereoPanner();
    pan.pan.value = Math.random() * 2 - 1;
    o.type = 'triangle';
    o.frequency.value = 4300 + Math.random() * 500;
    g.gain.value = 0;
    for (let i = 0; i < 6; i++) {
      const t = now + i * 0.045;
      g.gain.setValueAtTime(0.025 * vol, t);
      g.gain.setValueAtTime(0, t + 0.022);
    }
    o.connect(g).connect(pan).connect(master);
    o.start(now);
    o.stop(now + 0.3);
  }

  return {
    get enabled() {
      return !!ctx && ctx.state === 'running';
    },
    /** Must be called from a user gesture (browsers block audio until then). */
    async enable() {
      ctx ??= init();
      await ctx.resume();
    },
    async disable() {
      await ctx?.suspend();
    },
    /** A gentle bell chord, played when a prayer begins. */
    chime() {
      const c = ctx;
      if (!c || c.state !== 'running') return;
      const now = c.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = 'sine';
        o.frequency.value = f;
        const t = now + i * 0.18;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.09, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
        o.connect(g).connect(master);
        o.start(t);
        o.stop(t + 2.7);
      });
    },
    update(s: SoundContext) {
      const c = ctx;
      if (!c || c.state !== 'running') return;
      level += ((s.quiet ? 0 : 1) - level) * Math.min(1, s.dt * 2);
      const t = c.currentTime;
      const wet = s.snow ? 0 : s.rain;
      rainGain.gain.setTargetAtTime(0.22 * wet * level, t, 0.3);
      windGain.gain.setTargetAtTime((0.05 + (s.snow ? 0.25 * s.rain : 0.08 * s.rain)) * level, t, 0.5);
      if (level < 0.05) return;

      const day = s.daylight * (1 - s.rain);
      birdTimer -= s.dt;
      if (birdTimer <= 0) {
        birdTimer = 0.6 + Math.random() * 2.5;
        if (day > 0.4) chirp(c, day * level);
      }
      cricketTimer -= s.dt;
      if (cricketTimer <= 0) {
        cricketTimer = 0.25 + Math.random() * 0.6;
        const night = (1 - s.daylight) * (1 - s.rain);
        if (night > 0.5 && !s.snow) cricket(c, night * level);
      }
    },
  };
}
