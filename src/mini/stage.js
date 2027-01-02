// What the figure can stand on: the tops of letters, cards and lines on the page,
// followed live as they scroll, stretch and slide. All positions here are viewport
// px. Every surface answers the same questions:
//   yAt(x)   height of the ground under x (Infinity where there is none)
//   fx, fy   a point that moves with it: its frame of reference
//   pads()   the flat stretches worth landing on
import { profileBox, profileStretched, profileSvgText, profileText } from '../winter/profile';
import { snow } from '../winter/ground';
import { STAGE } from './config';
import { inSteps } from './time';

const BOOT = 6; // half a boot: narrower gaps are simply stepped over
const NARROW = 9; // stretches shorter than this are too small to land on

/** Learns how much of the scroll a thing goes along with. */
function followed(s, was, scrolled) {
  if (Math.abs(scrolled) > 1) s.follow += (Math.max(0, Math.min(3, (was - s.fy) / scrolled)) - s.follow) * 0.4;
}

class Surface {
  constructor(spec, el, line, index) {
    this.spec = spec;
    this.el = el;
    this.line = index;
    this.x0 = line.x0;
    this.dx = line.dx;
    this.base = line.base;
    this.n = line.base.length;
    this.left = this.top = this.fx = this.fy = 0;
    this.sx = this.sy = 1;
    this.slide = 0; // sideways, on its way to its place
    this.drift = 0; // px/s sideways
    this.alpha = 0;
    this.rising = false; // fading in right now, or about to
    this.late = 0; // seconds since it should have begun to
    this.seenAt = null; // how far the page had been scrolled when it was last looked at
    this.young = 0; // seconds in which a new word still counts as the old one
    this.follow = 1; // 1: scrolls with the page, 0: stays put on the screen
    this.dip = this.dipV = this.shown = 0;
    this.ledge = null;

    // the outline as a boot feels it: the highest point under its sole
    const k = Math.max(1, Math.round(BOOT / this.dx));
    this.step = new Float32Array(this.n).fill(Infinity);
    for (let i = 0; i < this.n; i++) {
      for (let j = Math.max(0, i - k); j <= Math.min(this.n - 1, i + k); j++) this.step[i] = Math.min(this.step[i], this.base[j]);
    }
    this.high = Math.min(...this.step);
    this.low = this.step.reduce((low, y) => (y === Infinity ? low : Math.max(low, y)), 0);
    this.flats = [];
    for (let a = 0; a < this.n; ) {
      let b = a;
      while (b < this.n - 1 && Math.abs(this.step[b + 1] - this.step[b]) < 0.7 * this.dx) b++;
      if (this.step[a] !== Infinity && (b - a) * this.dx > NARROW + BOOT) this.flats.push([a, b]);
      a = b + 1;
    }
  }

  // Something that is still sliding in is treated as if it had arrived: fx is where it
  // will come to rest, and all of this is about that place.

  /** Depth of the snow lying here. */
  snowAt(x) {
    const L = this.ledge;
    if (!L) return 0;
    x += this.slide;
    let sum = 0;
    let n = 0;
    for (const off of [-5, 0, 5]) {
      const c = L.column(x + off);
      if (c < 0 || !L.solid(c)) continue;
      sum += L.view[c];
      n++;
    }
    return n ? sum / n : 0;
  }

  /** Finds the snow that lies on it, if any. */
  findSnow() {
    if (this.ledge && snow.ledges.includes(this.ledge)) return;
    this.ledge = snow.ledges.find((L) => L.el === this.el && L.x0 === this.x0 && L.n === this.n) ?? null;
  }

  /** Height of the bare snow surface at x, Infinity where none lies. */
  snowLine(x) {
    const L = this.ledge;
    const c = L ? L.column(x + this.slide) : -1;
    return c >= 0 && L.solid(c) && L.view[c] > 0.5 ? L.snowY(c) : Infinity;
  }

  yAt(x) {
    const i = Math.floor((x - this.fx - this.x0 * this.sx) / (this.dx * this.sx));
    if (i < 0 || i >= this.n || this.step[i] === Infinity) return Infinity;
    const deep = this.snowAt(x);
    return this.top + this.step[i] * this.sy - deep + Math.min(deep * 0.5, 7);
  }

  /** The lowest spot on it. */
  get foot() {
    return this.top + this.low * this.sy;
  }

  pads() {
    const at = (i) => this.fx + (this.x0 + (i + 0.5) * this.dx) * this.sx;
    return this.flats.map(([a, b]) => ({ a: at(a), b: at(b) }));
  }

  partAt() {
    return this;
  }

  /** Something heavy lands on it: a push in px/s. */
  hit(push) {
    if (this.spec.give) this.dipV += push * this.spec.give;
  }

  /** Springs back after a landing, moving the real element with it. */
  spring(dt, load) {
    const { give } = this.spec;
    const rest = load && give ? 1.1 * give : 0;
    if (!give || (this.dip === rest && !this.dipV)) return; // at rest: leave the page alone
    inSteps(dt, (h) => {
      this.dipV += ((rest - this.dip) * 420 - this.dipV * 19) * h;
      this.dip = Math.max(-3, Math.min(9, this.dip + this.dipV * h));
    });
    if (Math.abs(this.dip - rest) < 0.12 && Math.abs(this.dipV) < 4) {
      this.dip = rest;
      this.dipV = 0;
    }
    const shown = Math.round(this.dip * 4) / 4;
    if (shown === this.shown) return;
    this.shown = shown;
    this.el.style.translate = shown ? `0 ${shown}px` : '';
  }

  release() {
    if (this.shown) this.el.style.translate = '';
    this.dip = this.dipV = this.shown = 0;
  }
}

/** Neighbours on one line (the letters of a heading) as a single path. */
class Row {
  constructor(spec, parts) {
    this.spec = spec;
    this.parts = parts;
    this.el = parts[0].el;
    this.held = parts[0]; // the letter it is measured from
  }
  get alpha() {
    return this.held.alpha;
  }
  get rising() {
    return this.held.rising;
  }
  get follow() {
    return this.held.follow;
  }
  get fx() {
    return this.held.fx;
  }
  get fy() {
    return this.held.fy;
  }
  get foot() {
    return Math.max(...this.parts.map((p) => p.foot));
  }
  /** Measure from the letter under x; true if that is another one than before. */
  settle(x) {
    const p = this.partAt(x);
    if (p === this.held || p.yAt(x) === Infinity) return false;
    this.held = p;
    return true;
  }
  yAt(x) {
    let y = Infinity;
    for (const p of this.parts) y = Math.min(y, p.yAt(x));
    return y;
  }
  pads() {
    return this.parts.flatMap((p) => p.pads());
  }
  partAt(x) {
    return this.parts.reduce((best, p) => (p.yAt(x) < best.yAt(x) ? p : best));
  }
}

/** The glowing disc that rises behind the contact section. */
class Planet {
  constructor(spec, el) {
    this.spec = spec;
    this.el = el;
    this.follow = 0;
    this.alpha = this.r = 0;
  }
  /** Below that there is no getting on top of it any more. */
  get foot() {
    return this.view.h - this.r * 0.7;
  }
  track(view, scrolled) {
    this.r = parseFloat(/circle\(([\d.]+)px/.exec(this.el.style.clipPath)?.[1]) || 0;
    this.alpha = this.r > 90 && this.r < view.h ? 1 : 0;
    this.fx = view.w / 2;
    const was = this.fy;
    this.fy = view.h - this.r;
    this.view = view;
    followed(this, was, scrolled);
  }
  yAt(x) {
    const off = x - this.fx;
    return Math.abs(off) > this.r * 0.7 ? Infinity : this.view.h - Math.sqrt(this.r ** 2 - off ** 2) + 2;
  }
  pads() {
    const reach = Math.min(this.r * 0.3, this.view.w * 0.3);
    return [{ a: this.fx - reach, b: this.fx + reach }];
  }
  partAt() {
    return this;
  }
  hit() {}
}

/** The bottom edge of the window, for when a section has nothing to stand on. */
class Floor extends Planet {
  constructor() {
    super({ floor: true }, null);
    this.alpha = 1;
  }
  get foot() {
    return this.fy;
  }
  track(view) {
    this.fx = 0;
    this.fy = view.h - 3;
    this.view = view;
  }
  yAt() {
    return this.fy;
  }
  pads() {
    return [{ a: 30, b: this.view.w - 30 }];
  }
}

function linesOf(spec, el) {
  if (spec.kind === 'dive-text') {
    const text = el.querySelector('#dive-text-mask text');
    return text ? profileSvgText(text) : [];
  }
  if (spec.stretched) return profileStretched(el).lines;
  if (spec.kind === 'text') return profileText(el, spec);
  return profileBox(el, spec.kind === 'edge' ? 60 : 0);
}

export default class Stage {
  constructor() {
    this.view = { w: 1, h: 1, dy: 0 };
    this.floor = new Floor();
    this.zooming = false; // flying through the letters of the pinned section
    this.rects = new Map();
    this.alphas = new Map();
    this.solid = []; // measured outlines
    this.list = []; // what can be chosen as a place to go
    this.tick = 0;
    this.run = 0; // how far the page has been scrolled, all in all
  }

  /** Measures everything afresh (first run, resize, fonts arriving). */
  measure() {
    this.solid.forEach((s) => s.release());
    this.solid = [];
    this.list = [];
    this.planet = null;
    const rows = new Map();
    for (const spec of STAGE) {
      for (const el of document.querySelectorAll(spec.sel)) {
        if (spec.kind === 'planet') {
          this.planet = new Planet(spec, el);
          this.list.push(this.planet);
          continue;
        }
        for (const s of this.outline(spec, el)) {
          if (!spec.row) this.list.push(s);
          else if (rows.has(spec.row)) rows.get(spec.row).push(s);
          else rows.set(spec.row, [s]);
        }
      }
    }
    for (const parts of rows.values()) this.list.push(new Row(parts[0].spec, parts));
    this.list.push(this.floor);
    this.floor.track(this.view);
  }

  outline(spec, el) {
    let lines = [];
    try {
      lines = linesOf(spec, el);
    } catch (err) {
      if (import.meta.env.DEV) console.warn('[mini] could not measure', spec.sel, err);
    }
    const box = el.getBoundingClientRect();
    const near = (live, rounded) => (Math.abs(live - rounded) < 1.01 ? live : rounded);
    const made = [];
    for (const [i, line] of lines.entries()) {
      if (line.base.length < 2) continue;
      const s = new Surface(spec, el, line, i);
      if (!Number.isFinite(s.high)) continue;
      s.restW = spec.variable ? line.width + (parseFloat(getComputedStyle(el).letterSpacing) || 0) : near(box.width, el.offsetWidth);
      s.restH = near(box.height, el.offsetHeight);
      made.push(s);
    }
    this.solid.push(...made);
    return made;
  }

  rect(el) {
    let r = this.rects.get(el);
    if (!r) this.rects.set(el, (r = el.getBoundingClientRect()));
    return r;
  }

  opacity(el) {
    if (!el || el === document.body) return 1;
    let a = this.alphas.get(el);
    if (a === undefined) {
      const cs = getComputedStyle(el);
      a = cs.visibility === 'hidden' ? 0 : parseFloat(cs.opacity) * this.opacity(el.parentElement);
      this.alphas.set(el, a);
    }
    return a;
  }

  /** Once per frame. `scrolled` is how far the page moved since the last one. */
  track(w, h, scrolled, dt = 0.016) {
    const { view } = this;
    view.w = w;
    view.h = h;
    this.rects.clear();
    this.alphas.clear();
    this.tick++;
    this.run += scrolled;
    this.swapWords();
    this.zooming = false;
    for (let i = 0; i < this.solid.length; i++) {
      const s = this.solid[i];
      const was = s.fy;
      const wasX = s.fx;
      // things far away are only looked up now and then
      const far = was < -h * 2 || was > h * 3;
      if (far && Math.abs(scrolled) < h * 0.5 && (this.tick + i) % 10) continue;
      this.place(s);
      if (s.seenAt !== null) {
        followed(s, was, this.run - s.seenAt);
        s.drift += ((s.fx - wasX) / dt - s.drift) * 0.5;
      }
      s.seenAt = this.run;
      const seen = s.fy > -h * 0.6 && s.fy < h * 1.8;
      if (seen) s.findSnow();
      if (!seen && !s.zoomed) s.alpha = 0;
      else if (s.zoomed) {
        s.alpha = 0;
        this.zooming ||= this.inside(s.el);
      } else if (this.covered(s)) s.alpha = 0;
      else if ((this.tick + i) % 2 === 0) {
        const a = this.opacity(s.el);
        s.rising = a > s.alpha + 0.004;
        s.alpha = a;
      }
      // high enough up to appear: a busy page may take a moment to notice
      const { shows } = s.spec;
      s.late = shows && s.alpha < 0.3 && s.fy > 0 && s.fy < shows * h ? s.late + dt : 0;
      if (s.late > 0 && s.late < 0.8) s.rising = true;
      if (s.young > 0) {
        s.young -= dt;
        s.rising = true;
      }
    }
    this.planet?.track(view, scrolled);
    this.floor.track(view);
  }

  place(s) {
    if (s.spec.kind === 'dive-text') {
      // letters cut out of a mask: plain px from the corner of the pinned box,
      // with the zoom on the group around them
      const box = this.rect((s.box ||= s.el.querySelector('.dive-sticky')));
      const m = (s.group ||= s.el.querySelector('#dive-text-mask g')).transform.baseVal.consolidate()?.matrix;
      s.sx = s.sy = m ? m.a : 1;
      s.left = box.left + (m ? m.e : 0);
      s.top = box.top + (m ? m.f : 0);
      s.zoomed = s.sx > 1.04;
    } else {
      const r = this.rect(s.el);
      s.left = r.left;
      s.top = r.top;
      s.sx = s.restW ? r.width / s.restW : 1;
      s.sy = s.restH ? r.height / s.restH : 1;
      if (Math.abs(s.sx - 1) < 0.012) s.sx = 1;
      if (Math.abs(s.sy - 1) < 0.012) s.sy = 1;
      // cards slide in from the side: measured from where they will end up
      const near = r.top < this.view.h * 2 && r.bottom > -this.view.h;
      s.slide = s.spec.shows && near ? new DOMMatrixReadOnly(getComputedStyle(s.el).transform).m41 : 0;
    }
    s.fx = s.left - s.slide;
    s.fy = s.top + s.high * s.sy;
  }

  /** Squashed flat, or still behind the rest of the page. */
  covered(s) {
    const { within } = s.spec;
    return s.sy < 0.03 || (within && this.rect((s.section ||= s.el.closest(within))).top > s.top);
  }

  /** The pinned section fills the screen and its title is not there yet. */
  inside(el) {
    const r = this.rect(el);
    if (r.top > 0 || r.bottom < this.view.h) return false;
    const title = this.solid.find((q) => q.spec.sel === '.dive-journey-title');
    return !title || title.alpha < 0.45;
  }

  /** Words that change in place are new elements each time. */
  swapWords() {
    for (const spec of STAGE) {
      if (!spec.dynamic) continue;
      const old = this.list.findIndex((s) => s.spec === spec);
      const el = document.querySelector(spec.sel);
      if (!el || old < 0 || this.list[old].el === el) continue;
      const gone = this.list[old];
      const r = this.rect(el);
      if (r.bottom < 0 || r.top > this.view.h) continue; // nobody is looking
      this.solid = this.solid.filter((s) => s !== gone);
      const [s] = this.outline(spec, el);
      if (!s) continue;
      gone.next = s; // whoever stands on the old word can carry on
      s.follow = gone.follow;
      s.alpha = gone.alpha;
      if (gone.alpha > 0.3) s.young = 0.6; // it fades in again, in the same place
      this.list[old] = s;
    }
  }

  spring(dt, underfoot) {
    for (const s of this.solid) s.spring(dt, s === underfoot);
  }

  dispose() {
    this.solid.forEach((s) => s.release());
  }
}
