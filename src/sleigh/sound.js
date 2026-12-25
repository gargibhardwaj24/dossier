// Everything you hear is made here with a few oscillators: a music-box Jingle
// Bells, sleigh bells on the beat and a handful of effects. Nothing to download.

const NOTE = { G3: 196, A3: 220, B3: 246.94, C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392, A4: 440, B4: 493.88, C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99 };
// [note, beats]; a beat is one jog of the reindeer
const TUNE = `E5 1 E5 1 E5 2 E5 1 E5 1 E5 2 E5 1 G5 1 C5 1.5 D5 .5 E5 4
  F5 1 F5 1 F5 1.5 F5 .5 F5 1 E5 1 E5 1 E5 .5 E5 .5 E5 1 D5 1 D5 1 E5 1 D5 2 G5 2
  E5 1 E5 1 E5 2 E5 1 E5 1 E5 2 E5 1 G5 1 C5 1.5 D5 .5 E5 4
  F5 1 F5 1 F5 1.5 F5 .5 F5 1 E5 1 E5 1 E5 .5 E5 .5 G5 1 G5 1 F5 1 D5 1 C5 4
  G4 1 E5 1 D5 1 C5 1 G4 3 G4 .5 G4 .5 G4 1 E5 1 D5 1 C5 1 A4 4
  A4 1 F5 1 E5 1 D5 1 B4 4 G5 1 G5 1 F5 1 D5 1 E5 4`
  .trim().split(/\s+/).reduce((all, v, i, raw) => (i % 2 ? all : [...all, [v, +raw[i + 1]]]), []);
const BASS = 'C C C C F C D G C C C C F C G C C C C F F G G C'.split(' ');
const BEAT = 0.29;
const LOUD = 0.8;

export default function createSound() {
  let ctx = null;
  let out; // everything
  let band; // the music alone
  let hiss;
  let on = false;
  let playing = false;
  let timer = 0;
  let rest = 0;
  let next = 0;
  let step = 0;
  let beats = 0;

  function open() {
    if (ctx) return;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    // keeps a crash on top of a star on top of the music from distorting
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -9;
    limit.knee.value = 4;
    limit.ratio.value = 14;
    limit.attack.value = 0.002;
    limit.release.value = 0.12;
    limit.connect(ctx.destination);
    out = ctx.createGain();
    out.gain.value = 0;
    out.connect(limit);
    band = ctx.createGain();
    band.gain.value = 0;
    band.connect(out);
    hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const fade = (part, to) => part.gain.setTargetAtTime(to, ctx.currentTime, 0.025);

  function tone(freq, at, length, volume, { type = 'triangle', slide = 0, to = out } = {}) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), at + length);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(volume, at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    o.connect(g).connect(to);
    o.start(at);
    o.stop(at + length + 0.02);
  }
  function noise(at, length, volume, freq, { kind = 'bandpass', q = 1, to = out } = {}) {
    const s = ctx.createBufferSource();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    s.buffer = hiss;
    f.type = kind;
    f.frequency.value = freq;
    f.Q.value = q;
    g.gain.setValueAtTime(volume, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    s.connect(f).connect(g).connect(to);
    s.start(at, Math.random() * 0.5, length + 0.05);
  }

  function schedule() {
    next = Math.max(next, ctx.currentTime + 0.02); // after a hiccup, carry on from here
    while (next < ctx.currentTime + 0.35) {
      const [note, length] = TUNE[step % TUNE.length];
      if (step % TUNE.length === 0) beats = 0;
      const f = NOTE[note];
      tone(f, next, 1.3, 0.16, { to: band });
      tone(f * 2, next, 0.6, 0.05, { type: 'sine', to: band });
      for (let b = Math.ceil(beats); b < beats + length; b++) {
        const at = next + (b - beats) * BEAT;
        noise(at, 0.07, b % 2 ? 0.05 : 0.09, 8200, { q: 5, to: band });
        if (b % 4 === 0) tone(NOTE[`${BASS[(b / 4) % BASS.length]}4`] / 2, at, 0.9, 0.12, { type: 'sine', to: band });
      }
      beats += length;
      next += length * BEAT;
      step++;
    }
  }
  function refresh() {
    clearInterval(timer);
    clearTimeout(rest);
    const music = on && playing;
    if (music) open();
    if (!ctx) return;
    fade(out, on ? LOUD : 0);
    fade(band, music ? 1 : 0);
    if (!music) {
      rest = setTimeout(() => ctx.suspend(), 3000); // once the last bell has rung out
      return;
    }
    ctx.resume();
    next = Math.max(next, ctx.currentTime + 0.08);
    schedule();
    timer = setInterval(schedule, 120);
  }

  const run = (notes, gap, length, volume, type) => (t) => notes.forEach((f, i) => tone(f, t + i * gap, length, volume, { type }));
  const effects = {
    gift: run([NOTE.E5 * 2, NOTE.G5 * 2], 0.055, 0.22, 0.16, 'sine'),
    heart: run([NOTE.C5, NOTE.E5, NOTE.G5], 0.08, 0.5, 0.3),
    star: run([NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C5 * 2, NOTE.E5 * 2], 0.06, 0.55, 0.26),
    hit: (t) => {
      tone(170, t, 0.32, 0.6, { type: 'sine', slide: 55 });
      noise(t, 0.3, 0.5, 900, { kind: 'lowpass' });
    },
    smash: (t) => {
      noise(t, 0.22, 0.6, 1700, { q: 0.7 });
      tone(NOTE.C5, t, 0.18, 0.26, { slide: NOTE.C5 * 2 });
    },
    land: (t) => noise(t, 0.16, 0.45, 700, { kind: 'lowpass' }),
    over: (t) => run([NOTE.G4, NOTE.E4, NOTE.C4], 0.2, 0.7, 0.32)(t + 0.25),
  };

  return {
    /** `clicked`: with no music on to show that it works, ring a bell */
    set(value, clicked) {
      if (value === on) return;
      on = value;
      const answer = on && clicked && !playing;
      if (answer) open();
      refresh();
      if (!answer) return;
      ctx.resume();
      effects.heart(ctx.currentTime + 0.08);
    },
    music(value) {
      playing = value;
      if (value) step = next = 0;
      refresh();
    },
    hold(value) {
      playing = !value;
      refresh();
    },
    play(name) {
      // until the engine has started its clock stands still, and all of this would sound at once
      if (on && ctx?.state === 'running') effects[name]?.(ctx.currentTime + 0.005);
    },
    dispose() {
      clearInterval(timer);
      clearTimeout(rest);
      ctx?.close();
    },
  };
}
