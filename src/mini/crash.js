// When the last life is gone: the page tears itself apart, hangs, and switches off like
// an old television. What is left is the game over screen; afterwards the picture comes
// back on.
import { TALL, spell } from './font';
import { INK, clamp, pick } from './screen';

// It gets worse and worse, in beats: how badly the page is torn, how many px red and cyan
// are apart, how far down it slips. Never more than 5 a second, and whatever is drawn on top
// stays there: more than 3 flashes a second are dangerous for some people.
const BEAT = 0.21;
const BEATS = [
  [0.45, 7, 0],
  [0.7, 12, 0],
  [0.06, 2, 0], // looks as if it might recover
  [0.85, 17, 0.28],
  [1, 23, 0],
];
const BURST = BEATS.length * BEAT;
const HANG = 0.17; // then nothing moves any more,
const CLOSE = 0.17; // the picture shrinks to a line,
const LINE = 0.2; // the line to a dot,
const DARK = 0.14; // and then it is dark
export const CRASH = BURST + HANG + CLOSE + LINE + DARK;
const OPEN = 0.42; // and the way back
const TICK = 1 / 14; // s between two lots of blocks,
const SLIP = 1 / 10; // and between two jolts of the lettering
const CELL = 8; // the page falls into blocks of that size
const COUNT = 1.15; // s: somewhat slower than a clock
const PANIC = ['FATAL ERROR', 'NO SIGNAL', 'LIVES: 0', 'GRAVITY WINS', 'SIGNAL LOST', '0X0000DEAD', 'REBOOT?', 'OUT OF GROUND'];
const ERROR = ['ERROR 404: GROUND NOT FOUND', '404: GROUND NOT FOUND', 'GROUND NOT FOUND']; // as much of it as fits
const { floor, max, min, random, round } = Math;

export function createCrash(screen, tear, { gentle, sound, expire }) {
  const { view, rect, text } = screen;
  let mode = 'off'; // off · crash · over · open
  let t = 0;
  let wait = 0;
  let count = -1; // which beat it is
  let blocks = [];
  let result = null;
  let fit = null; // where everything goes on the game over screen
  let jam = 0; // ticks the lettering is out of order
  let calm = 0; // and until it happens again
  let slips = [];
  let dust = [];
  let called = 10; // the last number of the countdown

  const turn = (to) => {
    mode = to;
    t = wait = 0;
  };
  const due = (dt, every) => {
    wait -= dt;
    if (wait > 0) return false;
    wait = every;
    return true;
  };

  function block(words) {
    const w = pick([1, 2, 2, 4, 6, 10, 16]) * CELL;
    const h = pick([0.5, 1, 1, 2, 3]) * CELL;
    const color = pick([INK.cyan, INK.red, INK.red, INK.cream, INK.black, INK.black, INK.black]);
    if (words && random() < 0.16) {
      // between the blocks, what a computer says when it gives up
      const say = pick(PANIC);
      const size = screen.fit(pick(view.slim ? [1.5, 2, 3, 4] : [2, 2, 4, 6]));
      return { x: floor((random() * 1.1 - 0.15) * view.w / CELL) * CELL, y: floor((random() * view.h) / CELL) * CELL, w: screen.wide(say, size) + CELL * 2, h: TALL * size + CELL * 1.5, color: pick([INK.red, INK.black, INK.black, INK.cyan]), say, size };
    }
    return { x: floor((random() * (view.w + w) - w) / CELL) * CELL, y: floor((random() * view.h) / CELL) * CELL, w, h, color, holes: random() < 0.3 };
  }
  function drawBlocks() {
    for (const { x, y, w, h, color, holes, say, size } of blocks) {
      if (!holes) rect(x, y, w, h, color);
      if (say) text(say, x + CELL, y + CELL * 0.75, { size, color: color === INK.black ? INK.red : INK.black });
      if (!holes) continue;
      for (let i = 0; i < w; i += CELL) if ((i / CELL + y / CELL) % 2 < 1) rect(x + i, y, CELL / 2, h, color);
    }
  }

  /** Black from above and below, and the bright line that is left in between. */
  function shutters(shut, line = 1) {
    const { w, h } = view;
    const tall = (h / 2) * shut;
    rect(0, 0, w, tall, INK.black);
    rect(0, h - tall, w, tall, INK.black);
    if (shut < 0.9 || line <= 0) return;
    const wide = w * line;
    rect((w - wide) / 2 - 8, h / 2 - 3, wide + 16, 6, 'rgba(39, 241, 255, 0.35)');
    rect((w - wide) / 2, h / 2 - 1.5, wide, 3, INK.cream);
  }

  function crash(dt) {
    const late = t - BURST - HANG;
    if (t < BURST) {
      const n = floor(t / BEAT);
      const [power, split, roll] = BEATS[n];
      tear.step(dt, power, split, { roll: roll && roll + (t % BEAT) * 0.25, now: n !== count });
      count = n;
      if (power < 0.1) blocks = [];
      else if (due(dt, TICK)) for (let i = 1 + round((t / BURST) ** 2 * 24 * min(1, (view.w * view.h) / 1.3e6)); i > 0; i--) blocks.push(block(true));
    } else if (late > CLOSE) tear.off();
    if (late < CLOSE) drawBlocks();
    if (late > 0) shutters(clamp(late / CLOSE) ** 2, 1 - clamp((late - CLOSE) / LINE) ** 0.6);
  }

  // ---------- game over ----------
  /** Black, with a red glow behind the lettering. */
  function backdrop(y) {
    const { px } = screen;
    const c = document.createElement('canvas');
    c.width = screen.ctx.canvas.width;
    c.height = screen.ctx.canvas.height;
    const x = c.getContext('2d');
    x.fillStyle = INK.black;
    x.fillRect(0, 0, c.width, c.height);
    const glow = x.createRadialGradient(c.width / 2, px(y), 0, c.width / 2, px(y), max(c.width, c.height) * 0.55);
    glow.addColorStop(0, 'rgba(255, 45, 80, 0.2)');
    glow.addColorStop(1, 'rgba(255, 45, 80, 0)');
    x.fillStyle = glow;
    x.fillRect(0, 0, c.width, c.height);
    return c;
  }
  function arrange() {
    const { w, h, slim } = view;
    const lines = slim ? ['GAME', 'OVER'] : ['GAME OVER'];
    const unit = spell(lines[0]).w;
    const small = screen.fit(slim ? 1.5 : 2);
    const size = small * max(2, floor(min((w * (slim ? 0.84 : 0.62)) / unit, h * (slim ? 0.0125 : 0.0148)) / small));
    const row = TALL * small + (h < 620 ? 9 : 15);
    const gap = h < 620 ? 20 : 34;
    const rows = h < 480 ? 1 : slim ? 4 : 2;
    const title = lines.length * TALL * size + (lines.length - 1) * size * 2 + size;
    const big = small * 2;
    const all = TALL * small + gap + title + gap + rows * row + gap * 0.7 + TALL * big + gap * 0.9 + 108;
    const top = max(10, (h - all) / 2);
    const wide = screen.wide(lines[0], size);
    const error = ERROR.find((line) => screen.wide(line, small) < w - 20) ?? ERROR[2];
    fit = { lines, size, small, big, row, rows, wide, x: (w - wide) / 2, error, top };
    fit.title = top + TALL * small + gap;
    fit.list = fit.title + title + gap;
    fit.ask = fit.list + rows * row + gap * 0.7;
    fit.buttons = fit.ask + TALL * big + gap * 0.9;
    fit.back = backdrop(fit.title + title / 2);
    return fit;
  }

  function over(dt) {
    draw(dt);
    screen.scan(3);
  }
  function draw(dt) {
    if (!gentle && due(dt, SLIP)) {
      // most of the time the lettering holds still; then a few rows slip
      calm -= SLIP;
      if (calm < 0) {
        jam = 2 + floor(random() * 3);
        calm = 1.3 + random() * 1.6;
      }
      jam--;
      const fresh = clamp(1 - t / 0.42); // it has to pull itself together first
      const loose = fresh > 0 ? 26 * fresh + 2 : jam > 0 ? 3 : 0;
      let by = 0;
      slips = Array.from({ length: TALL }, () => {
        if (random() < 0.5) by = round((random() - 0.5) * 2 * loose);
        return fresh > 0 && random() < fresh * 0.5 ? null : by;
      });
      dust = Array.from({ length: 14 }, () => block(false)).map((b) => ({ ...b, h: CELL / 2, w: min(b.w, CELL * 4) }));
    }
    const { w } = view;
    const { ctx } = screen;
    ctx.drawImage(fit.back, 0, 0);
    ctx.globalAlpha = 0.16;
    for (const b of dust) rect(b.x, b.y, b.w, b.h, b.color === INK.black ? INK.red : b.color);
    ctx.globalAlpha = 1;

    const { lines, size, small, row, x, wide } = fit;
    const steady = gentle || (t > 0.42 && jam <= 0);
    lines.forEach((line, i) => {
      const y = fit.title + i * (TALL + 2) * size;
      const slip = steady ? null : (r) => slips[r % TALL];
      text(line, w / 2, y + size, { size, align: 0.5, color: INK.red, slip });
      text(line, w / 2, y, { size, align: 0.5, slip, apart: steady ? 0 : 1 });
    });
    if (t < 0.25 && !gentle) return;
    text(fit.error.slice(0, gentle ? 99 : floor((t - 0.25) * 60)), w / 2 - screen.wide(fit.error, small) / 2, fit.top, { size: small, color: INK.cyan });

    const up = gentle ? 1 : clamp((t - 0.45) / 0.7);
    const fact = (name, value, at, color = INK.cream) => {
      const two = !view.slim && fit.rows > 1;
      const col = two ? at % 2 : 0;
      const half = (wide - 56) / 2;
      const from = x + col * (half + 56);
      const to = two ? from + half : x + wide;
      const y = fit.list + (two ? floor(at / 2) : at) * row;
      const a = from + screen.wide(name, small) + 10;
      const b = to - screen.wide(value, small) - 10;
      text(name, from, y, { size: small, color: INK.cyan });
      text(value, to, y, { size: small, align: 1, color });
      ctx.globalAlpha = 0.28;
      for (let i = a; i < b - 2; i += small * 5) rect(i, y + (TALL - 2) * small, small * 2, small * 2, INK.cream);
      ctx.globalAlpha = 1;
    };
    const { score, best, record, bits, bugs } = result;
    const facts = [
      ['SCORE', String(round(score * up)).padStart(6, '0')],
      record ? ['BEST', 'NEW RECORD!', INK.red] : ['BEST', String(best).padStart(6, '0')],
      ['BITS', `${round(bits[0] * up)}/${bits[1]}`],
      ['BUGS FIXED', `${round(bugs[0] * up)}/${bugs[1]}`],
    ];
    facts.slice(0, view.slim || fit.rows > 1 ? fit.rows * (view.slim ? 1 : 2) : 1).forEach(([name, value, color], i) => fact(name, value, i, color));

    // arcades don't wait for ever
    const n = 9 - floor(max(0, t - 1) / COUNT);
    const all = screen.wide('CONTINUE? 9', fit.big);
    text('CONTINUE?', w / 2 - all / 2, fit.ask, { size: fit.big });
    text(String(max(0, n)), w / 2 + all / 2, fit.ask, { size: fit.big, align: 1, color: INK.red });
    if (n === called) return;
    called = n;
    if (n < 0) expire();
    else if (n < 9) sound.play('tick');
  }

  /** The picture comes back on. */
  function open() {
    const k = clamp(t / OPEN);
    if (k < 0.4) shutters(1, (k / 0.4) ** 2);
    else shutters(1 - ((k - 0.4) / 0.6) ** 1.6, 1);
    if (k === 1) turn('off');
  }

  return {
    get mode() {
      return mode;
    },
    start() {
      blocks = [];
      count = -1;
      turn('crash');
      if (!gentle) sound.play('crash', [2 * BEAT, BEAT, 2 * BEAT], HANG, CLOSE + LINE);
    },
    over(facts) {
      result = facts;
      called = 10;
      jam = 0;
      calm = 1.4;
      tear.off();
      turn('over');
      sound.play('over');
      return arrange().buttons;
    },
    open() {
      turn('open');
    },
    off() {
      turn('off');
    },
    arrange: () => (mode === 'over' ? arrange().buttons : null),
    draw(dt) {
      t += dt;
      if (mode === 'crash') {
        if (gentle) rect(0, 0, view.w, view.h, `rgba(8, 4, 6, ${clamp(t / 0.3)})`);
        else crash(dt);
      } else if (mode === 'over') over(dt);
      else if (mode === 'open') {
        if (gentle) turn('off');
        else open();
      }
    },
  };
}
