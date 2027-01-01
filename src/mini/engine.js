// Ties the figure together: reads the page's movement, lets the brain decide, the
// body move and the painter draw, once per frame.
import Body from './body';
import Stage from './stage';
import { createBrain } from './brain';
import { createPainter } from './painter';
import { MINI } from './config';
import { lookFor } from './wardrobe';
import { snow } from '../winter/ground';

const ART_TALL = 58; // boots to bobble, in art pixels

/** Today's look, unless the settings or the address ask for another. */
function today() {
  const asked = new URLSearchParams(window.location.search).get('day');
  return asked !== null && asked !== '' && Number.isInteger(+asked) ? +asked : (MINI.day ?? new Date().getDay());
}

export function createMini({ canvas, reduced = false }) {
  const stage = new Stage();
  // everything the parts share; u is the scale of the figure (1 = 116 px tall)
  const world = {
    stage, body: null, look: lookFor(today()), reduced,
    px: 2, u: 1, time: 0, dt: 0, scroll: window.scrollY,
    speed: 0, // of the page, px/s, smoothed; + is scrolling down
    ahead: 0, // how much further the page is about to scroll
    coming: 0, // the same, guessing that whoever scrolls will go on for a bit
    moved: 0, // how far it scrolled since the last frame
    travel: () => 0, // (t) how far it will have scrolled in t seconds
    pointer: { x: -999, y: -999, seen: -9 },
  };
  const me = {
    x: -200, y: 0, dir: 1,
    state: 'away', // away · ground · windup · leap · fall · float
    t: 0, // seconds in this state
    surf: null, before: null,
    plan: null, // where a jump is going: { surf, x } with x measured from surf.fx
    goal: null, // where a run is going, same measure
    next: null, // the jump to make at the end of that run
    carry: null, // the run to go on with after a small hop, measured from surf.fx
    act: 'stand', actT: 0, rest: 0.6, // what it does while it stays put
    phase: 0, felt: Infinity, charge: 0.1,
    legs: 0, legsV: 0, // how far the knees are bent: a spring
  };
  const painter = createPainter(canvas, me, world);
  const brain = createBrain(me, world, painter);

  let drift = 0; // the pace of the last second
  let paused = 9; // seconds since the page last moved
  function scrolling(dt) {
    const now = window.scrollY;
    const moved = now - world.scroll;
    world.scroll = now;
    world.speed += (moved / dt - world.speed) * Math.min(1, dt * 14);
    const lenis = window.__lenis;
    world.ahead = lenis && lenis.isScrolling === 'smooth' ? lenis.targetScroll - now : world.speed * 0.22;
    drift += (moved / dt - drift) * Math.min(1, dt * 1.6);
    world.coming = world.ahead + drift * 0.4;
    world.moved = moved;
    paused = Math.abs(moved) > 1 ? 0 : paused + dt;
    return moved;
  }
  world.travel = (t) => {
    if (reduced) return 0; // then it only looks for a place once the page is at rest
    const sure = world.ahead * (1 - Math.exp(-8.7 * t));
    // whoever scrolls steadily will probably go on, short pauses between two flicks
    // of the wheel included
    const steady = Math.max(0.8 * Math.min(1, Math.max(0, 1.4 - paused * 2)), Math.min(1, world.speed / (drift * 0.5 || 1)));
    const likely = drift * t * 0.85 * steady;
    return Math.abs(likely) > Math.abs(sure) && likely * sure >= 0 ? likely : sure;
  };

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const want = window.innerWidth < 640 ? MINI.tallSmall : MINI.tall;
    world.px = Math.max(1, Math.round((want / ART_TALL) * dpr)) / dpr;
    world.u = world.px / 2;
    painter.resize();
    const old = world.body;
    world.body = new Body(world.u);
    if (old) world.body.place(old.x, old.y);
  }

  let raf = 0;
  let last = performance.now();
  let stale = true;
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (document.documentElement.classList.contains('is-sleigh-playing')) return; // out of the game's way
    const dt = Math.max(0.001, Math.min(0.12, (now - last) / 1000));
    last = now;
    world.dt = dt;
    world.time += dt;
    const moved = scrolling(dt);
    if (stale) {
      stale = false;
      stage.view.w = window.innerWidth;
      stage.view.h = window.innerHeight;
      stage.measure();
      stage.track(window.innerWidth, window.innerHeight, 0);
      if (me.surf) brain.refresh();
    } else stage.track(window.innerWidth, window.innerHeight, moved, dt);
    if (reduced) {
      brain.calm(dt, moved);
      if (me.surf) painter.draw(dt);
      return;
    }
    if (!me.surf) {
      if (world.time > 0.5) brain.enter();
      return;
    }
    if (me.state !== 'away' && Math.abs(moved) > stage.view.h * 0.35) {
      brain.whisk(); // the page leapt away under its feet (a menu link, say)
    } else if (me.state !== 'away') {
      me.x = me.surf.fx + world.body.x;
      me.y = me.surf.fy + world.body.y;
    }
    brain.think(dt, moved);
    brain.move(dt);
    stage.spring(dt, me.state === 'ground' || me.state === 'windup' ? me.surf.partAt(me.x) : null);
    if (me.state !== 'away') painter.draw(dt);
  }

  let settle = 0;
  const remeasure = () => {
    clearTimeout(settle);
    settle = setTimeout(() => (stale = true), 240);
  };
  const onResize = () => {
    resize();
    remeasure();
  };
  const onMove = (e) => {
    if (e.pointerType === 'touch') return;
    world.pointer.x = e.clientX;
    world.pointer.y = e.clientY;
    world.pointer.seen = world.time;
  };
  window.addEventListener('resize', onResize);
  window.addEventListener('load', remeasure);
  window.addEventListener('pointermove', onMove, { passive: true });
  document.fonts?.ready.then(remeasure);
  if (!reduced) snow.onBlast = brain.startle;

  resize();
  raf = requestAnimationFrame(loop);

  if (import.meta.env.DEV) {
    window.__mini = { me, stage, world, brain, painter, wear: (day) => (world.look = lookFor(day)) };
  }
  return {
    dispose() {
      cancelAnimationFrame(raf);
      clearTimeout(settle);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('load', remeasure);
      window.removeEventListener('pointermove', onMove);
      snow.onBlast = null;
      stage.dispose();
    },
  };
}
