// One snow-catching ledge: a heightfield of snow resting on an outline.
//
// `base[i]` is the outline (element-local y, down), `h[i]` the snow depth on it
// in real px. Snow slides downhill until it is no steeper than TALUS, drops off
// cliffs, and clings a little at open edges, which is what gives the caps their
// rounded, overhanging shape.
const TALUS = 0.82;
const TALUS_BOWL = 0.08; // snow fills a U or a J almost level
const CLIFF = 2.3; // outline steeper than this breaks the surface

const wave = (x, seed) =>
  Math.sin(x * 0.0131 + seed) * 0.5 +
  Math.sin(x * 0.0293 + seed * 2.1) * 0.3 +
  Math.sin(x * 0.071 + seed * 3.7) * 0.2;

let seeds = 1;

export default class Ledge {
  constructor(spec, el, profile) {
    this.spec = spec;
    this.el = el;
    this.x0 = profile.x0;
    this.dx = profile.dx;
    this.base = profile.base;
    this.n = profile.base.length;
    this.size = profile.size;
    this.seed = (seeds++ * 1.618) % 6.28;

    this.h = new Float32Array(this.n);
    this.cap = new Float32Array(this.n); // depth limit per column
    this.talus = new Float32Array(this.n);
    this.link = new Uint8Array(this.n); // 1 = snow surface continues to column i + 1
    this.view = new Float32Array(this.n); // depth as drawn, with rounded ends
    this.edge = new Float32Array(this.n);

    // live transform, refreshed every frame by the engine
    this.left = 0;
    this.top = 0;
    this.sx = 1;
    this.sy = 1;
    this.alpha = 0;
    this.visible = false;
    this.moveX = 0;
    this.moveY = 0;
    this.seenAt = -1;
    this.rushUntil = 0; // snow piles up faster until then
    this.linkedAt = '';
    this.depth = spec.kind === 'box' || spec.kind === 'edge' || spec.kind === 'alpha'
      ? spec.depth
      : profile.size * spec.depth;
    this.relink();
  }

  solid(i) {
    return i >= 0 && i < this.n && this.base[i] !== Infinity;
  }

  /** Column under a viewport x, or -1. */
  column(x) {
    const i = Math.floor((x - this.left - this.x0 * this.sx) / (this.dx * this.sx));
    return i >= 0 && i < this.n ? i : -1;
  }
  xAt(i) {
    return this.left + (this.x0 + (i + 0.5) * this.dx) * this.sx;
  }
  baseY(i) {
    return this.top + this.base[i] * this.sy;
  }
  /** Viewport y of the snow surface. */
  snowY(i) {
    return this.top + this.base[i] * this.sy - this.view[i];
  }

  /** Rebuild surface continuity and depth limits; only when the scale changes. */
  relink() {
    const key = `${this.sx.toFixed(2)}|${this.sy.toFixed(2)}`;
    if (key === this.linkedAt) return;
    this.linkedAt = key;
    const { n, base, link, cap } = this;
    const step = this.dx * this.sx;
    for (let i = 0; i < n; i++) {
      link[i] = this.solid(i) && this.solid(i + 1) &&
        Math.abs(base[i + 1] - base[i]) * this.sy <= CLIFF * step ? 1 : 0;
    }
    for (let a = 0; a < n; ) {
      let b = a;
      while (b < n - 1 && link[b]) b++;
      // a narrow stem can't carry a tall pile
      const width = (b - a + 1) * step;
      const limit = Math.min(this.depth, width * 0.6);
      const mid = base[(a + b) >> 1];
      const bowl = (mid - Math.max(base[a], base[b])) * this.sy > this.depth * 0.25;
      this.talus.fill(bowl ? TALUS_BOWL : TALUS, a, b + 1);
      for (let i = a; i <= b; i++) {
        const x = i * step;
        let k = 1 + 0.14 * wave(x * 2.4, this.seed);
        if (this.spec.drift) k = 0.72 + 0.34 * wave(x * 0.55, this.seed);
        // leave the scroll cue readable
        if (this.spec.kind === 'edge') {
          const off = Math.abs(x - (n * step) / 2);
          k *= 0.35 + 0.65 * Math.min(1, off / 110);
        }
        // slivers on a steep diagonal hold nothing
        cap[i] = this.solid(i) && width > Math.max(2, Math.min(7, this.depth * 0.4)) ? limit * k : 0;
      }
      a = b + 1;
    }
  }

  fill(f) {
    for (let i = 0; i < this.n; i++) this.h[i] = this.cap[i] * f;
    for (let k = 0; k < 60; k++) this.slide();
  }

  grow(amount) {
    for (let i = 0; i < this.n; i++) {
      const room = 1 - this.h[i] / (this.cap[i] || 1);
      if (room > 0) this.h[i] += this.cap[i] * amount * Math.min(1, room * 2);
    }
  }

  /** One relaxation sweep. Alternates direction so piles stay symmetric. */
  slide() {
    const { n, h, base, link, cap, talus, sy } = this;
    const step = this.dx * this.sx;
    this.flip = !this.flip;
    for (let k = 0; k < n; k++) {
      const i = this.flip ? k : n - 1 - k;
      if (h[i] <= 0) continue;
      if (link[i]) {
        const lim = talus[i] * step;
        const d = h[i] - base[i] * sy - (h[i + 1] - base[i + 1] * sy);
        if (d > lim) {
          const m = Math.min(h[i], (d - lim) * 0.5);
          h[i] -= m;
          h[i + 1] += m;
        } else if (d < -lim) {
          const m = Math.min(h[i + 1], (-d - lim) * 0.5);
          h[i + 1] -= m;
          h[i] += m;
        }
        // blunt anything sharper than a soft dome
        if (i > 0 && link[i - 1]) {
          const peak = h[i] - base[i] * sy - (h[i - 1] - base[i - 1] * sy + h[i + 1] - base[i + 1] * sy) / 2;
          if (peak > 0.045 * step) {
            const m = Math.min(h[i], (peak - 0.045 * step) * 0.5);
            h[i] -= m;
            h[i - 1] += m / 2;
            h[i + 1] += m / 2;
          }
        }
      }
      // open edges cling to a thick lip, the excess tumbles off
      if (!link[i] || i === 0 || !link[i - 1]) {
        const hold = cap[i] * 0.62;
        if (h[i] > hold) {
          const m = (h[i] - hold) * 0.5;
          h[i] -= m;
          const j = link[i] ? i - 1 : i + 1;
          if (this.solid(j) && base[j] * sy > base[i] * sy) h[j] += m;
        }
      }
    }
  }

  /** Rounded silhouette for drawing and collisions. */
  shape() {
    const { n, h, view, edge, link, base } = this;
    const step = this.dx * this.sx;
    for (let a = 0; a < n; ) {
      let b = a;
      while (b < n - 1 && link[b]) b++;
      // rounds off fully over a drop, less where it banks up against a wall
      const softL = !this.solid(a - 1) || base[a - 1] > base[a] ? 1 : 0.4;
      const softR = !this.solid(b + 1) || base[b + 1] > base[b] ? 1 : 0.4;
      const half = ((b - a + 1) * step) / 2;
      for (let i = a; i <= b; i++) {
        const r = Math.min(half, Math.max(3, h[i] * 0.95));
        const ql = 1 - Math.min(1, ((i - a + 0.5) * step) / (r * softL));
        const qr = 1 - Math.min(1, ((b - i + 0.5) * step) / (r * softR));
        const e = Math.sqrt((1 - ql * ql) * (1 - qr * qr));
        edge[i] = e;
        view[i] = h[i] * e;
      }
      a = b + 1;
    }
  }

  /** Drop `amount` px² of snow around viewport x. */
  deposit(x, amount, spread = 4) {
    const c = this.column(x);
    if (c < 0) return;
    const step = this.dx * this.sx;
    const r = Math.max(1, Math.round(spread / step));
    let total = 0;
    for (let j = -r; j <= r; j++) if (this.solid(c + j)) total += 1 - Math.abs(j) / (r + 1);
    if (!total) return;
    for (let j = -r; j <= r; j++) {
      const i = c + j;
      if (!this.solid(i) || !this.cap[i]) continue;
      const w = (1 - Math.abs(j) / (r + 1)) / total;
      this.h[i] = Math.min(this.h[i] + (amount * w) / step, this.cap[i] * 1.7);
    }
  }

  /** Scoop a circle out of the snow. Returns the area removed (px²). */
  carve(x, y, r) {
    const step = this.dx * this.sx;
    const a = Math.max(0, Math.floor((x - r - this.left - this.x0 * this.sx) / step));
    const b = Math.min(this.n - 1, Math.ceil((x + r - this.left - this.x0 * this.sx) / step));
    let removed = 0;
    for (let i = a; i <= b; i++) {
      if (!this.solid(i) || this.h[i] < 0.4) continue;
      const off = this.xAt(i) - x;
      if (Math.abs(off) > r) continue;
      const reach = Math.sqrt(r * r - off * off);
      const floor = this.baseY(i);
      const topY = floor - this.view[i];
      if (y - reach > floor || y + reach < topY) continue;
      const keep = Math.max(this.h[i] * 0.04, Math.min(this.h[i], floor - (y + reach)));
      removed += (this.h[i] - keep) * step;
      this.h[i] = keep;
    }
    return removed;
  }

  /** Nudge snow sideways as the bare cursor brushes through it. */
  brush(x, y, r, dir, strength) {
    const step = this.dx * this.sx;
    const c = this.column(x);
    if (c < 0) return 0;
    const k = Math.max(1, Math.round(r / step));
    let moved = 0;
    for (let j = -k; j <= k; j++) {
      const i = c + j;
      if (!this.solid(i) || this.h[i] < 1) continue;
      if (y < this.snowY(i) - r || y > this.baseY(i) + r * 0.6) continue;
      const m = this.h[i] * strength * (1 - Math.abs(j) / (k + 1));
      const to = i + dir * k;
      this.h[i] -= m;
      if (this.solid(to)) this.h[to] += m * 0.9;
      moved += m * step;
    }
    return moved;
  }
}
