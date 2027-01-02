// What flies about when something happens in the game: points, sparks, the trail of a
// jump, and the words across the page.
import { FRAME } from './figure';
import { INK, clamp, pick } from './screen';

const TRAIL = 0.3; // s
const POP = 0.85;
const { PI, abs, cos, min, max, random, round, sin } = Math;

/** `figure` is the canvas the figure is drawn on, `gentle` means hold still. */
export function createEffects(screen, me, w, { figure, gentle }) {
  const { ctx, rect, text, view } = screen;
  // both measured from the top of the page, so that they scroll along
  let specks = [];
  let pops = [];
  let banners = []; // one after the other
  let beam = null;
  const trail = Array.from({ length: 6 }, () => {
    const c = document.createElement('canvas');
    c.width = FRAME.w;
    c.height = FRAME.h;
    return { c, x: 0, y: 0, t: TRAIL };
  });
  let last = 0;
  let wait = 0;

  /** Red and cyan shadows of a figure in mid-air. */
  function drawTrail(dt, flying) {
    wait -= dt;
    if (flying && wait < 0 && !gentle) {
      wait = 0.045;
      last = (last + 1) % trail.length;
      const e = trail[last];
      const x = e.c.getContext('2d');
      x.globalCompositeOperation = 'copy';
      x.drawImage(figure, 0, 0);
      x.globalCompositeOperation = 'source-in';
      x.fillStyle = last % 2 ? INK.cyan : INK.red;
      x.fillRect(0, 0, FRAME.w, FRAME.h);
      Object.assign(e, { x: me.x, y: me.y + w.scroll, t: 0 });
    }
    for (const e of trail) {
      e.t += dt;
      if (e.t > TRAIL) continue;
      ctx.globalAlpha = 0.42 * (1 - e.t / TRAIL);
      ctx.drawImage(e.c, screen.px(e.x) - FRAME.ox, screen.px(e.y - w.scroll) - FRAME.oy);
    }
    ctx.globalAlpha = 1;
  }

  function drawSpecks(dt) {
    for (const p of specks) {
      p.t += dt;
      p.vy += 900 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const size = p.size * w.px;
      if (p.t < p.life) rect(p.x - size / 2, p.y - w.scroll - size / 2, size, size, p.color);
    }
    specks = specks.filter((p) => p.t < p.life);
  }

  function drawPops(dt) {
    for (const p of pops) {
      p.t += dt;
      const k = p.t / POP;
      if (k > 1) continue;
      const up = 34 * (1 - (1 - min(1, k * 1.6)) ** 3);
      text(p.say, p.x, p.y - w.scroll - up, { size: p.size, align: 0.5, color: p.color, edge: INK.dark, alpha: k < 0.7 ? 1 : (1 - k) / 0.3 });
    }
    pops = pops.filter((p) => p.t < POP);
  }

  /** A column of light where it fell out of the window. */
  function drawBeam(dt) {
    if (!beam) return;
    beam.t += dt;
    const k = beam.t / 0.5;
    if (k >= 1) {
      beam = null;
      return;
    }
    const tall = view.h * 0.72 * min(1, k / 0.15);
    const wide = 74 * (1 - k) ** 1.5 * (view.slim ? 0.7 : 1);
    const unit = 12;
    for (let y = 0; y < tall; y += unit) {
      const jag = wide * (1 - y / tall) * beam.jags[(y / unit) % 13];
      const top = view.h - y - unit;
      rect(beam.x - jag, top, jag * 0.7, unit, INK.red);
      rect(beam.x + jag * 0.3, top, jag * 0.7, unit, INK.cyan);
      rect(beam.x - jag * 0.45, top, jag * 0.9, unit, INK.cream);
    }
  }

  function drawBanner(dt) {
    const b = banners[0];
    if (!b) return;
    b.t += dt;
    const out = clamp((b.t - b.secs) / 0.18);
    if (out === 1) {
      banners.shift();
      return;
    }
    // falls into place row by row, and apart again at the end
    const loose = gentle ? 0 : max(clamp(1 - b.t / 0.24), out);
    b.wait -= dt;
    if (b.wait < 0) {
      b.wait = 1 / 20;
      b.slips = Array.from({ length: 11 }, () => round((random() - 0.5) * 44 * loose));
    }
    const slip = loose ? (r) => b.slips[r] : null;
    const y = view.h * 0.19;
    const alpha = gentle ? min(1, b.t / 0.2) * (1 - out) : 1;
    if (b.small) text(b.small, view.w / 2, y - 16 * w.px, { size: w.px, align: 0.5, color: INK.cyan, edge: INK.dark, slip, alpha });
    text(b.big, view.w / 2, y, { size: view.slim ? 3 : 6, align: 0.5, color: b.color, edge: INK.dark, slip, apart: loose ? 2 : 0, alpha });
  }

  return {
    clear() {
      specks = [];
      pops = [];
      banners = [];
      beam = null;
    },
    spray(x, y, n, force, colors) {
      if (gentle) return;
      for (let i = 0; i < n; i++) {
        const a = random() * PI * 2;
        const v = force * (0.3 + random() * 0.7);
        specks.push({ x, y: y + w.scroll, vx: cos(a) * v, vy: sin(a) * v - force * 0.4, t: 0, life: 0.25 + random() * 0.4, size: pick([1, 2, 2, 3]), color: pick(colors) });
      }
    },
    /** A few words that rise from a place on the page. */
    pop(say, x, y, { size = w.px, color = INK.cream } = {}) {
      y += w.scroll;
      // not on top of each other
      for (const p of pops) if (p.t < 0.4 && abs(p.x - x) < 90 && abs(p.y - y) < 24) y = p.y - 24;
      const half = screen.wide(say, size) / 2 + 8;
      pops.push({ say, size, color, x: clamp(x, half, view.w - half), y, t: 0 });
    },
    strike(x) {
      if (!gentle) beam = { x, t: 0, jags: Array.from({ length: 13 }, () => 0.7 + random() * 0.6) };
    },
    /** Big words across the page; `now` doesn't wait for the ones before. */
    announce(big, { small = '', color = INK.cream, secs = 1.5, now = false } = {}) {
      if (now) banners = [];
      banners.push({ big, small, color, secs, t: 0, slips: [], wait: 0 });
    },
    hush() {
      banners = [];
    },
    draw(dt, flying) {
      drawTrail(dt, flying);
      drawBeam(dt);
      drawSpecks(dt);
      drawPops(dt);
      drawBanner(dt);
    },
  };
}
