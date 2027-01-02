// What the figure does next: where to go, when to jump, how to pass the time.
// It only ever pushes on the body (see body.js); where that ends up is physics.
import { GRAVITY } from './body';
import { inSteps } from './time';

const RUN = 245; // px/s
const HIGH = 780; // the highest it can jump, px
// While it is steered by hand (player.js):
export const STEP = 45; // px it takes in its stride; anything higher is a wall
const TOES = 12; // px: one foot on the edge is enough to stand
const PIT = 190; // px: between the big letters at the end, deeper than that is a hole
const { abs, max, min, sign, sqrt } = Math;
const clamp = (v, a, b) => max(a, min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);

// Open air: a frame of reference that is simply the window.
const AIR = { spec: { sel: 'air' }, air: true, fx: 0, fy: 0, follow: 0, alpha: 1, yAt: () => Infinity, pads: () => [], partAt: () => AIR };

export function createBrain(me, w, painter) {
  const { stage, pointer } = w;
  const { view } = stage;
  const frame = { x: 0, y: 0, vx: 0, vy: 0, ay: 0 };
  let travelled = 0; // scrolled since the last hop
  let hopAfter = 180;
  let still = 0; // seconds since the page last moved
  let greeted = -9;
  let startled = -9;
  let lookAgain = 0; // when to weigh up the options again

  const tall = () => 58 * w.px;
  const go = (state) => {
    me.state = state;
    me.t = 0;
  };
  /** A place to land: measured from the very thing there, so it moves along with it. */
  const mark = (surf, x, more) => {
    const part = surf.partAt(x);
    return { surf, part, x: x - part.fx, ...more };
  };
  const spot = (plan) => plan.part.fx + plan.x;
  /** The safest spot closest to x on that surface. */
  function closest(surf, x, fits = null) {
    let best = null;
    for (const p of surf.pads()) {
      const at = (!fits || fits(p)) && safe(surf, p);
      const q = at && clamp(x, at.a, at.b);
      if (at && (!best || abs(q - x) < abs(best.q - x))) best = { q, left: q - at.a, right: at.b - q };
    }
    return best ? mark(surf, best.q, best) : mark(surf, x);
  }
  /** How high the ground is for somebody who is steered, on or next to x. */
  function footing(surf, x) {
    const at = (q) => {
      const y = surf.yAt(q);
      return surf.spec.within && y - surf.fy > PIT * w.u ? Infinity : y;
    };
    const y = at(x);
    return y < Infinity ? y : min(at(x - TOES * w.u), at(x + TOES * w.u));
  }
  const snowAt = (surf, x) => surf.partAt(x).snowAt?.(x) ?? 0;
  /** How well boots hold there: snow is slippery. */
  const grip = (surf = me.surf, x = me.x) => (snowAt(surf, x) > 3 ? 0.32 : 0.6);
  const PLANTED = 1.2; // once they have stopped and sunk in
  /** Where on a flat stretch one stands safely: snow is rounded off towards its ends. */
  function safe(surf, p) {
    const a = max(p.a, 26 * w.u);
    const b = min(p.b, view.w - 26 * w.u);
    if (b < a) return null;
    const m = min(12 * w.u + snowAt(surf, (a + b) / 2), (b - a) / 2);
    return { a: a + m, b: b - m };
  }

  /** How high up the screen something will be in t seconds, if the page goes on like this. */
  const later = (y, surf, t) => y - w.travel(t) * surf.follow;
  /** How fast it moves up the screen, px/s. */
  const climbs = (surf) => w.speed * surf.follow;
  /** How far up it gets on something with a jump that high: what comes down meets it
   *  halfway. */
  function reach(up, surf) {
    const g = 2 * GRAVITY * w.u;
    return (sqrt(g * up * w.u) + max(0, -climbs(surf))) ** 2 / g;
  }
  const hurried = () => abs(w.speed) > 250 || abs(w.ahead) > 160;

  /** Drops whatever it was running for. */
  const forget = () => {
    me.goal = me.next = me.carry = null;
  };

  // ---------- frames of reference ----------
  /** Carry on from the same place on screen, but measured from another surface. */
  function attach(surf) {
    if (me.surf && me.surf !== surf && !me.surf.air) me.before = me.surf;
    me.surf = surf;
    me.felt = Infinity;
    w.body.place(me.x - surf.fx, me.y - surf.fy);
    frame.x = surf.fx;
    frame.y = surf.fy;
    frame.vx = frame.vy = frame.ay = 0;
  }

  /** On a row of letters, hold on to the letter underfoot: each moves by itself. */
  function shiftLetter() {
    const s = me.surf;
    if (!s.settle) return;
    const { fx, fy } = s;
    if (!s.settle(me.x)) return;
    const dx = fx - s.fx;
    const dy = fy - s.fy;
    w.body.place(w.body.x + dx, w.body.y + dy);
    if (me.goal !== null) me.goal += dx;
    me.felt += dy;
    frame.x -= dx;
    frame.y -= dy;
  }

  /** The ground under the feet, for the physics. */
  function ground(lx) {
    const s = me.surf;
    const x = s.fx + lx;
    const y = me.steered ? footing(s, x) : s.yAt(x);
    if (y === Infinity || (s.spec.shows && !me.steered && s.alpha < 0.08 && !s.rising)) {
      me.felt = Infinity;
      return null;
    }
    const a = s.yAt(x - 4);
    const b = s.yAt(x + 4);
    // small steps are climbed, not bumped into
    const at = y - s.fy;
    const feet = w.body.y;
    const wall = me.steered && at < feet - STEP * w.u;
    const climbs = at < me.felt && me.felt < Infinity && (me.steered || w.body.grounded);
    // (never faster than the feet can follow: the ground would pass them by)
    const rises = me.steered ? min(me.felt - 3.4 * w.u, feet) : me.felt - 1.6 * w.u;
    if (!wall) me.felt = climbs ? max(at, rises, feet - 5) : at;
    if (me.felt === Infinity) return null;
    const slope = abs(b - a) < 7 ? clamp((b - a) / 8, -0.9, 0.9) : 0;
    return { y: me.felt, slope, grip: hold(x, slope) };
  }

  /** How well the boots hold at this very moment. */
  function hold(x, slope) {
    const { vx } = w.body;
    const g = grip(me.surf, x);
    if (me.goal !== null || me.carry !== null) return g; // on the run
    if (abs(vx) < 45 * w.u) return PLANTED;
    return g + 1.8 * max(0, slope * sign(vx)); // digging its heels in on the way down
  }

  // ---------- choosing where to go ----------
  const highest = () => max(view.h * 0.2, tall() + 60); // feet no higher than this
  const lowest = () => view.h * 0.985;

  /** How bad it is to be at that height: 0 is ideal. While the page moves up, lower
   *  is better: it lasts longer. */
  function discomfort(y) {
    const ideal = view.h * (0.6 + 0.12 * clamp(w.coming / 300, -1, 1));
    return (abs(y - ideal) / view.h) * 1.7 + (y < highest() || y > lowest() ? 0.8 : 0);
  }

  /** Will what is at height y now be there to stand on in that many seconds? */
  function solid(s, y, secs, slack = 0) {
    const { shows } = s.spec;
    const edge = shows * view.h + slack;
    if (shows && later(y, s, secs) > edge) return false; // fades away that low
    return s.alpha > 0.45 || s.rising || (shows && later(y, s, secs - 0.12) < edge);
  }

  /** How many lines of text it would stand in front of there. */
  function covers(x, y) {
    let n = 0;
    for (const q of stage.list) {
      if (q.spec.kind !== 'text' || q.alpha < 0.3) continue;
      const top = q.yAt(x);
      if (top < y - 8 && top > y - tall()) n++;
    }
    return n;
  }

  /** How it moves across the screen right now, whatever it is attached to. */
  const onScreen = () => ({ vx: clamp(w.body.vx + frame.vx, -420, 420), vy: clamp(w.body.vy + frame.vy, -300, 900) });

  /** The best place to be, given where the page is heading. From the air
   *  (`flying`) that is only what lies on its way down. */
  function choose({ up = 330, flying = false, floor = true } = {}) {
    const { u } = w;
    const g = GRAVITY * u;
    const { vx, vy } = flying ? onScreen() : {};
    let best = null;
    for (const s of stage.list) {
      if (s.spec.floor && !floor) continue;
      const early = later(s.fy, s, 0.3);
      const late = later(s.fy, s, 1.2);
      if (min(early, late) > view.h + 60 || max(early, late) < highest() - 60) continue;
      const v = flying ? vy + climbs(s) : 0; // how fast it is falling, seen from there
      for (const p of s.pads()) {
        const at = safe(s, p);
        if (!at) continue;
        const under = max(0, s.yAt(clamp(me.x, at.a, at.b)) - me.y);
        let secs = flying ? (sqrt(v * v + 2 * g * min(under, 2 * view.h)) - v) / g : 0; // till it is down there
        const x = clamp(me.x + (flying ? vx * secs + rand(-40, 40) * u : rand(-150, 150) * u), at.a, at.b);
        const y = s.yAt(x);
        if (y === Infinity) continue;
        const rise = me.y - y;
        const dist = abs(x - me.x);
        if (flying ? rise > 6 || dist > 60 * u + max(300 * u, abs(vx)) * secs : rise > reach(up, s)) continue;
        if (!flying) secs = airtime(-rise, dist, s);
        const then = later(y, s, secs);
        const soon = later(y, s, secs + 0.16); // it should last for a moment, too
        if (!s.spec.floor && (min(then, soon) < highest() || max(then, soon) > lowest() || !solid(s, y, secs))) continue;
        let cost = discomfort(then) + covers(x, y) * 0.55 + (dist / view.w) * 1.5 + (max(0, rise) / (400 * u)) * 0.5 + Math.random() * 0.4;
        if (s === me.surf) cost += 0.6;
        if (s === me.before) cost += 0.35;
        if (s.spec.brief) cost += 0.4;
        if (s.spec.kind === 'planet') cost -= 0.5;
        if (s.spec.floor) cost += 3;
        if (!best || cost < best.cost) best = mark(s, x, { cost, y, left: x - at.a, right: at.b - x });
      }
    }
    return best;
  }

  // ---------- jumping ----------
  /** How far above the higher end a jump goes. */
  const arc = (dx) => clamp(15 * w.u + abs(dx) * 0.17, 15 * w.u, 95 * w.u);
  /** How fast it steps off something for a place far below, seen from there: it lets
   *  go of the page instead of being carried on upwards with it. */
  const dive = (surf) => clamp(climbs(surf) * 0.8, 0, 800 * w.u) - sqrt(44 * GRAVITY) * w.u;
  const deep = (dy) => dy > 140 * w.u;

  /** Seconds in the air on the way to a place that much lower (or higher: negative). */
  function airtime(dy, dx, surf) {
    const g = GRAVITY * w.u;
    const v = deep(dy) ? dive(surf) : -sqrt(2 * g * (max(0, -dy) + arc(dx)));
    return (sqrt(max(0, v * v + 2 * g * dy)) - v) / g;
  }

  /** Throws the body so that it comes to rest on the spot; or keeps running from
   *  there, if `onward` says where to (measured from the surface). */
  function leap(plan, spring = 1, onward = null) {
    const { body, u } = w;
    const g = GRAVITY * u;
    const dx = spot(plan) - me.x;
    const land = plan.surf.yAt(spot(plan));
    const dy = (land === Infinity ? me.y : land) - me.y;
    const hold = grip(plan.surf, spot(plan));
    const [before = 0, after = 0] = dx > 0 ? [plan.left, plan.right] : [plan.right, plan.left];
    let vx;
    let vy = deep(dy) ? -dive(plan.surf) : sqrt(2 * g * (max(0, -dy) + arc(dx) * spring)); // upwards
    let skid = 0;
    const most = sqrt(2 * g * max(260 * u - dy, 90 * u));
    for (;;) {
      const vDown = sqrt(max(0, vy * vy + 2 * g * dy));
      vx = (dx * g) / (vy + vDown);
      // what the boots cannot stop at once carries it on for a bit
      if (onward === null) skid = max(0, abs(vx) - hold * vDown) ** 2 / (2 * hold * g);
      if (abs(vx) < 560 * u && skid < before + after + 6 * u) break;
      // too fast to stop there: jump higher, and come down steeper
      const more = vy + 110 * u;
      if (more > most || me.y - (max(0, more) * more) / (2 * g) < 0) break;
      vy = more;
    }
    const short = min(skid, before, abs(dx) * 0.5);
    if (short > 3) {
      plan = { ...plan, x: plan.x - sign(dx) * short };
      vx *= 1 - short / abs(dx);
    }
    attach(plan.surf);
    me.plan = plan;
    forget();
    me.carry = onward;
    body.launch(vx, -vy);
    body.landing();
    body.want = 0;
    if (abs(dx) > 6) me.dir = sign(dx);
    travelled = 0;
    hopAfter = rand(150, 300);
    painter.kick(clamp(vy / (1500 * u), 0.2, 0.8));
    go('leap');
  }

  /** Sets off for a place: a run-up if it is far, a crouch, then the jump. */
  function headFor(plan, hurry) {
    const { body, u } = w;
    if (!body.grounded) return retarget(plan);
    const dx = spot(plan) - me.x;
    if (hurry) return leap(plan);
    if (abs(dx) > 330 * u && me.next === null) {
      const s = me.surf;
      const x = clamp(spot(plan) - sign(dx) * 210 * u, 30 * u, view.w - 30 * u);
      const to = spot(closest(s, x));
      if (abs(to - me.x) > 50 * u && abs(to - me.x) < abs(dx)) {
        me.next = plan;
        me.goal = to - s.fx;
        return;
      }
    }
    me.next = null;
    me.goal = null;
    me.plan = plan;
    me.charge = me.y - plan.y > 260 * u ? 0.24 : 0.1;
    if (abs(dx) > 6) me.dir = sign(dx);
    body.want = 0;
    go('windup');
  }

  /** Already in the air: aim for something else without losing speed. */
  function retarget(plan) {
    const { body } = w;
    const { vx, vy } = onScreen();
    attach(plan.surf);
    me.plan = plan;
    forget();
    body.want = 0;
    body.launch(vx, vy + climbs(plan.surf));
    go('fall');
  }

  /** Nothing underfoot any more: aim for something further down. */
  function drop() {
    const plan = choose({ flying: true });
    if (plan) retarget(plan);
    else vanish();
  }

  /** Seconds until it is down where it is going. */
  function landsIn() {
    const { vy } = w.body;
    const land = me.plan.surf.yAt(spot(me.plan));
    const down = (land === Infinity ? me.plan.surf.fy : land) - me.y;
    return (-vy + sqrt(max(0, vy * vy + 2 * GRAVITY * w.u * down))) / (GRAVITY * w.u);
  }

  /** Letters that are still sliding apart: no use chasing one of them. */
  const unsettled = (plan) => plan.surf.parts && abs(plan.part.drift) > 40;

  /** Small corrections in the air, so that it lands where it meant to. */
  function steer(left) {
    const { body, u } = w;
    if (left < 0.02 || unsettled(me.plan)) {
      body.ax = 0;
      return;
    }
    body.ax = clamp(((spot(me.plan) - me.x) / left - body.vx) / max(0.05, w.dt, left * 0.5), -2200 * u, 2200 * u);
  }

  function touchDown() {
    const { body, u } = w;
    const v = body.landing();
    me.legsV += (v * 0.036) / sqrt(u);
    painter.kick(clamp(v / (1100 * u), 0.12, 1));
    me.surf.partAt(me.x).hit?.(v * 0.075);
    me.act = 'stand';
    me.actT = 0;
    me.rest = rand(0.5, 1.4);
    me.goal = me.carry;
    me.carry = null;
    go('ground');
  }

  // ---------- coming and going ----------
  function vanish() {
    painter.show(false);
    w.body.want = 0;
    forget();
    go('away');
  }

  /** Gone from the screen: come back from the side it left by. */
  function comeBack() {
    const { u, ahead } = w;
    if (abs(ahead) > view.h * 0.4 || me.t < 0.12) return;
    const fromTop = me.y < view.h / 2;
    me.x = clamp(me.x, 40, view.w - 40);
    me.y = fromTop ? -10 : view.h + tall() * 0.9;
    const plan = choose({ up: 2000 });
    if (!plan) return;
    me.x = clamp(spot(plan) + rand(-1, 1) * 130 * u, 30, view.w - 30);
    if (fromTop) {
      attach(plan.surf);
      me.plan = plan;
      w.body.launch(0, 260 * u + climbs(plan.surf));
      go('fall');
    } else leap(plan, 1.3);
    painter.show(true);
  }

  /** First appearance: it runs in from the left and says hello. */
  function enter() {
    const { u, body } = w;
    if (window.scrollY > view.h * 0.5) {
      me.x = view.w * 0.3;
      me.y = -10;
      attach(stage.floor);
      return go('away');
    }
    const s = stage.list.find((q) => q.alpha > 0.4 && q.yAt(60) < view.h + 8 && q.yAt(60) > view.h * 0.3) ?? stage.floor;
    me.x = -30 * u;
    const y = s.yAt(me.x);
    me.y = y === Infinity ? view.h - 3 : y;
    attach(s);
    body.launch(RUN * u, 0);
    me.goal = aside(view.w * (view.w < 640 ? 0.24 : 0.2), me.y) - s.fx;
    me.dir = 1;
    me.after = 'wave';
    go('ground');
    painter.show(true);
  }

  // ---------- flying ----------
  /** The page rushes by, or there is nothing to stand on: let the wind carry it. */
  function takeOff() {
    const { body, u } = w;
    const vy = body.grounded ? -760 * u : body.vy + frame.vy;
    if (body.grounded) painter.kick(0.7);
    attach(AIR);
    forget();
    body.want = 0;
    body.launch(clamp(body.vx, -300, 300), vy);
    travelled = 0;
    go('float');
  }

  /** Picked up by the wind right where it is, while the page flies by. */
  function whisk() {
    if (me.state !== 'float') takeOff();
  }

  function float() {
    const { ahead, speed } = w;
    if (me.t < 0.35) return;
    if (abs(ahead) < view.h * 0.4 && abs(speed) < 1500) {
      const plan = choose({ up: 160, floor: false });
      if (plan) leap(plan, 0.6);
      else if (still > 0.6) retarget(mark(stage.floor, me.x));
    }
  }

  /** Finds itself standing on something, just like that. */
  function board(surf, y) {
    const { vx } = onScreen();
    me.y = y;
    attach(surf);
    w.body.launch(vx, 0);
    me.legsV += 5;
    forget();
    go('ground');
  }

  /** Something rises past the edge of the window right under its feet: up it goes. */
  function ride() {
    for (const s of stage.list) {
      if (s.spec.floor || s.alpha < 0.3 || s.follow < 0.2) continue;
      const y = s.yAt(me.x);
      if (y > me.y + 3 || y < me.y - 8 - 1.5 * max(6, w.moved)) continue;
      board(s, y);
      return true;
    }
    return false;
  }

  /** Something is about to come up from below: be there when it does. */
  function meet() {
    let first = null;
    let soonest = 1.5;
    for (const s of stage.list) {
      if (s.spec.floor || s.spec.shows || s.alpha < 0.45 || climbs(s) < 60) continue;
      const secs = (s.fy - view.h) / climbs(s);
      if (secs < 0 || secs > soonest) continue;
      first = s;
      soonest = secs;
    }
    if (!first) return false;
    const x = spot(closest(first, me.x));
    if (abs(x - me.x) > 14 * w.u) me.goal = x - me.surf.fx;
    return true;
  }

  const adrift = () => abs(w.ahead) > view.h * 1.05 || (stage.zooming && still < 0.4);

  // ---------- on its feet ----------
  function run() {
    const { body, u } = w;
    const s = me.surf;
    const left = me.goal - body.x;
    const dir = sign(left);
    const slide = (body.vx * body.vx) / (2 * grip() * GRAVITY * u); // what it takes to stop
    if (abs(left) < max(5, slide)) {
      me.goal = null;
      body.want = 0;
      if (me.next) {
        const plan = me.next;
        const y = plan.surf.yAt(spot(plan));
        if (plan.surf.alpha > 0.45 && y > highest() && y < lowest()) headFor({ ...plan, y }, false);
        me.next = null;
      }
      return;
    }
    me.dir = dir;
    body.want = dir * (abs(left) > 480 * u ? 1.3 : 1) * RUN * u;
    // look where the feet are going
    const here = min(s.yAt(me.x), me.y + 12 * u);
    const fallsAt = (d, deep) => {
      const y = s.yAt(me.x + dir * d);
      return y === Infinity || y - here > deep * u;
    };
    const landing = (from) => {
      for (let d = from; d < from + 190 * u; d += 4) {
        const x = me.x + dir * d;
        const y = s.yAt(x);
        const flat = s.yAt(x + dir * 9);
        if (y === Infinity || flat === Infinity || abs(y - flat) > 6 || here - y > 150 * u) continue;
        if (y - here > 15 * u && d < from + 105 * u) continue; // rather clear the hole than fall in
        return x + dir * 7;
      }
      return null;
    };
    const halt = () => {
      forget();
      body.want = 0;
    };
    const near = min(abs(left), 11 * u + abs(body.vx) * 0.055);
    if (!fallsAt(near, 15) && here - s.yAt(me.x + dir * near) < 8 * u) {
      // no way across what comes next? then stop while there is still room to
      const far = max(near, 14 * u + slide * 1.15 + abs(body.vx) * 0.03);
      if (fallsAt(far, 40) && landing(far) === null) halt();
      return;
    }
    const to = landing(near);
    if (to === null) return halt();
    const { next } = me;
    const goal = me.goal + s.fx;
    if ((goal - to) * dir > 55 * u) leap(mark(s, to), 0.9, me.goal);
    else leap(closest(s, (goal - to) * dir > 0 ? goal : to), 0.9); // the last hop ends there
    me.next = next;
  }

  /** There, or beside the switch if that would be right in front of it. */
  function aside(x, y) {
    const { sign, u } = w;
    const room = 44 * u;
    const hides = sign && y > sign.top && y - tall() < sign.top + 48 && x > sign.left - room && x < sign.right + room;
    return hides ? sign.right + room + 14 * u : x;
  }

  /** Something to do while nobody scrolls. */
  function amuse() {
    const { body, u, time } = w;
    const calm = abs(body.vx) < 30;
    const free = aside(me.x, me.y);
    if (calm && free !== me.x && me.surf.yAt(free) !== Infinity) {
      me.act = 'stand';
      me.goal = free - me.surf.fx;
      return;
    }
    if (me.after && calm) {
      me.act = me.after;
      me.after = null;
      me.actT = 0;
      me.rest = 1.7;
      greeted = time;
      return;
    }
    // somebody is pointing at it
    const px = pointer.x - me.x;
    const py = pointer.y - (me.y - tall() * 0.5);
    if (calm && time - pointer.seen < 0.8 && abs(px) < 420 * u && abs(py) < 300 * u) {
      if (me.act !== 'sit' && abs(px) > 12) me.dir = sign(px);
      if (Math.hypot(px, py) < 110 * u && time - greeted > 7) {
        greeted = time;
        me.act = 'wave';
        me.actT = 0;
        me.rest = 1.6;
        return;
      }
    }
    if (me.actT < me.rest) return;
    me.actT = 0;
    me.rest = rand(1.1, 2.6);
    const s = me.surf;
    const dice = Math.random();
    if (dice < 0.36) {
      // a run along whatever it stands on
      const pads = s.pads().filter((p) => p.b > 40 && p.a < view.w - 40);
      if (pads.length) {
        const at = safe(s, pads[Math.floor(Math.random() * pads.length)]);
        const x = at ? aside(rand(at.a, at.b), me.y) : me.x;
        if (abs(x - me.x) > 50 * u) {
          me.act = 'stand';
          me.goal = x - s.fx;
          return;
        }
      }
    }
    if (dice < 0.62) {
      const plan = choose({ floor: false, up: 260 });
      if (plan && plan.surf !== s) {
        me.act = 'stand';
        return headFor(plan);
      }
    }
    if (dice < 0.74 && !s.spec.floor && s.spec.kind !== 'edge') {
      me.act = 'sit';
      me.rest = rand(3, 6);
    } else if (dice < 0.84) {
      me.act = 'wave';
      me.rest = 1.5;
    } else if (dice < 0.93) {
      me.act = 'chilly';
      me.rest = 1.8;
    } else me.act = me.act === 'stand' ? 'look' : 'stand';
  }

  function onFeet() {
    const { body, speed, time } = w;
    const s = me.surf;
    if (s.next) {
      // the word it stood on was swapped for another
      attach(s.next);
      if (me.surf.yAt(me.x) !== Infinity) leap(closest(me.surf, me.x), 0.8);
      return;
    }
    if (!body.grounded) {
      // just over an edge while running: it may still push off
      if (me.goal !== null && body.air < 0.13) return run();
      const y = s.yAt(me.x);
      if (body.air > 0.14 && (y === Infinity || me.y > y + 12)) drop();
      return;
    }
    if (adrift()) return takeOff();
    if (s.spec.floor && ride()) return;

    // is the page about to carry it off the screen, or is the thing fading away?
    const hurry = hurried();
    const out = (y) => y < max(view.h * 0.17, tall() + 36) || y > view.h * (s.spec.shows ?? 1) + 6;
    const then = later(me.y, s, 0.5);
    const due = time > lookAgain;
    const lost = (s.alpha < 0.3 && !s.rising) || out(later(me.y, s, 0.1));
    if (due && (lost || (out(then) && me.t > 0.17))) {
      lookAgain = time + 0.06;
      const plan = choose({ up: HIGH, floor: lost });
      const better = plan && plan.surf !== s && (lost || plan.cost < discomfort(then) - 0.2);
      if (better && abs(plan.y - me.y) < view.h * 1.7) return headFor(plan, hurry);
      if (me.y < 0 || me.y > view.h + tall() * 0.6) return vanish();
    }
    // rather anywhere than on the edge of the window
    if (due && s.spec.floor && me.t > (hurry ? 0.04 : 0.15) && abs(speed) < 1600) {
      lookAgain = time + (hurry ? 0.05 : 0.12);
      const plan = choose({ floor: false, up: HIGH });
      if (plan) return headFor(plan, hurry);
      if (me.goal === null) meet();
    }
    if (me.goal !== null) return run();

    // the page is moving: hop along with it
    if (!s.spec.floor && travelled > hopAfter * (1 + abs(speed) / 400) && abs(speed) > 25 && me.t > 0.18) {
      const plan = choose({ floor: false });
      travelled = 0;
      if (plan && (plan.surf !== s || abs(spot(plan) - me.x) > 60 * w.u)) return headFor(plan, hurry);
    }
    // nor right under the menu
    if (due && !s.spec.floor && then < highest() && me.t > 0.5 && abs(speed) < 1200) {
      lookAgain = time + 0.12;
      const plan = choose({ floor: false, up: HIGH });
      if (plan && plan.surf !== s) return headFor(plan, hurry);
    }
    amuse();
  }

  function inTheAir() {
    const { body, ahead, time } = w;
    const { plan } = me;
    if (plan.surf.next) {
      const x = spot(plan);
      const { vx, vy } = body;
      attach(plan.surf.next);
      body.launch(vx, vy);
      me.plan = mark(me.surf, x);
    }
    if (body.grounded && me.t > 0.04) {
      touchDown();
      if (me.goal !== null) run();
      return;
    }
    if (me.t > 0.1 && abs(ahead) > view.h * 1.05) return takeOff();
    // whatever happens, the edge of the window holds
    if (me.surf !== stage.floor && me.y > stage.floor.fy && onScreen().vy > 0) return board(stage.floor, stage.floor.fy);
    // take whichever will be underneath
    if (unsettled(me.plan)) me.plan = closest(me.plan.surf, me.x + body.vx * landsIn());
    // the page is taking the landing place off the screen: aim for a better one
    const secs = landsIn();
    const y = me.plan.surf.yAt(spot(me.plan));
    const then = later(y, me.plan.surf, secs);
    const there = solid(me.plan.surf, y, secs, 90);
    if (me.t > 0.06 && time > lookAgain && (then < tall() * 0.8 || then > view.h + 30 || !there)) {
      lookAgain = time + 0.1;
      const other = choose({ flying: true });
      if (other && other.surf !== me.plan.surf) return retarget(other);
    }
    steer(secs);
    const land = me.plan.surf.yAt(me.x);
    const missed = land === Infinity || me.y > land + 24;
    if (body.vy > 0 && me.t > 0.15 && missed && me.y > me.plan.surf.fy + 30) return drop();
    if (me.plan.surf.alpha < 0.2 && me.t > 0.2 && !there) return drop();
  }

  return {
    enter, whisk,
    // for whoever steers it by hand (player.js)
    attach, closest, footing, snowAt, forget, leap, drop,

    /** Everything was measured again: find the same things in the new list. */
    refresh() {
      const find = (old) => stage.list.find((s) => s.spec === old.spec && s.el === old.el && s.line === old.line) ?? stage.floor;
      if (me.surf.air) return;
      attach(find(me.surf));
      if (me.plan) me.plan = mark(me.surf, me.x);
      me.before = null;
      forget();
    },

    /** For people who asked for less motion: it only stands about, and turns up
     *  somewhere else once the page has come to rest. */
    calm(dt, moved) {
      still = abs(moved) > 0.5 ? 0 : still + dt;
      me.t += dt;
      const s = me.surf;
      if (me.state === 'ground') {
        me.x = s.fx + me.spot;
        me.y = s.yAt(me.x);
        // the edge of the window will do until the page moves
        const moving = s.spec.floor && still === 0;
        if (s.alpha > 0.4 && !s.next && me.y > tall() && me.y < view.h + 6 && !moving) return;
        painter.show(false);
        go('away');
      }
      if (me.t < 0.4 || still < 0.3) return;
      me.y = view.h;
      if (!s) me.x = view.w * 0.25;
      const plan = choose({ up: 1e4 });
      if (!plan) return;
      me.surf = plan.surf;
      me.x = spot(plan);
      me.y = plan.y;
      me.spot = me.x - plan.surf.fx;
      painter.show(true);
      go('ground');
    },

    /** A firecracker goes off nearby: it jumps out of its skin. */
    startle(x, y, radius) {
      const { body, u, time } = w;
      const dx = me.x - x;
      if (me.state !== 'ground' || !body.grounded || time - startled < 1.2 || Math.hypot(dx, me.y - 50 * u - y) > radius + 90 * u) return;
      startled = time;
      const to = me.x + (sign(dx) || 1) * rand(20, 60) * u;
      const plan = closest(me.surf, to);
      leap(abs(spot(plan) - me.x) < 90 * u ? plan : mark(me.surf, me.x), 2.2);
    },

    think(dt, moved) {
      travelled += abs(moved);
      still = abs(moved) > 0.5 ? 0 : still + dt;
      me.t += dt;
      me.actT += dt;
      // the page jumped, or it was left far behind
      if (me.state !== 'away' && (me.y < -tall() || me.y > view.h + tall() * 2)) vanish();
      if (me.state === 'away') comeBack();
      else if (me.state === 'float') float();
      else if (me.state === 'leap' || me.state === 'fall') inTheAir();
      else if (me.state === 'windup') {
        const { surf } = me.plan;
        if (hurried()) {
          // the page set off meanwhile: think again, and be quick about it
          go('ground');
          me.t = 1;
          onFeet();
        } else if (surf.next || (surf.alpha < 0.3 && !surf.rising)) go('ground');
        else if (me.t > me.charge) leap(me.plan);
      } else onFeet();
    },

    move(dt) {
      const s = me.surf;
      const { body, u, time } = w;
      if (me.state === 'away') return;
      // how the surface itself is being flung about by the scroll
      const vx = (s.fx - frame.x) / dt;
      const vy = (s.fy - frame.y) / dt;
      frame.ay += ((vy - frame.vy) / dt - frame.ay) * 0.5;
      frame.vx = vx;
      frame.vy = vy;
      frame.x = s.fx;
      frame.y = s.fy;
      body.ay = 0;
      if (me.state === 'float') {
        // held up by the wind, swaying a little
        const tx = view.w * 0.5 + Math.sin(time * 1.1) * min(90, view.w * 0.09);
        const ty = view.h * 0.46 + Math.sin(time * 2.3) * 12;
        body.ax = clamp((tx - me.x) * 9 - body.vx * 5, -2600 * u, 2600 * u);
        body.ay = clamp((ty - me.y) * 26 - body.vy * 8, -5200 * u, 2600 * u) - GRAVITY * u;
      } else if (me.state !== 'leap' && me.state !== 'fall') {
        body.ax = 0;
        // a sudden stop lifts it off its feet, a sudden start presses it down
        body.ay = clamp(-frame.ay * 0.2, -9000, 9000);
        if (body.ay > 0) me.legsV += body.ay * dt * 0.012;
      }
      // never carried out sideways by something that slides away
      const wall = 16 * u;
      if (greeted > 0 && (me.x < wall || me.x > view.w - wall)) body.ax += (me.x < wall ? 1 : -1) * 3200 * u;
      const jumping = me.state === 'leap' || me.state === 'fall';
      if (jumping) body.ay = (me.weight - 1) * GRAVITY * u;
      body.brace = me.carry === null && (jumping || (me.goal === null && !body.grounded));
      body.step(dt, ground);
      me.x = s.fx + body.x;
      me.y = s.fy + body.y;
      if (me.state === 'ground') {
        shiftLetter();
        if (body.impact > 90 * u) {
          const v = body.landing();
          me.legsV += v * 0.03;
          painter.kick(v / (1400 * u));
        }
      }
      // knees: a damped spring that takes every landing
      const rest = me.state === 'windup' ? 0.85 : 0;
      inSteps(dt, (h) => {
        me.legsV += ((rest - me.legs) * 620 - me.legsV * 26) * h;
        me.legs = clamp(me.legs + me.legsV * h, -0.1, 1);
      });
      if (me.state === 'ground' && abs(body.vx) > 20 * u) {
        const was = me.phase;
        me.phase += (abs(body.vx) * dt) / (92 * u);
        if (body.grounded && Math.floor(was * 2 - 0.2) !== Math.floor(me.phase * 2 - 0.2)) painter.kick(0.1);
      }
    },
  };
}
