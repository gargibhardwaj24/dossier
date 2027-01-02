import { inSteps } from './time';

// Hair, scarf ends and the bobble on the hat: chains of points that carry their
// own momentum, are pulled by gravity and dragged by the air they move through.
// Everything here is in art pixels, in the page's frame of reference.

/** Everything that hangs from the figure; the names are those of its anchors. */
export const hairdo = () => ({
  back: new Strand([[-1.6, 4], [-0.6, 4], [0.4, 4], [-0.2, 4], [0.4, 3]], { keep: 0.05 }),
  side: new Strand([[-0.7, 3.5], [0.5, 3.5], [0.5, 3], [-0.5, 3]], { keep: 0.07, solid: true }),
  far: new Strand([[0.7, 3.5], [-0.5, 3.5], [-0.5, 3], [0.5, 3]], { keep: 0.07, solid: true }),
  tail: new Strand([[-0.8, 3], [-0.3, 3], [0, 3], [0.2, 3]], { keep: 0.02, solid: true }),
  bob: new Strand([[0, -3]], { keep: 0.35, heavy: 0.3 }),
});

export default class Strand {
  /**
   * @param links rest offsets from one point to the next, e.g. [[-1, 3], …]
   * @param opts  heavy: pull of gravity, airy: how much the wind takes it,
   *              keep: how firmly it returns to its combed shape (0..1),
   *              solid: goes round the head instead of across it
   */
  constructor(links, { heavy = 1, airy = 1, keep = 0.1, damp = 0.9, solid = false } = {}) {
    this.links = links;
    this.len = links.map(([x, y]) => Math.hypot(x, y));
    this.opts = { heavy, airy, keep, damp, solid };
    this.n = links.length + 1;
    this.x = new Float64Array(this.n);
    this.y = new Float64Array(this.n);
    this.px = new Float64Array(this.n);
    this.py = new Float64Array(this.n);
    this.fresh = true;
  }

  /** Hang it neatly from a point, at rest. */
  settle(x, y, dir) {
    let cx = x;
    let cy = y;
    for (let i = 0; i < this.n; i++) {
      if (i) {
        cx += this.links[i - 1][0] * dir;
        cy += this.links[i - 1][1];
      }
      this.x[i] = this.px[i] = cx;
      this.y[i] = this.py[i] = cy;
    }
    this.fresh = false;
  }

  shift(dx, dy) {
    for (let i = 0; i < this.n; i++) {
      this.x[i] += dx;
      this.px[i] += dx;
      this.y[i] += dy;
      this.py[i] += dy;
    }
  }

  /** `dir` is the way the figure faces, `air` the wind it feels, `skull` a circle to stay out of. */
  step(dt, x, y, dir, air, gravity, skull = null) {
    if (this.fresh || Math.hypot(x - this.x[0], y - this.y[0]) > 60 + dt * 1500) this.settle(x, y, dir);
    const x0 = this.x[0];
    const y0 = this.y[0];
    inSteps(dt, (h, k) => this.swing(h, x0 + (x - x0) * k, y0 + (y - y0) * k, dir, air, gravity, skull));
  }

  swing(dt, x, y, dir, air, gravity, skull) {
    const { heavy, airy, keep, damp, solid } = this.opts;
    const { n, links, len } = this;
    this.x[0] = this.px[0] = x;
    this.y[0] = this.py[0] = y;
    const hold = Math.pow(damp, dt * 60);
    for (let i = 1; i < n; i++) {
      const vx = (this.x[i] - this.px[i]) * hold;
      const vy = (this.y[i] - this.py[i]) * hold;
      const loose = airy * (0.5 + (0.5 * i) / (n - 1)); // tips catch more air than roots
      this.px[i] = this.x[i];
      this.py[i] = this.y[i];
      this.x[i] += vx + air.x * loose * dt * dt;
      this.y[i] += vy + (gravity * heavy + air.y * loose) * dt * dt;
    }
    const comb = 1 - Math.pow(1 - keep, dt * 60);
    for (let i = 1; i < n; i++) {
      const wantX = this.x[i - 1] + links[i - 1][0] * dir;
      const wantY = this.y[i - 1] + links[i - 1][1];
      this.x[i] += (wantX - this.x[i]) * comb;
      this.y[i] += (wantY - this.y[i]) * comb;
    }
    for (let k = 0; k < 4; k++) {
      for (let i = 1; i < n; i++) {
        const dx = this.x[i] - this.x[i - 1];
        const dy = this.y[i] - this.y[i - 1];
        const d = Math.hypot(dx, dy) || 1e-6;
        const off = (d - len[i - 1]) / d;
        const share = i === 1 ? 1 : 0.5;
        this.x[i] -= dx * off * share;
        this.y[i] -= dy * off * share;
        if (i > 1) {
          this.x[i - 1] += dx * off * 0.5;
          this.y[i - 1] += dy * off * 0.5;
        }
      }
      if (!solid || !skull) continue;
      for (let i = 1; i < n; i++) {
        const dx = this.x[i] - skull.x;
        const dy = this.y[i] - skull.y;
        const d = Math.hypot(dx, dy) || 1e-6;
        if (d >= skull.r) continue;
        this.x[i] = skull.x + (dx / d) * skull.r;
        this.y[i] = skull.y + (dy / d) * skull.r;
      }
    }
  }
}
