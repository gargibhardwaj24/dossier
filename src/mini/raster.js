// A tiny indexed-colour canvas for drawing pixel art in code.
//
// Colours come in ramps of five tones: 0 outline, 1 shadow, 2 base, 3 light,
// 4 shine. Every pixel stores `ramp * 5 + tone + 1` (0 is empty), so an outline
// can be drawn afterwards in the dark tone of whatever it surrounds.
const TONES = 5;

// Light falls from above and a little in front (the figure faces right).
const LX = 0.42;
const LY = -0.9;

export class Palette {
  constructor(ramps) {
    this.id = {};
    this.rgba = new Uint32Array(256);
    Object.entries(ramps).forEach(([name, tones], r) => {
      this.id[name] = r;
      tones.forEach((hex, t) => {
        const n = parseInt(hex.slice(1), 16);
        this.rgba[r * TONES + t + 1] = (0xff000000 | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0;
      });
    });
  }
}

export default class Raster {
  constructor(w, h, ox, oy) {
    this.w = w;
    this.h = h;
    this.ox = ox; // where the figure's (0, 0) sits
    this.oy = oy;
    this.px = new Uint8Array(w * h);
    this.ink = new Uint8Array(w * h);
  }

  clear() {
    this.px.fill(0);
  }

  dot(x, y, ramp, tone) {
    const X = Math.floor(x) + this.ox;
    const Y = Math.floor(y) + this.oy;
    if (X >= 0 && Y >= 0 && X < this.w && Y < this.h) this.px[Y * this.w + X] = ramp * TONES + tone + 1;
  }

  /** Erases a column from y downwards. */
  cut(x, y) {
    const X = Math.floor(x) + this.ox;
    if (X < 0 || X >= this.w) return;
    for (let Y = Math.max(0, Math.floor(y) + this.oy); Y < this.h; Y++) this.px[Y * this.w + X] = 0;
  }

  /** Horizontal run, both ends included. */
  row(x0, x1, y, ramp, tone) {
    for (let x = x0; x <= x1; x++) this.dot(x, y, ramp, tone);
  }

  /** Only fills what is still empty: behind the drawing. */
  under(x, y, ramp, tone) {
    const X = Math.floor(x) + this.ox;
    const Y = Math.floor(y) + this.oy;
    const i = Y * this.w + X;
    if (X >= 0 && Y >= 0 && X < this.w && Y < this.h && !this.px[i]) this.px[i] = ramp * TONES + tone + 1;
  }

  /** Only recolours what is already there. */
  tint(x, y, ramp, tone) {
    const X = Math.floor(x) + this.ox;
    const Y = Math.floor(y) + this.oy;
    if (X >= 0 && Y >= 0 && X < this.w && Y < this.h && this.px[Y * this.w + X]) this.px[Y * this.w + X] = ramp * TONES + tone + 1;
  }

  /**
   * Tapered capsule from a to b, lit from above. `rim` first cuts a dark edge
   * into whatever lies behind, so an arm reads in front of a coat.
   */
  limb(ax, ay, bx, by, ra, rb, ramp, { rim = false, rimTone = 0, dim = 0, pattern = null } = {}) {
    const { w, h, px } = this;
    ax += this.ox;
    bx += this.ox;
    ay += this.oy;
    by += this.oy;
    const pad = Math.max(ra, rb) + 1;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - pad));
    const x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx) + pad));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - pad));
    const y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by) + pad));
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy || 1e-6;
    const len = Math.sqrt(len2);
    const ink = ramp * TONES + 1;
    for (let y = y0; y <= y1; y++) {
      const qy = y + 0.5 - ay;
      for (let x = x0, i = y * w + x0; x <= x1; x++, i++) {
        const qx = x + 0.5 - ax;
        let t = (qx * dx + qy * dy) / len2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const nx = qx - dx * t;
        const ny = qy - dy * t;
        const d2 = nx * nx + ny * ny;
        const r = ra + (rb - ra) * t;
        if (d2 < r * r) {
          const lit = (nx * LX + ny * LY) / r;
          let tone = lit > 0.34 ? 3 : lit > -0.42 ? 2 : 1;
          if (pattern) tone = pattern(t, (ny * dx - nx * dy) / len / r, tone);
          px[i] = ink + Math.max(1, tone - dim);
        } else if (rim && px[i] && d2 < (r + 1) * (r + 1)) px[i] = ink + rimTone;
      }
    }
  }

  disc(x, y, r, ramp, opts) {
    this.limb(x, y, x + 0.001, y, r, r, ramp, opts);
  }

  /** Stamps rows of characters; `key` maps each to [ramp, tone]. */
  stamp(rows, x, y, key) {
    for (let j = 0; j < rows.length; j++) {
      const line = rows[j];
      for (let i = 0; i < line.length; i++) {
        const k = key[line[i]];
        if (k) this.dot(x + i, y + j, k[0], k[1]);
      }
    }
  }

  /** One-pixel outline around the whole drawing, in each part's own dark tone. */
  outline() {
    const { w, h, px, ink } = this;
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++) {
        const own = px[i];
        if (own) {
          ink[i] = own;
          continue;
        }
        const c = (y < h - 1 && px[i + w]) || (y > 0 && px[i - w]) || (x < w - 1 && px[i + 1]) || (x > 0 && px[i - 1]);
        ink[i] = c ? c - ((c - 1) % TONES) : 0;
      }
    }
    this.px = ink;
    this.ink = px;
  }

  /** Writes RGBA pixels, mirrored when the figure faces left. */
  paint(out, palette, mirror) {
    const { w, h, px } = this;
    const { rgba } = palette;
    for (let y = 0; y < h; y++) {
      const from = y * w;
      for (let x = 0; x < w; x++) out[from + (mirror ? w - 1 - x : x)] = rgba[px[from + x]];
    }
  }
}
