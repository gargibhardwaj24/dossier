// What there is to collect: bits, in arcs above everything one can stand on, and a
// heart up on the planet.
import { STAGE } from './config';
import { HEART } from './drawings';
import { INK, clamp } from './screen';

const { PI, abs, floor, round, sin } = Math;

const numbers = new WeakMap();
let number = 0;
/** The same name for the same thing on the page, however often that is measured. */
export function nameOf({ spec, el, line = 0 }) {
  const own = spec.dynamic || !el ? spec : el;
  if (!numbers.has(own)) numbers.set(own, ++number);
  return `${STAGE.indexOf(spec)}.${numbers.get(own)}.${line}`;
}

/** Where things float above it (or below): [the part that belongs to, x from there, px up]. */
function spots(s, view) {
  const { spec } = s;
  if (spec.floor || spec.dynamic || spec.brief) return [];
  if (spec.kind === 'planet') return [[s, -170, 110], [s, 0, 185, 'heart'], [s, 170, 110]];
  // the very first ones show where to go down
  if (spec.kind === 'edge') return [[0.31, 60], [0.38, 150], [0.45, 60], [0.5, -110], [0.53, -230]].map(([x, up]) => [s, view.w * x - s.fx, up]);
  const pads = s.pads();
  if (!pads.length) return [];
  const a = pads[0].a;
  const b = pads[pads.length - 1].b;
  const n = clamp(round((b - a) / 300) + 1, 1, 4);
  return Array.from({ length: n }, (_, i) => {
    const k = (i + 0.5) / n;
    const x = a + k * (b - a);
    const near = (p) => clamp(x, p.a, p.b);
    const pad = pads.reduce((p, q) => (abs(near(q) - x) < abs(near(p) - x) ? q : p));
    const at = clamp(near(pad), 26, view.w - 26);
    const part = s.partAt(at);
    return [part, (at - part.fx) / (part.sx || 1), n === 1 ? 64 : 58 + 100 * sin(PI * k)];
  });
}

/** A round patch of light, `r` pixels in every direction. */
function glowOf(color, r) {
  const c = document.createElement('canvas');
  c.width = c.height = r * 2;
  const x = c.getContext('2d');
  const fade = x.createRadialGradient(r, r, 0, r, r, r);
  fade.addColorStop(0, `${color}66`);
  fade.addColorStop(1, `${color}00`);
  x.fillStyle = fade;
  x.fillRect(0, 0, r * 2, r * 2);
  return c;
}

/** `found(kind, x, y)` hears about everything the figure gets hold of. */
export function createLoot(screen, me, w, { gentle, found }) {
  const { ctx, rect, text } = screen;
  const glow = { bit: glowOf(INK.cyan, 12), heart: glowOf(INK.red, 24) };
  let list = [];
  const bits = () => list.filter((l) => l.kind === 'bit');

  function heart(x, y, size) {
    HEART.forEach((row, r) => {
      for (const m of row.matchAll(/[LR]+/g)) rect(x + (m.index - 5.5) * size, y + (r - 5) * size, (m[0].length + 2) * size, size * 3, INK.dark);
    });
    HEART.forEach((row, r) => {
      for (const m of row.matchAll(/[LR]+/g)) rect(x + (m.index - 4.5) * size, y + (r - 4) * size, m[0].length * size, size, INK.red);
    });
    rect(x - 3.5 * size, y - 3 * size, size * 2, size, INK.cream);
  }

  return {
    get list() {
      return list;
    },
    get got() {
      return bits().filter((l) => l.got).length;
    },
    get total() {
      return bits().length;
    },
    clear() {
      list = [];
    },
    /** Everything was measured again: what has been collected stays gone. */
    lay() {
      const gone = new Set(list.filter((l) => l.got).map((l) => l.id));
      list = w.stage.list.flatMap((s) =>
        spots(s, w.stage.view).map(([part, off, up, kind = 'bit'], i) => {
          const id = `${nameOf(s)}:${i}`;
          return { id, kind, part, off, up, got: gone.has(id), beat: (i * 0.37 + s.fx * 0.01) % 9, age: 0 };
        }),
      );
    },

    draw(dt, playing) {
      const { u, px, time } = w;
      for (const l of list) {
        const { part, kind } = l;
        const x = part.fx + l.off * (part.sx || 1);
        const near = part.fy > -250 && part.fy < screen.view.h + 250;
        let y = l.got || !near || part.zoomed || part.alpha < 0.4 ? -999 : part.yAt(x);
        if (y === Infinity) y = part.fy;
        y -= l.up * u;
        if (y < -40 || y > screen.view.h + 40) {
          l.age = 0;
          continue;
        }
        l.age += dt;
        if (playing && abs(x - me.x) < 30 * u && y > me.y - 128 * u && y < me.y + 10) {
          l.got = true;
          found(kind, x, y);
          continue;
        }
        if (!gentle) y += sin(time * 3.4 + l.beat) * 3;
        const r = glow[kind].width / 2;
        ctx.drawImage(glow[kind], screen.px(x) - r, screen.px(y) - r);
        if (kind === 'heart') {
          heart(x, y, px * 2);
          continue;
        }
        // it turns over every now and then, to the other value
        const turn = gentle ? 0.5 : (time * 1.1 + l.beat) % 1;
        if (turn < 0.06) rect(x - px, y - 4.5 * px, px * 2, px * 9, INK.cream);
        else text(String(floor(time * 1.1 + l.beat) % 2), x, y - 4.5 * px, { size: px, align: 0.5, color: l.age < 0.08 ? INK.cream : INK.cyan, edge: INK.dark });
      }
    },
  };
}
