// The whole game without a single pixel: movement, obstacles, collisions, score.
// Keeping it apart from the drawing means it can be played thousands of times in
// Node to check that every obstacle really can be cleared.
//
// Units: 1 is about the height of a reindeer. x runs to the right, y up, and the
// snow lies around y = 0. The sleigh team is a list of points on one path: the
// lead reindeer draws it, everyone behind follows it exactly. So if the lead
// clears something, the rest of the team does too.

export const CEILING = 7;
export const LIVES = 3;
export const STAR_TIME = 5.5;

const SPEED_START = 6.6;
const SPEED_END = 11.6;
const CLIMB = 6.4;
const DIVE = 8.4;
const SINK = 2.4; // hands off the keys: glide down and run on the snow
const RIGHT = 5.2;
const LEFT = 4.6;
const SAFE_AFTER_HIT = 2.4;
const RAMP = 1050; // metres over which it gets hard

/** Where each part of the team sits: distance behind the lead, then hit circle. */
export const TEAM = [
  { d: 0, h: 0.72, r: 0.34 },
  { d: 1.75, h: 0.72, r: 0.34 },
  { d: 4.25, h: 0.85, r: 0.5 },
];
const TAIL = 7;

/** Height of the snow the team runs on. The renderer uses the same curve. */
export const groundAt = (x) =>
  0.34 * Math.sin(x * 0.11) + 0.2 * Math.sin(x * 0.047 + 1.3) + 0.07 * Math.sin(x * 0.31);

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => t * t * (3 - 2 * t);

// ---------- obstacles ----------
// `solid` is a list of circles [x, y, r] and boxes [x, y, w, h], relative to the
// obstacle, a little smaller than what is drawn: near misses should feel lucky.
const KINDS = {
  tree(h) {
    const half = h * 0.29;
    return {
      top: h, half,
      solid: [0.12, 0.3, 0.48, 0.66, 0.84].map((t) => [0, h * t, half * (1 - t) * 0.78 + 0.08]),
    };
  },
  cane(h) {
    return {
      top: h, half: 0.7,
      solid: [[-0.42, (h - 0.55) / 2, 0.3, h - 0.55], [-0.3, h - 0.35, 0.2], [0.05, h - 0.2, 0.2], [0.42, h - 0.5, 0.2]],
    };
  },
  snowman() {
    return { top: 2.25, half: 0.6, solid: [[0, 0.5, 0.52], [0, 1.25, 0.38], [0, 1.8, 0.3]] };
  },
  house() {
    return {
      top: 3, half: 1.35,
      solid: [[0, 0.7, 2.2, 1.4], [0, 1.75, 0.62], [-0.6, 1.55, 0.36], [0.6, 1.55, 0.36], [0.62, 2.45, 0.36, 0.7]],
    };
  },
  // hangs from the sky on a garland
  bauble() {
    return { top: 0.8, half: 0.8, solid: [[0, 0, 0.7], [0, 6, 0.16, 10.6]] };
  },
  cloud() {
    return { top: 0.8, half: 1.35, solid: [[-0.78, -0.05, 0.42], [0, 0.12, 0.6], [0.78, -0.05, 0.42]] };
  },
  bird() {
    return { top: 0.4, half: 0.45, solid: [[0, 0, 0.32]] };
  },
};

function touches(ob, x, y, r) {
  for (const s of ob.solid) {
    const cx = ob.x + s[0];
    const cy = ob.y + s[1];
    if (s.length === 3) {
      if ((x - cx) ** 2 + (y - cy) ** 2 < (r + s[2]) ** 2) return true;
    } else {
      const dx = Math.max(0, Math.abs(x - cx) - s[2] / 2);
      const dy = Math.max(0, Math.abs(y - cy) - s[3] / 2);
      if (dx * dx + dy * dy < r * r) return true;
    }
  }
  return false;
}

// ---------- game ----------
export default class SleighGame {
  /** `demo` is the flight behind the start screen: low over the snow, presents only. */
  constructor({ random = Math.random, halfW = 8.9, demo = false } = {}) {
    this.random = random;
    this.halfW = halfW;
    this.demo = demo;
    this.input = { up: false, down: false, left: false, right: false, aim: null };
    this.reset();
  }

  rand(a, b) {
    return a + this.random() * (b - a);
  }

  reset() {
    this.time = 0;
    this.scroll = 0; // world x at the middle of the screen
    this.from = 0; // where this run began
    this.end = null; // and where it crashed
    this.speed = SPEED_START;
    this.offset = -1.2; // lead reindeer relative to the middle of the screen
    this.y = groundAt(this.offset);
    this.vy = 0;
    this.vx = 0;
    this.grounded = true;
    this.lives = LIVES;
    this.gifts = 0;
    this.bonus = 0;
    this.safe = 0; // seconds left of not being hurt
    this.star = 0; // seconds left of star power
    this.over = false;
    this.obstacles = [];
    this.pickups = [];
    this.events = [];
    this.ids = 1;
    this.path = [];
    for (let x = this.offset - TAIL - 3; x <= this.offset; x += 0.12) this.path.push({ x, y: groundAt(x) });
    // the generator's own idea of a good line; presents mark it, autopilot flies it
    this.lane = [{ x: -20, y: 0 }, { x: 7, y: 0 }];
    this.beat = 0;
    this.lastKind = '';
    this.nextStar = 170;
    this.nextHeart = 230;
    this.build();
  }

  /** The demo turns into the real thing without a cut: same place, same speed. */
  begin() {
    const x = this.scroll + 12; // what's on screen stays
    const y = this.laneAt(x);
    this.demo = false;
    this.from = this.scroll;
    this.lane = [...this.lane.filter((p) => p.x < x), { x, y }];
    this.pickups = this.pickups.filter((p) => p.x < x);
    this.lives = LIVES;
    this.gifts = this.beat = 0;
    this.nextStar += this.from;
    this.nextHeart += this.from;
    this.build();
  }

  get lead() {
    return this.scroll + this.offset;
  }
  get distance() {
    return Math.max(0, Math.floor((this.end ?? this.scroll) - this.from));
  }
  get score() {
    return this.distance + this.gifts * 10 + this.bonus;
  }
  /** 0 at the start, closing in on 1 after a couple of minutes. */
  get level() {
    return this.demo ? 0 : 1 - Math.exp(-(this.scroll - this.from) / RAMP);
  }

  /** Point on the team's path, `d` behind the lead, with its slope. */
  along(d) {
    const { path } = this;
    let i = path.length - 1;
    let left = d;
    while (i > 0) {
      const a = path[i];
      const b = path[i - 1];
      const step = Math.hypot(a.x - b.x, a.y - b.y);
      if (step >= left && step > 0) {
        const t = left / step;
        return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
      }
      left -= step;
      i--;
    }
    return { x: path[0].x, y: path[0].y };
  }

  laneAt(x) {
    const { lane } = this;
    for (let i = 1; i < lane.length; i++) {
      if (x <= lane[i].x) {
        const a = lane[i - 1];
        const b = lane[i];
        return lerp(a.y, b.y, ease(clamp((x - a.x) / (b.x - a.x || 1), 0, 1)));
      }
    }
    return lane[lane.length - 1].y;
  }

  // ---------- level building ----------
  put(kind, x, y, extra = {}) {
    const shape = KINDS[kind](extra.h);
    const ob = { id: this.ids++, kind, x, y, x0: x, y0: y, age: 0, seed: this.random(), gone: false, ...shape, ...extra };
    this.obstacles.push(ob);
    return ob;
  }

  /** Each beat picks obstacles for one spot and says which height is safe there. */
  compose(kind, k) {
    const gap = lerp(4.8, 3.2, k);
    const stand = (type, x, h) => (at) => this.put(type, at + x, groundAt(at + x), { h });
    switch (kind) {
      case 'snowman':
        return { half: 0.6, lane: 3, make: [stand('snowman', 0)] };
      case 'tree': {
        const h = this.rand(2.6, lerp(3.4, 4.8, k));
        return { half: h * 0.29, lane: h + 0.75, make: [stand('tree', 0, h)] };
      }
      case 'cane': {
        const h = this.rand(2.8, lerp(3.4, 5, k));
        return { half: 0.7, lane: h + 0.75, make: [stand('cane', 0, h)] };
      }
      case 'house':
        return { half: 1.35, lane: 3.7, make: [stand('house', 0)] };
      case 'pair': {
        // hop, dip, hop
        const h = this.rand(1.9, 2.9);
        return { half: 3.4, lane: h + 0.8, make: [stand('tree', -2.7, h), stand('snowman', 0), stand('tree', 2.7, h)] };
      }
      case 'gate': {
        const type = this.random() < 0.6 ? 'tree' : 'cane';
        const h = this.rand(1.6, 3.9);
        return {
          half: 1.1, lane: h + (gap - 1.35) / 2,
          make: [stand(type, 0, h), (at) => this.put('bauble', at + this.rand(-0.3, 0.3), h + gap + 0.75, { tint: this.random() })],
        };
      }
      case 'tunnel': {
        // baubles hung low: get down and run underneath
        const n = 2 + Math.round(k * 1.4);
        const make = [];
        for (let i = 0; i < n; i++) {
          const x = (i - (n - 1) / 2) * 3.1;
          make.push((at) => this.put('bauble', at + x, groundAt(at + x) + this.rand(2.75, 3.1), { tint: this.random() }));
        }
        return { half: 0.9 + ((n - 1) * 3.1) / 2, lane: 0.15, make };
      }
      case 'cloud': {
        const y = this.rand(1.9, 5.6);
        const under = y > 3.6;
        return { half: 1.4, lane: under ? y - 2.5 : y + 1.8, make: [(at) => this.put('cloud', at, y + 0.4, { bob: lerp(0.1, 0.45, k) })] };
      }
      case 'birds': {
        const y = this.rand(1.6, 5.4);
        const n = 1 + Math.round(this.random() + k);
        const under = y > 3.4;
        const make = [];
        // they fly at you, so start them further off and meet at the beat
        for (let i = 0; i < n; i++) make.push((at) => this.put('bird', at + i * 1.15, y + (i % 2) * 0.55, { drift: -2.4, meet: at, bob: 0.22 }));
        return { half: 1.9, lane: under ? y - 2.4 : y + 1.4, make };
      }
      case 'low':
        return { half: 0.5, lane: this.rand(0.3, 1.5), make: [], sweet: true };
      default: // a breather, presents only
        return { half: 0.5, lane: this.rand(0.4, 5.2), make: [], sweet: true };
    }
  }

  pickKind(k) {
    if (this.demo) return 'low';
    const intro = ['gifts', 'snowman', 'gifts', 'tree', 'cloud', 'house'];
    if (this.beat < intro.length) return intro[this.beat];
    const deck = [
      ['gifts', lerp(2.4, 0.9, k)], ['snowman', lerp(1.8, 0.5, k)], ['tree', 1.8], ['cane', 1.4], ['house', 1.2],
      ['cloud', 1.6], ['birds', lerp(0.7, 1.8, k)], ['gate', lerp(0.7, 2.9, k)], ['tunnel', lerp(0.6, 1.4, k)], ['pair', lerp(0.4, 1.4, k)],
    ].filter(([name]) => name !== this.lastKind);
    let r = this.random() * deck.reduce((s, d) => s + d[1], 0);
    for (const [name, w] of deck) if ((r -= w) <= 0) return name;
    return 'gifts';
  }

  build() {
    const pace = (k) => lerp(SPEED_START, SPEED_END, k) * 1.06;
    while (this.lane[this.lane.length - 1].x < this.scroll + 34) {
      const last = this.lane[this.lane.length - 1];
      const k = 1 - Math.exp(-(last.x - this.from) / RAMP);
      const kind = this.pickKind(k);
      const plan = this.compose(kind, k);
      const lane = clamp(plan.lane, 0.15, CEILING - 0.2);
      // Leave time to react, and always enough to fly there at two thirds of full
      // climb or dive. This is what makes every single obstacle clearable.
      const rise = lane - last.y;
      const need = Math.abs(rise) / ((rise > 0 ? CLIMB : DIVE) * 0.66) + 0.28;
      const beat = Math.max(need, lerp(1.75, 0.8, k) * this.rand(0.92, 1.15));
      const from = last.x + beat * pace(k);
      const at = from + plan.half + 0.7;
      plan.make.forEach((make) => make(at));
      this.lane.push({ x: from, y: lane }, { x: at + plan.half + 0.7, y: lane });
      this.lastKind = kind;
      this.beat++;

      // presents trace the good line
      if (plan.sweet || this.random() < 0.6) {
        const to = plan.sweet ? at + plan.half : this.random() < 0.5 ? at : from;
        const start = lerp(last.x, from, plan.sweet ? 0.1 : 0.38);
        for (let x = start; x < to; x += 1.35) this.drop('gift', x);
      }
      if (this.demo) continue;
      if (at > this.nextStar) {
        this.nextStar = at + this.rand(330, 480);
        this.drop('star', at + plan.half + 1.6);
      } else if (at > this.nextHeart) {
        this.nextHeart = at + this.rand(200, 290);
        this.drop('heart', at + plan.half + 1.6);
      }
    }
    while (this.lane.length > 4 && this.lane[2].x < this.scroll - 12) this.lane.shift();
  }

  drop(kind, x) {
    const y = Math.max(groundAt(x), this.laneAt(x)) + 0.75;
    if (this.obstacles.some((o) => !o.drift && touches(o, x, y, 0.6))) return;
    this.pickups = this.pickups.filter((p) => !(kind !== 'gift' && p.kind === 'gift' && Math.abs(p.x - x) < 1));
    this.pickups.push({ id: this.ids++, kind, x, y, seed: this.random() });
  }

  // ---------- playing ----------
  step(dt) {
    if (this.over) return;
    const n = Math.max(1, Math.ceil(dt * 90));
    for (let i = 0; i < n; i++) this.tick(dt / n);
  }

  tick(dt) {
    const { input } = this;
    this.time += dt;
    this.safe = Math.max(0, this.safe - dt);
    if (this.star > 0) {
      this.star -= dt;
      if (this.star <= 0) {
        this.star = 0;
        this.safe = Math.max(this.safe, 1.2); // never land inside something
        this.events.push({ type: 'star-end' });
      }
    }
    const cruise = lerp(SPEED_START, SPEED_END, this.level) * (this.star > 0 ? 1.28 : 1);
    this.speed += (cruise - this.speed) * Math.min(1, dt * 2.5);

    // steering
    let vy;
    let vx = (input.right ? RIGHT : 0) - (input.left ? LEFT : 0);
    if (input.aim) {
      vy = clamp((input.aim.y - this.y) * 9, -DIVE, CLIMB);
      vx = clamp((input.aim.x - this.offset) * 6, -LEFT, RIGHT);
    } else if (input.up !== input.down) vy = input.up ? CLIMB : -DIVE;
    else vy = -SINK;
    this.vy += (vy - this.vy) * Math.min(1, dt * 9);
    this.vx += (vx - this.vx) * Math.min(1, dt * 8);

    this.scroll += this.speed * dt;
    const [min, max] = [-Math.min(2.6, this.halfW * 0.3), this.halfW * 0.5];
    this.offset += this.vx * dt;
    if (this.offset < min || this.offset > max) {
      this.offset = clamp(this.offset, min, max);
      this.vx = 0;
    }
    this.y += this.vy * dt;
    if (this.y > CEILING) {
      this.y = CEILING;
      this.vy = Math.min(0, this.vy);
    }
    const snow = groundAt(this.lead);
    const was = this.grounded;
    this.grounded = this.y <= snow + 0.02;
    if (this.y < snow) {
      if (!was) this.events.push({ type: 'land', x: this.lead, y: snow, force: -this.vy });
      this.y = snow;
      this.vy = Math.max(0, this.vy);
    }
    this.path.push({ x: this.lead, y: this.y });
    while (this.path.length > 3 && this.path[1].x < this.lead - TAIL - 2) this.path.shift();

    this.build();
    this.moveThings(dt);
    this.collide();
  }

  moveThings(dt) {
    for (const o of this.obstacles) {
      o.age += dt;
      if (o.drift) o.x = o.x0 - ((o.meet - this.lead) / this.speed) * o.drift;
      if (o.bob) o.y = o.y0 + Math.sin(this.time * (o.drift ? 5 : 1.7) + o.seed * 6.28) * o.bob;
    }
    const behind = this.scroll - this.halfW - 4;
    if (this.obstacles.length && this.obstacles[0].x < behind) this.obstacles = this.obstacles.filter((o) => o.x > behind);
    if (this.pickups.length && this.pickups[0].x < behind) this.pickups = this.pickups.filter((p) => p.x > behind);
  }

  /** Where everyone on the team is right now, as hit circles. */
  spots() {
    return TEAM.map((t) => {
      const p = this.along(t.d);
      return { x: p.x, y: p.y + t.h, r: t.r };
    });
  }

  collide() {
    const team = this.spots();
    // presents are easy to grab, by anyone on the team
    this.pickups = this.pickups.filter((p) => {
      const reach = p.kind === 'gift' ? 0.62 : 0.85;
      if (!team.some((t) => (t.x - p.x) ** 2 + (t.y - p.y) ** 2 < (t.r + reach) ** 2)) return true;
      if (p.kind === 'gift') this.gifts++;
      if (p.kind === 'heart') this.lives < LIVES ? this.lives++ : (this.bonus += 50);
      if (p.kind === 'star') this.star = STAR_TIME;
      this.events.push({ type: p.kind, x: p.x, y: p.y, seed: p.seed });
      return false;
    });
    if (this.safe > 0 && this.star <= 0) return;
    for (const o of this.obstacles) {
      if (o.gone || Math.abs(o.x - team[1].x) > 9) continue;
      const by = team.findIndex((t) => touches(o, t.x, t.y, t.r));
      if (by < 0) continue;
      const at = team[by];
      if (this.star > 0) {
        o.gone = true;
        this.bonus += 25;
        this.events.push({ type: 'smash', ob: o, x: at.x, y: at.y });
        continue;
      }
      this.lives--;
      this.safe = SAFE_AFTER_HIT;
      this.events.push({ type: 'hit', ob: o, by, x: at.x, y: at.y });
      if (this.lives <= 0) {
        this.over = true;
        this.end = this.scroll;
        this.events.push({ type: 'over' });
      }
      return;
    }
  }

  /** After the last crash: glide down onto the snow and slide to a stop. */
  coast(dt) {
    this.time += dt;
    this.speed = Math.max(0, this.speed - (this.speed * 1.1 + 0.6) * dt);
    this.vy += (-5 - this.vy) * Math.min(1, dt * 4);
    this.scroll += this.speed * dt;
    const snow = groundAt(this.lead);
    this.y = Math.max(snow, this.y + this.vy * dt);
    if (this.y <= snow) {
      if (!this.grounded) this.events.push({ type: 'land', x: this.lead, y: snow, force: -this.vy });
      this.vy = 0;
    }
    this.grounded = this.y <= snow + 0.02;
    if (this.lead > this.path[this.path.length - 1].x) this.path.push({ x: this.lead, y: this.y });
    // the ones behind come down as well, or the sleigh would be left hanging in the air
    for (const p of this.path) p.y = Math.max(groundAt(p.x), p.y - 3.4 * dt);
    const sleigh = this.along(TEAM[2].d);
    const up = sleigh.y > groundAt(sleigh.x) + 0.04;
    if (this.sleighUp && !up) this.events.push({ type: 'land', x: sleigh.x, y: sleigh.y, force: 5 });
    this.sleighUp = up;
    this.moveThings(dt);
    // knock aside whatever is in the way, or the sleigh would come to rest inside it
    const team = this.spots();
    for (const o of this.obstacles) {
      if (o.gone || !team.some((t) => touches(o, t.x, t.y, t.r + 0.15))) continue;
      o.gone = true;
      this.events.push({ type: 'shove', ob: o, x: o.x, y: o.y + 0.6 });
    }
  }

  /** Flies the marked line using only the keys a person has. */
  autopilot() {
    const ahead = this.laneAt(this.lead + this.speed * 0.16);
    const off = Math.max(groundAt(this.lead), ahead) - (this.y + this.vy * 0.08);
    this.input.up = off > 0.12;
    this.input.down = off < -0.45;
    this.input.left = this.offset > -1;
    this.input.right = this.offset < -1.4;
  }
}

export { touches };
