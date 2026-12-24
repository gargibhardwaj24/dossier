// Everything you hear is made here with a few oscillators: a music-box Jingle
// Bells, sleigh bells on the beat and a handful of effects. Nothing to download.

const NOTE = { G3: 196, A3: 220, B3: 246.94, C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392, A4: 440, B4: 493.88, C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99 };
// [note, beats]; a beat is one jog of the reindeer
const TUNE = `E5 1 E5 1 E5 2 E5 1 E5 1 E5 2 E5 1 G5 1 C5 1.5 D5 .5 E5 4
  F5 1 F5 1 F5 1.5 F5 .5 F5 1 E5 1 E5 1.5 E5 .5 E5 1 D5 1 D5 1 E5 1 D5 2 G5 2
  E5 1 E5 1 E5 2 E5 1 E5 1 E5 2 E5 1 G5 1 C5 1.5 D5 .5 E5 4
  F5 1 F5 1 F5 1.5 F5 .5 F5 1 E5 1 E5 1.5 E5 .5 G5 1 G5 1 F5 1 D5 1 C5 4
  G4 1 E5 1 D5 1 C5 1 G4 4 G4 1 E5 1 D5 1 C5 1 A4 4
  A4 1 F5 1 E5 1 D5 1 B4 4 G5 1 G5 1 F5 1 D5 1 E5 4`
  .trim().split(/\s+/).reduce((all, v, i, raw) => (i % 2 ? all : [...all, [v, +raw[i + 1]]]), []);
const BASS = 'C C C C F C D G C C C C F C G C C C C F F G G C'.split(' ');
const BEAT = 0.29;

export default function createSound() {
  let ctx = null;
  let out;
  let hiss;
  let on = false;
  let playing = false;
  let timer = 0;
  let next = 0;
  let step = 0;
  let beats = 0;

  function open() {
    if (ctx) return;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    out = ctx.createGain();
    out.gain.value = 0.32;
    out.connect(ctx.destination);
    hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  function tone(freq, at, length, volume, type = 'triangle', slide = 0) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), at + length);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(volume, at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + length + 0.02);
  }
  function noise(at, length, volume, freq, kind = 'bandpass', q = 1) {
    const s = ctx.createBufferSource();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    s.buffer = hiss;
    f.type = kind;
    f.frequency.value = freq;
    f.Q.value = q;
    g.gain.setValueAtTime(volume, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    s.connect(f).connect(g).connect(out);
    s.start(at, Math.random() * 0.5, length + 0.05);
  }

  function schedule() {
    while (next < ctx.currentTime + 0.35) {
      const [note, length] = TUNE[step % TUNE.length];
      if (step % TUNE.length === 0) beats = 0;
      const f = NOTE[note];
      tone(f, next, 0.7, 0.16);
      tone(f * 2, next, 0.4, 0.05, 'sine');
      for (let b = Math.ceil(beats); b < beats + length; b++) {
        const at = next + (b - beats) * BEAT;
        noise(at, 0.07, b % 2 ? 0.05 : 0.09, 8200, 'bandpass', 5);
        if (b % 4 === 0) tone(NOTE[`${BASS[(b / 4) % BASS.length]}4`] / 2, at, 0.6, 0.12, 'sine');
      }
      beats += length;
      next += length * BEAT;
      step++;
    }
  }
  function refresh() {
    clearInterval(timer);
    if (!on || !playing) return;
    open();
    ctx.resume();
    next = Math.max(next, ctx.currentTime + 0.08);
    schedule();
    timer = setInterval(schedule, 120);
  }

  const effects = {
    gift: (t) => [NOTE.E5 * 2, NOTE.G5 * 2].forEach((f, i) => tone(f, t + i * 0.055, 0.22, 0.11, 'sine')),
    heart: (t) => [NOTE.C5, NOTE.E5, NOTE.G5].forEach((f, i) => tone(f, t + i * 0.08, 0.4, 0.14)),
    star: (t) => [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C5 * 2, NOTE.E5 * 2].forEach((f, i) => tone(f, t + i * 0.06, 0.45, 0.13)),
    hit: (t) => {
      tone(170, t, 0.32, 0.4, 'sine', 55);
      noise(t, 0.3, 0.3, 900, 'lowpass');
    },
    smash: (t) => {
      noise(t, 0.22, 0.26, 1700, 'bandpass', 0.7);
      tone(NOTE.C5, t, 0.18, 0.12, 'triangle', NOTE.C5 * 2);
    },
    land: (t) => noise(t, 0.16, 0.09, 700, 'lowpass'),
    over: (t) => [NOTE.G4, NOTE.E4, NOTE.C4].forEach((f, i) => tone(f, t + 0.25 + i * 0.2, 0.6, 0.16)),
  };

  return {
    set(value) {
      on = value;
      refresh();
    },
    music(value) {
      playing = value;
      if (value) step = 0;
      refresh();
    },
    hold(value) {
      playing = !value;
      refresh();
    },
    play(name) {
      if (!on || !effects[name]) return;
      open();
      effects[name](ctx.currentTime + 0.005);
    },
    dispose() {
      clearInterval(timer);
      ctx?.close();
    },
  };
}
