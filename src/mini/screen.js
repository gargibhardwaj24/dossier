// The game's own screen: a canvas over the whole window that is as coarse as the figure
// itself, so one pixel in a drawing is one pixel here. That looks right, and there is
// little to draw. Everything is given in CSS px and ends up on that grid.
import { TALL, spell } from './font';

export const INK = { cream: '#fff8d9', cyan: '#27f1ff', red: '#ff3d5a', dark: '#14070b', black: '#080406' };
const { ceil, floor, max, min, random, round } = Math;
export const clamp = (v, a = 0, b = 1) => max(a, min(b, v));
export const pick = (list) => list[floor(random() * list.length)];

export function createScreen(canvas) {
  // drawn by the processor: on a page like this the graphics card has enough to do
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const view = { w: 1, h: 1, slim: false };
  const made = new Map(); // texts that have been drawn before
  let unit = 2; // CSS px to one pixel of the canvas
  let lines = null; // like on an old television: every other row is a bit darker

  function scanlines() {
    lines = document.createElement('canvas');
    lines.width = canvas.width;
    lines.height = canvas.height;
    const x = lines.getContext('2d');
    x.fillStyle = 'rgba(0, 0, 0, 0.085)';
    for (let y = 0; y < lines.height; y += 2) x.fillRect(0, y, lines.width, 1);
  }

  function resize(size) {
    unit = size;
    view.w = window.innerWidth;
    view.h = window.innerHeight;
    view.slim = view.w < 640;
    canvas.width = ceil(view.w / unit);
    canvas.height = ceil(view.h / unit);
    canvas.style.width = `${canvas.width * unit}px`;
    canvas.style.height = `${canvas.height * unit}px`;
    scanlines();
  }

  const px = (v) => round(v / unit);
  const dot = (size) => max(1, round(size / unit));

  /** A text in one colour, on a border if it has to be read on top of the page. */
  function lettering(text, d, color, edge) {
    const key = `${text}|${d}|${color}|${edge}`;
    let c = made.get(key);
    if (c) return c;
    if (made.size > 200) made.clear();
    const { runs, w } = spell(text);
    const b = edge ? 1 : 0;
    c = document.createElement('canvas');
    c.width = (w + 2 * b) * d;
    c.height = (TALL + 2 * b) * d;
    const x = c.getContext('2d');
    if (edge) {
      x.fillStyle = edge;
      for (const [at, row, n] of runs) x.fillRect(at * d, row * d, (n + 2) * d, 3 * d);
    }
    x.fillStyle = color;
    for (const [at, row, n] of runs) x.fillRect((at + b) * d, (row + b) * d, n * d, d);
    made.set(key, c);
    return c;
  }

  return {
    ctx,
    view,
    resize,
    px,
    dot,
    /** The size that comes closest to this one, in whole pixels. */
    fit: (size) => dot(size) * unit,
    /** The width of a text. */
    wide: (text, size) => spell(text).w * dot(size) * unit,
    clear() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    },
    /** The lines across the picture; the more often, the darker. */
    scan(times = 1) {
      for (let i = 0; i < times; i++) ctx.drawImage(lines, 0, 0);
    },
    rect(x, y, w, h, color) {
      ctx.fillStyle = color;
      ctx.fillRect(px(x), px(y), max(1, px(w)), max(1, px(h)));
    },
    /**
     * Writes a text; `align` says which part of it is at x (0 left, 0.5 middle, 1 right).
     * `slip(row)` shoves rows of it sideways by whole pixels, null leaves one out.
     * `apart` is how many pixels red and cyan stick out to the sides.
     */
    text(text, x, y, { size = 2, color = INK.cream, edge = null, align = 0, alpha = 1, slip = null, apart = 0 } = {}) {
      if (!text) return;
      const d = dot(size);
      const one = lettering(text, d, color, edge);
      const X = px(x) - round(one.width * align);
      const Y = px(y) - (edge ? d : 0);
      const put = (c, dx) => {
        if (!slip) return ctx.drawImage(c, X + dx * d, Y);
        for (let r = 0; r * d < c.height; r++) {
          const by = slip(r);
          if (by !== null) ctx.drawImage(c, 0, r * d, c.width, d, X + (dx + by) * d, Y + r * d, c.width, d);
        }
      };
      ctx.globalAlpha = alpha;
      if (apart) {
        put(lettering(text, d, INK.red, edge), -apart);
        put(lettering(text, d, INK.cyan, edge), apart);
      }
      put(one, 0);
      ctx.globalAlpha = 1;
    },
  };
}
