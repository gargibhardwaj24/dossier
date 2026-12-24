import SleighGame, { LIVES } from './rules';
import SleighScene from './scene';
import createSound from './sound';

// Runs the game inside its box: clock, keys, touch, pausing and resolution.

const KEYS = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
};
const WAYS = ['up', 'down', 'left', 'right'];
const SHARPNESS = [1.5, 1.25, 1, 0.8];

/**
 * phases: demo (flies itself behind the start card) → playing ⇄ paused → over
 * `pad` is the drawing with the four round buttons, one child for each way.
 * @param {{ canvas: HTMLCanvasElement, box: HTMLElement, pad: SVGElement, reduced: boolean, onPhase: Function, onHud: Function }} options
 */
export function mountSleigh({ canvas, box, pad, reduced, onPhase, onHud }) {
  const scene = new SleighScene(canvas);
  const sound = createSound();
  let game = new SleighGame({ demo: true });
  let phase = 'demo';
  let shown = false; // any of the box on screen
  let raf = 0;
  let last = 0;
  let ended = 0;
  let hud = '';
  let level = 0; // index into SHARPNESS
  let slow = 0;
  const held = new Set();
  const stuck = new Set(); // still pressed from before a crash or pause
  let thumb = {}; // ways held on the round buttons

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    // the track runs above the controls, so they never hide an obstacle
    const [b, r] = [box, pad].map((el) => el.getBoundingClientRect());
    const foot = r.height && r.right <= b.right ? (b.bottom - r.top) / h + 0.02 : 0;
    game.halfW = scene.resize(w, h, Math.min(window.devicePixelRatio || 1, SHARPNESS[level]), Math.max(0.12, Math.min(0.45, foot)));
    if (!raf) draw(0);
  }
  const draw = (dt) => scene.frame(game, dt, { calm: reduced });

  function setPhase(to) {
    phase = to;
    for (const code of held) stuck.add(code);
    held.clear();
    thumb = {};
    applyKeys();
    game.input.aim = null;
    onPhase(to, { score: game.score, distance: game.distance, gifts: game.gifts });
    wake();
  }

  function report() {
    const next = `${game.score}|${game.lives}|${game.gifts}|${game.star > 0 ? 1 : 0}`;
    if (next === hud) return;
    hud = next;
    onHud({ score: game.score, lives: game.lives, gifts: game.gifts, star: game.star > 0 });
  }

  function tick(now) {
    raf = requestAnimationFrame(tick);
    // the demo is wallpaper: half the frames are plenty
    if (phase === 'demo' && now - last < 30) return;
    const gap = now - last;
    last = now;
    const dt = Math.min(0.05, gap / 1000);

    if (phase === 'demo') {
      if (!WAYS.some((way) => thumb[way])) game.autopilot();
      game.lives = LIVES;
      if (game.scroll > 6000) restart();
    }
    if (phase === 'over') {
      ended += dt;
      game.coast(dt);
    } else game.step(dt);
    for (const e of game.events) {
      scene.react(e, game);
      if (phase !== 'demo') sound.play(e.type);
    }
    const over = game.over && phase === 'playing';
    game.events.length = 0;
    if (over) {
      ended = 0;
      sound.music(false);
      setPhase('over');
    }
    report();
    draw(dt);
    if (phase === 'over' && ended > 5) sleep();

    // struggling? soften the picture a little rather than drop frames
    if (phase === 'playing' && gap < 250) {
      slow = Math.max(0, slow + (gap > 24 ? 1 : -0.6));
      if (slow > 50 && level < SHARPNESS.length - 1) {
        slow = 0;
        level++;
        while (level < SHARPNESS.length - 1 && SHARPNESS[level] >= (window.devicePixelRatio || 1)) level++;
        resize();
      }
    }
  }
  function sleep() {
    cancelAnimationFrame(raf);
    raf = 0;
  }
  function wake() {
    const run = shown && !document.hidden && phase !== 'paused' && !(reduced && phase === 'demo');
    if (run && !raf) {
      last = performance.now();
      raf = requestAnimationFrame(tick);
    } else if (!run) sleep();
  }

  function restart() {
    const { halfW } = game;
    game = new SleighGame({ halfW, demo: phase === 'demo' });
    scene.reset();
  }

  // ---------- keys ----------
  function applyKeys() {
    for (const way of WAYS) game.input[way] = !!thumb[way];
    for (const code of held) game.input[KEYS[code]] = true;
    for (const button of pad.children) button.classList.toggle('is-down', game.input[button.dataset.way]);
  }
  function onKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (phase === 'playing') {
      if (KEYS[e.code]) {
        e.preventDefault(); // steer, don't scroll the page
        stuck.delete(e.code);
        held.add(e.code);
        game.input.aim = null;
        applyKeys();
      } else if (e.code === 'Space' && !e.target.closest?.('button')) e.preventDefault();
      else if (e.code === 'KeyP' || e.code === 'Escape') api.pause();
    } else if (stuck.has(e.code) || (phase === 'over' && ended < 1.2 && KEYS[e.code])) {
      e.preventDefault(); // a key held through the crash mustn't scroll the page away
    } else if (phase === 'paused' && e.code === 'KeyP') api.resume();
  }
  function onKeyUp(e) {
    stuck.delete(e.code);
    if (held.delete(e.code)) applyKeys();
  }

  // ---------- touch: drag anywhere, the team follows ----------
  let drag = null;
  function onPointerDown(e) {
    if (phase !== 'playing' || e.pointerType === 'mouse') return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, fromX: game.offset, fromY: game.y };
    canvas.setPointerCapture(e.pointerId);
    game.input.aim = { x: game.offset, y: game.y };
  }
  function onPointerMove(e) {
    if (!drag || e.pointerId !== drag.id || phase !== 'playing') return;
    const k = scene.unit * 1.5;
    game.input.aim = { x: drag.fromX + (e.clientX - drag.x) * k, y: Math.max(0, drag.fromY - (e.clientY - drag.y) * k) };
  }
  function onPointerUp(e) {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    game.input.aim = null;
  }

  // ---------- leaving ----------
  const onBlur = () => api.pause();
  const onFocusOut = (e) => {
    if (e.relatedTarget && !box.contains(e.relatedTarget)) api.pause(); // the menu, a form field
  };
  const onVisibility = () => {
    if (document.hidden) api.pause();
    wake();
  };
  const watcher = new IntersectionObserver(([e]) => {
    shown = e.isIntersecting;
    if (e.intersectionRatio < 0.35) api.pause();
    wake();
  }, { threshold: [0, 0.35] });
  const sizer = new ResizeObserver(resize);

  const api = {
    start() {
      if (phase === 'demo') game.begin();
      else restart();
      sound.music(true);
      setPhase('playing');
    },
    pause() {
      if (phase !== 'playing') return;
      sound.hold(true);
      setPhase('paused');
    },
    resume() {
      if (phase !== 'paused') return;
      sound.hold(false);
      setPhase('playing');
    },
    /** From the round buttons. Before the first Play they already nudge Santa about. */
    steer(ways) {
      if (phase !== 'playing' && phase !== 'demo') return;
      thumb = ways;
      game.input.aim = null;
      applyKeys();
    },
    setSound: (on) => sound.set(on),
    dispose() {
      sleep();
      watcher.disconnect();
      sizer.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      box.removeEventListener('focusout', onFocusOut);
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      sound.dispose();
      scene.dispose();
      if (import.meta.env.DEV) delete window.__sleigh;
    },
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  box.addEventListener('focusout', onFocusOut);
  document.addEventListener('visibilitychange', onVisibility);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  watcher.observe(box);
  sizer.observe(canvas);
  resize();
  if (import.meta.env.DEV) window.__sleigh = { api, scene, get game() { return game; }, get phase() { return phase; }, get level() { return level; } };
  return api;
}
