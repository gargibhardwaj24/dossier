// The game's noises, made on the spot with a few oscillators: nothing to download. It
// keeps quiet until somebody turns it on, and remembers that for the next visit.
const KEY = 'mini-sound';
const LOUD = 0.5;
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19]; // a combo climbs these, in semitones
const { max, min, random } = Math;

export const wantsSound = () => {
  try {
    return localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
};

export function createSound() {
  let ctx = null;
  let out = null;
  let hiss = null;
  let on = wantsSound();

  function open() {
    if (ctx) return;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const limit = ctx.createDynamicsCompressor(); // several at once mustn't distort
    limit.threshold.value = -10;
    limit.ratio.value = 14;
    limit.attack.value = 0.002;
    limit.release.value = 0.12;
    limit.connect(ctx.destination);
    out = ctx.createGain();
    out.gain.value = on ? LOUD : 0;
    out.connect(limit);
    hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = random() * 2 - 1;
  }

  function tone(freq, at, length, volume, { type = 'square', slide = 0 } = {}) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, at + length);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(volume, at + 0.004);
    g.gain.setValueAtTime(volume, at + length * 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + length + 0.02);
  }
  function noise(at, length, volume, freq, kind = 'lowpass') {
    const s = ctx.createBufferSource();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    s.buffer = hiss;
    f.type = kind;
    f.frequency.value = freq;
    g.gain.setValueAtTime(volume, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    s.connect(f).connect(g).connect(out);
    s.start(at, random() * 0.5, length + 0.05);
  }
  const run = (notes, gap, length, volume, type) => (t) => notes.forEach((f, i) => tone(f, t + i * gap, length, volume, { type }));
  /** A machine losing its mind: another wrong note every few hundredths of a second. */
  function garble(t, secs, volume) {
    for (let at = 0; at < secs; at += 1 / 14) {
      const k = at / secs;
      tone(60 * 2 ** (random() * (2 + 4 * k)), t + at, 1 / 15, volume * (0.5 + 0.5 * k), { type: random() < 0.6 ? 'square' : 'sawtooth' });
      if (random() < 0.3 + 0.5 * k) noise(t + at, 0.05 + random() * 0.06, volume * 1.1, 900 + random() * 5000, 'bandpass');
    }
  }

  const effects = {
    start: run([196, 262, 392, 523], 0.065, 0.1, 0.16),
    go: run([523, 784], 0.07, 0.14, 0.18),
    stage: run([330, 440, 660], 0.08, 0.13, 0.14),
    jump: (t) => tone(210, t, 0.13, 0.14, { slide: 620 }),
    land: (t, combo) => {
      const f = 330 * 2 ** (SCALE[min(combo, SCALE.length) - 1] / 12);
      tone(f, t, 0.07, 0.18);
      tone(f * 1.5, t + 0.055, 0.13, 0.15);
    },
    bit: run([988, 1319], 0.045, 0.1, 0.1),
    fix: (t) => {
      noise(t, 0.12, 0.5, 2200);
      tone(520, t, 0.1, 0.22, { slide: 110 });
      tone(660, t + 0.09, 0.14, 0.16, { slide: 990 });
    },
    bump: (t) => {
      tone(170, t, 0.24, 0.32, { type: 'sawtooth', slide: 55 });
      noise(t, 0.14, 0.5, 700);
    },
    heart: run([523, 659, 784, 1047, 1319], 0.06, 0.16, 0.16),
    lose: (t) => {
      garble(t, 0.3, 0.22);
      tone(640, t + 0.02, 0.5, 0.22, { slide: 70 });
    },
    /** The timing comes from the picture: how long it raves (with a moment in between when
     *  it seems to recover), hangs and switches off. */
    crash: (t, [first, lull, then], hang, off) => {
      const rave = first + lull + then;
      garble(t, first, 0.24);
      garble(t + first + lull, then, 0.32);
      tone(880, t, rave, 0.1, { type: 'sawtooth', slide: 45 });
      tone(118, t + rave, hang, 0.34); // the last thing it said, over and over
      tone(1900, t + rave + hang, off, 0.16, { type: 'sine', slide: 60 });
      noise(t + rave + hang, 0.08, 0.4, 3000);
    },
    over: run([392, 330, 262, 196], 0.17, 0.26, 0.17),
    tick: (t) => tone(247, t, 0.07, 0.13),
    finish: run([523, 523, 523, 659, 784, 659, 784, 1047], 0.11, 0.16, 0.17),
  };

  return {
    play(name, ...how) {
      if (on && ctx?.state === 'running') effects[name](ctx.currentTime + 0.005, ...how);
    },
    /** Browsers only allow it after a click: call this during one. */
    wake() {
      if (!on) return;
      open();
      ctx.resume();
    },
    rest() {
      ctx?.suspend();
    },
    set(value) {
      on = value;
      try {
        localStorage.setItem(KEY, on ? 'on' : 'off');
      } catch { /* then it is forgotten */ }
      if (on) this.wake();
      if (!ctx) return;
      out.gain.setTargetAtTime(on ? LOUD : 0, ctx.currentTime, 0.02);
      if (on) effects.go(ctx.currentTime + max(0.06, ctx.baseLatency || 0));
    },
    dispose() {
      ctx?.close();
    },
  };
}
