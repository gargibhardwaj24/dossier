// The bugs in this page. They crawl along the headlines and the cards: jump on one and
// it is fixed, run into one and it throws you back.
import { MINI } from './config';
import { nameOf } from './loot';
import { INK, clamp } from './screen';

const PACE = 46; // px/s
const ROAM = 210; // px it gets away from where it lives
const TALL = 28; // px
const REACH = 32; // px between it and somebody who runs into it
const GONE = 0.3; // s it takes to fall to pieces
const { abs, floor, min, random, round, sign } = Math;

// K outline, R red, D its shadow, P its shine, C what glows
const BODY = [
  '......................CC.CC',
  '.....................DD.DD.',
  '........KKKKKKKK....DD.DD..',
  '.....KKKPPPPRRRRKK.KKKKKK..',
  '...KKPPPPRRRRRRRRRKDDDDDDK.',
  '..KPPPRRRRRRRRRKKRKDDDDDDDK',
  '.KPPRRRKKKRRRRRKKRKDDCCDDDK',
  '.KPRRRRKKKRRRRRRRRKDDCCDDDK',
  'KPRRRRRKKKRRRRKKRRKDDDDDDDK',
  'KRRRRRRRRRRRRRKKRRKDDDDKKDK',
  'KRRRKKRRRRRRRRRRRRKDDDDDDK.',
  'KDRRKKRRRRKKRRRRRDKKDDDKK..',
  '.KDDRRRRRRKKRRRDDK..KKK....',
  '..KKDDDDDDDDDDDKK..........',
];
const LEGS = [
  ['...KKKKKKKKKKKKKKKK........', '...DD..DD...DD...DD........', '..DD...DD...DD....DD.......'],
  ['...KKKKKKKKKKKKKKKK........', '....DD..DD.DD..DD..........', '....DD...DDD...DD..........'],
];
const INKS = { K: INK.dark, R: INK.red, D: '#8f1230', P: '#ff9dab', C: INK.cyan };
const W = BODY[0].length;
const H = BODY.length + LEGS[0].length;

/** One picture of it, `ghost` in one colour. */
function paint(legs, flip, ghost) {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  [...BODY, ...legs].forEach((row, y) => {
    for (let i = 0; i < W; i++) {
      if (row[i] === '.') continue;
      x.fillStyle = ghost ?? INKS[row[i]];
      x.fillRect(flip ? W - 1 - i : i, y, 1, 1);
    }
  });
  return c;
}

/** `fixed(x, y)` and `bumped(x, way)` hear how it went. */
export function createBugs(screen, me, w, { gentle, fixed, bumped }) {
  const { ctx } = screen;
  const looks = (ghost) => LEGS.map((legs) => [paint(legs, false, ghost), paint(legs, true, ghost)]);
  const plain = looks();
  const shadow = looks(INK.cyan);
  let list = [];

  function draw(b, x, y) {
    const step = b.gone || b.rest > 0 || gentle ? 0 : floor(b.t * 9) % 2;
    const side = b.dir < 0 ? 1 : 0;
    const X = screen.px(x) - round(W / 2);
    const Y = screen.px(y) - H + 1;
    // squashed: the rows slide apart. And now and then something is wrong with it
    const apart = b.gone / GONE;
    const sick = !gentle && !b.gone && b.t % 1.7 < 0.16;
    if (!apart && !sick) return ctx.drawImage(plain[step][side], X, Y);
    ctx.globalAlpha = 1 - apart ** 2;
    for (let r = 0; r < H; r += 2) {
      const off = round((random() - 0.5) * (apart ? 8 + 34 * apart : 7));
      const drop = round((H - r) * min(1, apart * 2.4) * 0.8);
      for (const [c, dx] of [[shadow, 2], [plain, 0]]) ctx.drawImage(c[step][side], 0, r, W, 2, X + off + dx, Y + r + drop, W, 2);
    }
    ctx.globalAlpha = 1;
  }

  /** What happens between it and the figure? */
  function meet(b, x, y, safe) {
    const { body, u } = w;
    const off = me.x - x;
    const over = me.y - y + TALL * u; // how deep the feet are below its back
    const air = me.state !== 'ground';
    const came = air ? body.vy > 0 && over > -6 * u && over < 30 * u : me.t === 0 && abs(me.y - y) < 20 * u;
    if (came && abs(off) < 42 * u) {
      b.gone = 0.001;
      fixed(x, y - TALL * u);
      return;
    }
    // letters aren't all equally tall: on the same line they can't miss each other
    const level = over > 8 * u && (air ? me.y < y + 30 * u && body.vy > -60 * u : me.surf === b.s);
    const side = sign(off) || 1;
    const from = b.side || side; // where it comes from,
    b.side = abs(off) > 110 * u ? 0 : level && !safe ? from : side;
    if (!level || safe || abs(off) > 110 * u || (abs(off) > REACH * u && side === from)) return;
    // (in between two pictures it may have run right through it)
    b.dir = from;
    b.side = 0;
    bumped(x + from * REACH * u, from); // and that is where it goes
  }

  return {
    get list() {
      return list;
    },
    get fixed() {
      return list.filter((b) => b.gone).length;
    },
    get total() {
      return list.length;
    },
    clear() {
      list = [];
    },
    /** Everything was measured again: what has been fixed stays fixed. */
    lay() {
      const old = new Map(list.map((b) => [b.id, b]));
      const count = new Map();
      list = [];
      for (const s of MINI.bugs ? w.stage.list : []) {
        const { bugs } = s.spec;
        if (!bugs) continue;
        const n = (count.get(s.spec) ?? 0) + 1;
        count.set(s.spec, n);
        const pads = s.pads();
        if (n % bugs || !pads.length) continue;
        const edge = 32 * w.u;
        const a = pads[0].a + edge;
        const b = pads[pads.length - 1].b - edge;
        if (b - a < 130 * w.u) continue;
        const half = min(ROAM * w.u, (b - a) / 2);
        const home = clamp(a + (b - a) * (n % 2 ? 0.62 : 0.4), a + half, b - half);
        const rel = (x) => (x - s.fx) / s.sx;
        const id = nameOf(s);
        const was = old.get(id);
        list.push({ id, s, a: rel(home - half), b: rel(home + half), x: rel(home), dir: n % 2 ? 1 : -1, y: null, t: n * 0.6, rest: 0, side: 0, gone: was?.gone ?? 0 });
      }
    },

    draw(dt, playing, safe) {
      for (const b of list) {
        const { s } = b;
        if (b.gone > GONE || s.zoomed || s.alpha < 0.4 || s.fy < -60 || s.fy > screen.view.h + 60) {
          b.y = null;
          if (b.gone) b.gone = 9;
          continue;
        }
        b.t += dt;
        if (b.gone) b.gone += dt;
        else if (b.rest > 0) {
          b.rest -= dt;
          if (b.rest <= 0) b.dir = -b.dir;
        } else if (!gentle) {
          b.x += (b.dir * PACE * w.u * dt) / s.sx;
          if (b.x < b.a || b.x > b.b) {
            b.x = clamp(b.x, b.a, b.b);
            b.rest = 0.4;
          }
        }
        // over the gaps between letters, and up and down their edges
        const x = s.fx + b.x * s.sx;
        const top = s.yAt(x);
        const to = top === Infinity ? (b.y ?? 0) : top - s.fy;
        b.y = b.y === null ? to : b.y + clamp(to - b.y, -260 * dt, 260 * dt);
        const y = s.fy + b.y;
        if (playing && !b.gone) meet(b, x, y, safe);
        draw(b, x, y);
      }
    },
  };
}
