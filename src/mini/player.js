// Game mode: the arrows say where the figure goes. It runs, jumps and drops from one
// thing on the page to the next, and the page scrolls along (see follow.js). Falling
// past everything costs a life. Whenever the visitor scrolls the page away from under
// it, the brain takes over again until it stands on something: that is never a fall.
import { GRAVITY } from './body';
import { STEP } from './brain';
import { MINI, STAGE } from './config';
import { createFollow } from './follow';

const RUN = 340; // px/s
const HIGH = 215; // px it jumps while the button is held
const LOW = 70; // and with a tap
const MOON = { weight: 0.36, high: 1.25, pull: 300 }; // near the planet; px/s it is drawn in with
const EAGER = 0.14; // s: a jump asked for just before landing still happens
const LATE = 0.1; // s: and so does one just after running over the edge
const SEARCH = 620; // px/s: how fast the page goes looking for something to stand on
const LEDGE = 24; // px: this close under an edge it pulls itself up
const CHAIN = 260; // px: what is this close together counts as one thing to miss
const IDLE = { left: false, right: false, up: false, down: false };
const { abs, max, min, sign, sqrt } = Math;
const clamp = (v, a, b) => max(a, min(b, v));
const order = (s) => STAGE.indexOf(s.spec);

/** `tell` hears how the game stands, `cue` what has just happened (see arcade.js). */
export function createPlayer(me, w, painter, brain, tell, cue) {
  const { stage } = w;
  const { view } = stage;
  const follow = createFollow(w, () => high(HIGH));
  // in the air it is measured from the page, so that scrolling doesn't bend a jump
  const PAGE = {
    spec: { sel: 'air' }, air: true, follow: 1, alpha: 1, fx: 0,
    get fy() {
      return -w.scroll;
    },
    yAt: () => Infinity, pads: () => [], partAt: () => PAGE,
  };
  const held = { ...IDLE };
  const asked = { up: -9, down: -9 }; // when those were last pressed
  const before = new Map(); // where everything was a frame ago
  const passed = new Set(); // what it dropped through or fell past: no landing there
  let phase = 'off'; // off · auto · play · lost · back · hang · over
  let clock = 0; // seconds in that phase
  let lives = MINI.lives;
  let left = null; // what it jumped off or fell from
  let late = 0;
  let space = false; // out near the planet
  let doomed = false; // nothing left to land on
  let missed = null; // how far down the page the first thing was that it fell past
  let numb = 0; // seconds in which the arrows don't help: it has just been thrown back
  let call = false; // the page is wanted back
  let safe = null; // where it last stood
  let begun = false; // the first time it is under control
  let arrived = false; // on the last letters, and not by being carried there
  let finished = false;
  let cheer = 0; // seconds of waving about that
  let search = 0; // px/s, looking for something to stand on
  let tries = 0; // how often the page looked for the place to come back to
  let stood = 0; // how far down the window the thing was that it stands on or jumped off

  const tall = () => 58 * w.px;
  const turn = (to) => {
    phase = to;
    clock = search = 0;
    me.steered = to === 'play';
    me.weight = 1;
    space = false;
    w.body.glide = 900;
    if (to === 'play' && !begun) {
      begun = true;
      cue('go');
    }
  };
  const go = (state) => {
    me.state = state;
    me.t = 0;
  };

  // ---------- what there is to stand on ----------
  const there = (s) => s.alpha > 0.45 || s.rising || (s.spec.shows && s.fy < s.spec.shows * view.h);
  const inside = (s) => s.pads().some((p) => p.b > 12 && p.a < view.w - 12);
  const find = ({ spec, el, line }) => stage.list.find((s) => s.spec === spec && s.line === line && (s.el === el || spec.dynamic));

  const gone = (s) => s.spec.floor || s.zoomed || passed.has(s);
  const tucked = (s) => s.spec.pinned && s.alpha < 0.45;
  /** The nearest thing below that height, or what is `hidden`: that comes first, but
   *  only shows up once the page gets there. */
  function below(from, y) {
    const after = order(from);
    let s = null;
    let hidden = Infinity;
    for (const q of stage.list) {
      if (gone(q)) continue;
      const n = order(q);
      if (tucked(q)) {
        if (n > after) hidden = min(hidden, n);
      } else if (q.foot > y && (!s || q.fy < s.fy) && inside(q)) s = q;
    }
    if (s && order(s) > hidden) s = null;
    return { s, hidden: STAGE[hidden] };
  }

  /** How fast something moves down the page by itself, px/s. */
  function sinking(s, dt = w.dt) {
    const was = before.get(s);
    return was ? (s.fy - was.fy + w.scroll - was.scroll) / dt : 0;
  }
  function note() {
    for (const s of stage.list) {
      if (s.spec.floor) continue;
      before.set(s, { fy: s.fy, scroll: w.scroll, below: me.y - brain.footing(s, me.x), deep: me.y - s.foot });
    }
    if (before.size > stage.list.length * 2) before.clear(); // words come and go
  }

  // ---------- leaving the ground, and landing ----------
  /** Everything above the feet is out of reach from now on. */
  function leaveBehind() {
    for (const s of stage.list) if (!s.spec.floor && s.foot < me.y + 2) passed.add(s);
  }

  function takeOff(state, up = null) {
    const { body } = w;
    const { vx } = body;
    const sink = sinking(me.surf);
    const vy = (up === null ? body.vy : -up) + sink;
    left = me.surf;
    brain.attach(PAGE);
    body.place(me.x, body.y - sink * w.dt); // (the page has already moved in this frame)
    body.launch(vx, vy);
    body.want = 0;
    go(state);
  }

  /** Out in space it jumps higher. */
  const high = (px) => px * (space ? MOON.high : 1);
  /** The speed that takes it up there. */
  const speedFor = (px) => sqrt(2 * GRAVITY * me.weight * high(px)) * w.u;

  function jump() {
    asked.up = -9;
    late = 0;
    cue('jump');
    painter.kick(0.45);
    const up = speedFor(HIGH);
    if (me.surf.air) {
      w.body.launch(w.body.vx, -up);
      go('leap');
    } else {
      me.surf.partAt(me.x).hit?.(up * 0.03);
      takeOff('leap', up);
    }
  }

  /** Down through whatever it stands on. */
  function dropThrough() {
    asked.down = -9;
    const s = me.surf;
    if (s.spec.within) return; // the last letters: there is nothing below them
    painter.kick(0.25);
    takeOff('fall', -130 * w.u);
    leaveBehind();
    passed.add(s);
    late = 0;
  }

  /** Whatever it fell past is forgotten. */
  function forgive() {
    passed.clear();
    doomed = false;
    missed = null;
  }

  /** From now on it stands on that, and goes along if the ground rises right away: cards
   *  fade in together with the snow on them. */
  function standOn(s, top) {
    me.y = top;
    brain.attach(s);
    me.felt = top - s.fy;
  }

  function land({ s, top, speed }) {
    const { body, u } = w;
    const { vx } = body;
    standOn(s, top);
    body.launch(vx, max(speed, 60 * u)); // the ground itself does the rest
    s.partAt(me.x).hit?.(speed * 0.075);
    arrived ||= !!s.spec.within && !left.spec.within;
    forgive();
    left = null;
    go('ground');
    cue('land', s);
  }

  /** Is there something right under the feet that wasn't a moment ago? */
  function touch(dt) {
    const { body, u } = w;
    let best = null;
    for (const s of stage.list) {
      const was = before.get(s);
      if (s.spec.floor || !was || passed.has(s) || !there(s)) continue;
      const top = brain.footing(s, me.x);
      const under = me.y - top;
      if (!(under >= 0)) continue;
      const speed = body.vy - sinking(s, dt);
      if (speed < 0 || under > speed * dt + 3 + (was.below <= 0 ? LEDGE * u : 0)) continue;
      if (!best || top < best.top) best = { s, top, speed };
    }
    if (best) land(best);
    return best !== null;
  }

  /** Could it still get there while it falls? */
  function reaches(s) {
    const { body, u } = w;
    const way = RUN * u * max(0, (s.fy - me.y) / max(body.vy, 400 * u)) + 50 * u;
    return s.pads().some((p) => p.a - me.x < way && me.x - p.b < way);
  }

  /** Falling past things: does that leave anything to hope for? */
  function slipPast() {
    let low = null;
    for (const s of stage.list) {
      const was = before.get(s);
      if (s.spec.floor || !was || passed.has(s) || !there(s)) continue;
      const edge = 30 * w.u;
      if (was.deep > edge || me.y - s.foot <= edge || !inside(s)) continue;
      passed.add(s);
      if (!low || s.foot > low.foot) low = s;
    }
    if (!low) return;
    leaveBehind();
    // what it left, and anything beside that, was no miss. (Some letters zoom in once it has gone.)
    if (low === left || (!left.zoomed && low.foot <= left.foot + 40 * w.u)) return;
    // the letters at the very end catch whatever comes from right above them
    const { s, hidden } = below(left, me.y);
    const last = s?.spec ?? hidden;
    if (last?.within && low.spec.zone >= last.zone - 1) return;
    // one miss can be made up for, if there is anything below that it can still get to
    const y = low.foot + w.scroll;
    missed ??= y;
    const hope = (q) => !gone(q) && !tucked(q) && q.foot > me.y && q.fy < low.foot + view.h * 0.8 && reaches(q);
    doomed ||= y > missed + CHAIN * w.u || !stage.list.some(hope);
  }

  // ---------- under control ----------
  /** The brain finds it something to stand on. */
  function handOver() {
    const { body } = w;
    brain.forget();
    body.want = 0;
    doomed = false;
    turn('auto');
    if (me.state === 'leap' || me.state === 'fall') brain.drop();
  }

  const remember = (s) => {
    safe = { spec: s.spec, el: s.el, line: s.line, x: me.x, scroll: w.scroll };
  };

  /** Inside something higher than a step, like the side of a letter: back to where there
   *  is room, on the side it came from. */
  function backOut(s) {
    const { body, u } = w;
    const way = sign(body.vx) || me.dir;
    for (let i = 1; i < 16; i++) {
      const x = me.x - way * i * 5 * u;
      const y = brain.footing(s, x);
      if (y === Infinity || me.y > y + STEP * u) continue;
      me.x = x;
      body.place(x - s.fx, body.y);
      body.halt();
      return true;
    }
    return false;
  }

  function onFeet(dir) {
    const { body, u, time } = w;
    const s = me.surf;
    if (s.spec.floor) return handOver();
    if (s.next) {
      // the word it stood on was swapped for another: that lifts it up, or lets it down
      const top = s.next.yAt(me.x);
      const lift = top < me.y - 3;
      if (lift) me.y = top;
      brain.attach(s.next);
      body.launch(body.vx, lift ? -200 * u : 0);
      return;
    }
    // it fades away, or somebody scrolled the page away from it. (Out of the window for
    // any other reason, like a new window size? Then the page comes after it.)
    const seen = me.y > 0 && me.y < view.h;
    if (seen ? s.alpha < 0.3 && !s.rising : follow.rest < 0.3) return handOver();
    const top = brain.footing(s, me.x);
    if (top === Infinity || (me.y > top + STEP * u && !backOut(s))) {
      takeOff('fall');
      late = LATE;
      return;
    }
    if (dir && brain.footing(s, me.x + dir * 9 * u) < me.y - STEP * u) {
      if (body.vx * dir > 0) body.halt();
      dir = 0;
    }
    // off it goes, or digs its heels in
    body.muscle = brain.snowAt(s, me.x) > 3 ? 1300 : 2000;
    body.want = dir ? dir * RUN * u : abs(body.vx) > 40 * u ? sign(body.vx) * 0.01 : 0;
    if (!body.grounded && body.air > LATE) return;
    if (time - asked.up < EAGER) jump();
    else if (time - asked.down < EAGER) dropThrough();
    else if (body.grounded && me.t > 0.1) {
      remember(s);
      if (arrived && follow.atEnd && !finished) {
        finished = true;
        cheer = 2.6;
        tell({ finished });
        cue('finish', lives);
      }
    }
  }

  function inTheAir(dt, dir) {
    const { body, u, time } = w;
    late -= dt;
    if (late > 0 && time - asked.up < EAGER) jump();
    // let go of the button and the jump ends early
    const tap = speedFor(LOW);
    if (me.state === 'leap' && !held.up && body.vy < -tap) body.launch(body.vx, -tap);
    let to = dir * RUN * u;
    if (space && left !== stage.planet) {
      // the planet draws it in, unless it runs the other way
      const off = stage.planet.fx - me.x;
      if (!dir) to = clamp(off * 2.5, -MOON.pull * u, MOON.pull * u);
      else if (off * dir > 0) to *= 1.5;
    }
    const push = numb > 0 ? 0 : (dir ? 2300 : 900) * u;
    body.ax = clamp((to - body.vx) / dt, -push, push);
  }

  function play(dt) {
    const { body, u } = w;
    numb -= dt;
    const dir = numb > 0 ? 0 : held.right - held.left;
    call ||= dir !== 0;
    if (call && follow.take()) call = false;
    me.t += dt;
    me.goal = me.carry = dir || null; // on the run, for the boots
    me.act = cheer > 0 ? 'wave' : 'stand';
    cheer -= dt;
    me.actT = dir || me.state !== 'ground' ? 0 : me.actT + dt;
    if (dir) me.dir = dir;
    if (me.state === 'ground') onFeet(dir);
    else inTheAir(dt, dir);
    if (phase !== 'play') return;
    const was = me.x;
    brain.move(dt);
    // in a notch of the last letters it can't get into them sideways in the air, either
    const into = (x) => brain.footing(left, x) < me.y - LEDGE * u;
    if (left?.spec.within && me.state !== 'ground' && into(me.x) && !into(was)) {
      me.x = was;
      body.place(me.x - me.surf.fx, body.y);
      body.halt();
    }
    // the sides of the window are walls
    const wall = 20 * u;
    if (me.x < wall || me.x > view.w - wall) {
      me.x = clamp(me.x, wall, view.w - wall);
      body.place(me.x - me.surf.fx, body.y);
      if (body.vx * (me.x - view.w / 2) > 0) body.halt();
    }
    if (me.state !== 'ground' && !touch(dt)) slipPast();
    note();

    // ---------- the page ----------
    const s = me.state === 'ground' ? me.surf : left;
    const { planet } = stage;
    stood = s.fy;
    if (me.state === 'ground' || (!passed.has(s) && there(s))) {
      const next = below(s, s.foot + 12 * u);
      follow.stand(s, next.s, next.hidden);
      space = s === planet;
      body.glide = space ? 200 : 430;
    } else {
      const next = doomed ? {} : below(s, me.y);
      follow.fall(me.y, body.vy, next.s, next.hidden);
      space = !!planet && next.s === planet;
      // with nothing in sight it may as well fall faster
      if (space) body.glide = 60;
      else if (s === planet) body.glide = 0;
      else body.glide = next.s && next.s.fy < view.h * 1.1 ? 430 : 800;
    }
    // out there it hardly weighs anything
    me.weight = space ? MOON.weight : 1;
    if (me.y > view.h + tall() * 1.05 && me.state !== 'ground') {
      if (follow.rest < 1) handOver(); // the page was scrolled away from it
      else lose();
    }
  }

  // ---------- lives ----------
  function lose(cost = 1) {
    lives -= cost;
    painter.show(false);
    brain.forget();
    follow.halt();
    w.body.want = 0;
    go('away');
    turn('lost');
    tell({ lives });
    if (cost) cue('lose', lives);
  }

  /** Back to where it last stood, unless somebody would rather scroll elsewhere. */
  function comeBack() {
    if (phase === 'lost' && clock > (lives ? 0.55 : w.crash)) {
      if (!lives) {
        turn('over');
        tell({ over: true });
        cue('over');
      } else if (follow.rest < clock) turn('auto');
      else returnTo(safe);
    }
    if (phase !== 'back') return;
    if (!follow.mine) return turn('auto');
    if (follow.travelling) return;
    const s = find(safe);
    // it may have moved on the page since
    if (s && (s.fy < view.h * 0.1 || s.fy > view.h * 0.85) && tries++ < 4) follow.travel(w.scroll + s.fy - view.h * 0.45);
    else if (s && there(s)) appear(s);
    else if (clock > 3) turn('auto'); // it isn't there any more: anything else will do
  }

  function returnTo({ scroll }) {
    tries = 0;
    turn('back');
    if (follow.take()) follow.travel(scroll);
  }

  function appear(s) {
    const spot = brain.closest(s, safe.x, (p) => brain.footing(s, (p.a + p.b) / 2) < Infinity);
    me.x = spot.part.fx + spot.x;
    const y = s.yAt(me.x);
    if (y === Infinity) return turn('auto');
    me.y = max(y - 150 * w.u, min(tall() + 12, y - 40 * w.u));
    me.legs = me.legsV = 0;
    brain.attach(s);
    w.body.launch(0, 0);
    go('fall');
    painter.show(true);
    if (!w.gentle) painter.scramble(0.75);
    turn('hang');
  }

  /** In mid-air for a moment, so that one can see where it is. */
  function hang() {
    me.t = 0;
    if (clock < 0.45) return;
    left = me.surf;
    forgive();
    numb = 0;
    brain.attach(PAGE);
    w.body.launch(0, 0);
    note();
    turn('play');
    cue('back');
  }

  /** The brain is at it. As soon as it stands on something, the arrows count. */
  function auto(dt, moved) {
    const s = me.surf;
    const wall = 20 * w.u;
    const stands = me.state === 'ground' && w.body.grounded && !s.spec.floor && !s.next && there(s);
    if (stands && follow.rest > 0.2 && me.y > 0 && me.y < view.h + 8 && me.x >= wall && me.x <= view.w - wall) {
      brain.forget();
      w.body.want = 0;
      me.after = null;
      forgive();
      before.clear();
      left = null;
      remember(s);
      return turn('play');
    }
    brain.think(dt, moved);
    brain.move(dt);
    // nothing around here to hop onto: the page moves on until it stands on something
    const stuck = me.state === 'away' || me.state === 'float' || (me.state === 'ground' && s.spec.floor);
    if (stuck && me.t > 0.5 && (follow.mine || (call && follow.take()))) {
      call = false;
      search ||= SEARCH;
    }
    if (!follow.mine) search = 0;
    else if (follow.atEnd) search = -SEARCH;
    follow.drift(search);
  }

  const letGo = () => Object.assign(held, IDLE);
  function start(from) {
    lives = MINI.lives;
    arrived = finished = begun = false;
    cheer = 0;
    safe = from;
    call = true;
    letGo();
    tell({ lives, over: false, finished });
  }

  return {
    get on() {
      return phase !== 'off';
    },
    get phase() {
      return phase;
    },
    get steered() {
      return phase === 'play' || phase === 'hang';
    },
    follow,
    scroll: (dt) => follow.scroll(dt),

    step(dt, moved) {
      clock += dt;
      if (phase === 'auto') auto(dt, moved);
      else if (phase === 'play') play(dt);
      else if (phase === 'hang') hang();
      else comeBack();
    },

    /** Everything was measured again. */
    refresh() {
      before.clear();
      passed.clear();
      if (left) left = find(left) ?? stage.list[0];
      if (!this.steered) return;
      // a new layout pulled the page away from under it: that is nobody's fault
      const s = me.state === 'ground' ? me.surf : left;
      const lost = me.state === 'ground' ? brain.footing(s, s.fx + w.body.x) === Infinity : phase === 'hang' || abs(s.fy - stood) > 4;
      if (lost || s.fy < 0 || s.fy > view.h + 8) lose(0);
    },

    /** The page leapt away from under it. */
    swept() {
      brain.whisk();
      if (phase === 'play' || phase === 'hang') turn('auto');
    },

    play(on) {
      if (on === (phase !== 'off')) return;
      follow.release();
      if (on) {
        start(null);
        return turn('auto');
      }
      letGo();
      handOver();
      turn('off');
    },

    /** Another five lives, from where the last one ended. */
    again() {
      if (phase !== 'over') return;
      start(safe);
      returnTo(safe);
      cue('again');
    },

    /** Off the back of something it has jumped on. */
    bounce: jump,

    /** Thrown back from x, and out of control for a moment. */
    shove(x, way) {
      const { body, u } = w;
      numb = 0.3;
      painter.scramble(0.45);
      me.x = way > 0 ? max(x, me.x) : min(x, me.x);
      body.place(me.x - me.surf.fx, body.y);
      body.launch(way * 330 * u, body.vy);
      if (me.surf.air) body.launch(body.vx, -240 * u);
      else takeOff('fall', 240 * u);
    },

    /** One more life, if any is missing. */
    heal() {
      if (lives === MINI.lives) return false;
      tell({ lives: ++lives });
      return true;
    },

    press(way, down) {
      if (held[way] === down) return;
      held[way] = down;
      if (!down) return;
      asked[way] = w.time;
      call = true;
    },
    letGo,
  };
}
