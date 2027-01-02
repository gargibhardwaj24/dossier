// What makes it a game: points, combos and stages, and what there is to see and hear of
// them. The player moves the figure and gives the cues; the page itself gets torn apart
// (tear.js) when something goes wrong, and by the time the last life is gone, for good
// (crash.js).
import { createBugs } from './bugs';
import { MINI, ZONES } from './config';
import { CRASH, createCrash } from './crash';
import { createEffects } from './effects';
import { createLoot, nameOf } from './loot';
import { INK, clamp, createScreen, pick } from './screen';
import { createTear } from './tear';

const STREAK = 3.2; // s to do the next thing before a combo is over
const MOST = 9; // times the points
const NEW = 100; // points for landing on something new,
const BUG = 50; // for a bug,
const BIT = 10; // for a bit,
const HEART = 500; // for a heart too many, and for every life that is left at the end
const SAFE = 1.1; // s nothing can happen to somebody who has just come back
const BEST = 'mini-best';
const { abs, max, min, random, round } = Math;
const pad = (n, size) => String(round(n)).padStart(size, '0');

const stored = () => {
  try {
    return Number(localStorage.getItem(BEST)) || 0;
  } catch {
    return 0;
  }
};
const store = (score) => {
  try {
    localStorage.setItem(BEST, score);
  } catch { /* then it is forgotten */ }
};

/**
 * `figure` is the canvas the figure is drawn on, `gentle` means hold still. `expire` is
 * called when nobody wants to go on after the game is over.
 */
export function createArcade(canvas, { me, world: w, player, sound, figure, gentle, expire }) {
  const screen = createScreen(canvas);
  const { rect, text, view } = screen;
  const root = canvas.parentElement;
  const tear = createTear(canvas);
  const effects = createEffects(screen, me, w, { figure, gentle });
  const crash = createCrash(screen, tear, { gentle, sound, expire });
  const loot = createLoot(screen, me, w, { gentle, found });
  const bugs = createBugs(screen, me, w, { gentle, fixed, bumped });

  let on = false;
  let leaving = false; // only what is left of a glitch
  let score = 0;
  let shown = 0; // the same on its way up
  let best = stored();
  let combo = 1;
  let streak = 0;
  let safe = 0;
  let zone = -1;
  let visited = new Set(); // what it has landed on,
  let zones = new Set(); // and where it has been
  let wins = null; // how it went, once it has got to the end
  let jolts = []; // short glitches

  const playing = () => crash.mode === 'off' && player.phase === 'play';
  const jolt = (secs, power, split, t = 0) => !gentle && jolts.push({ secs, power, split, t });
  const buttons = (y) => y !== null && root.style.setProperty('--buttons', `${round(y)}px`);
  const above = () => me.y - 132 * w.u; // its head

  function begin() {
    score = shown = streak = 0;
    combo = 1;
    zone = -1;
    visited = new Set();
    zones = new Set();
    wins = null;
    effects.clear();
    loot.clear();
    loot.lay();
    bugs.clear();
    bugs.lay();
  }

  // ---------- points ----------
  function gain(points, x, y, { say = '', color, size } = {}) {
    score += points;
    effects.pop(`${say}+${points}`, x, y, { color, size });
  }
  /** One thing after the other, without a break, counts more and more. */
  function chain() {
    combo = streak > 0 ? min(MOST, combo + 1) : 1;
    streak = STREAK;
  }
  function found(kind, x, y) {
    if (kind === 'heart') {
      sound.play('heart');
      effects.spray(x, y, 18, 240, [INK.red, INK.cream]);
      if (player.heal()) effects.pop('1UP', x, y, { size: 3, color: INK.red });
      else gain(HEART, x, y, { color: INK.red, size: 3 });
      return;
    }
    if (streak > 0) streak = STREAK;
    sound.play('bit');
    gain(BIT * combo, x, y - 14, { color: INK.cyan });
    effects.spray(x, y, 9, 150, [INK.cyan, INK.cream]);
  }
  function fixed(x, y) {
    chain();
    sound.play('fix');
    gain(BUG * combo, x, y - 20, { say: 'BUG FIXED ', color: INK.cyan });
    effects.spray(x, y, 20, 260, [INK.red, INK.red, INK.cyan, INK.dark]);
    player.bounce();
  }
  function bumped(x, way) {
    combo = 1;
    streak = 0;
    safe = SAFE;
    sound.play('bump');
    jolt(0.24, 0.45, 9);
    effects.spray(me.x, me.y - 30, 12, 260, [INK.red, INK.cream]);
    player.shove(x, way);
  }

  /** What the player has to say: a name, and whatever goes with it. */
  const cues = {
    go() {
      effects.announce('GO!', { secs: 0.5, now: true, color: INK.cyan });
      sound.play('go');
    },
    jump: () => sound.play('jump'),
    back: () => (safe = SAFE),
    land(s) {
      const id = nameOf(s);
      if (visited.has(id)) return;
      visited.add(id);
      chain();
      sound.play('land', combo);
      gain(NEW * combo, me.x, above());
      effects.spray(me.x, me.y, 8 + combo * 2, 130 + combo * 20, combo > 2 ? [INK.cyan, INK.red, INK.cream] : [INK.cream]);
    },
    lose(lives) {
      combo = 1;
      streak = 0;
      const x = clamp(me.x, 30, view.w - 30);
      effects.strike(x);
      effects.spray(x, view.h - 6, 26, 620, [INK.cyan, INK.red, INK.cream]);
      if (!lives) {
        effects.hush();
        crash.start();
        root.dataset.crash = '';
        return;
      }
      sound.play('lose');
      jolt(0.5, 0.75, 13);
      if (lives === 1) effects.announce('LAST LIFE!', { color: INK.red, secs: 1.3, now: true });
    },
    over() {
      const record = score > best;
      if (record) store((best = score));
      jolts = [];
      buttons(crash.over({ score, best, record, bits: [loot.got, loot.total], bugs: [bugs.fixed, bugs.total] }));
    },
    again() {
      begin();
      crash.open();
      sound.play('start');
      jolt(0.45, 0.5, 12, -0.2);
      effects.announce('READY!', { secs: 1.1, now: true });
    },
    finish(lives) {
      score += lives * HEART;
      const share = ({ got, fixed: done, total }) => (total ? (got ?? done) / total : 1);
      const mark = 50 * share(loot) + 20 * share(bugs) + (30 * lives) / MINI.lives;
      wins = { t: 0, rank: mark >= 90 ? 'S' : mark >= 70 ? 'A' : mark >= 50 ? 'B' : 'C', record: score > best };
      if (wins.record) store((best = score));
      sound.play('finish');
      jolt(0.35, 0.3, 9);
    },
  };

  // ---------- drawing ----------
  function drawHud(dt) {
    const side = view.slim ? 16 : 28;
    const top = view.slim ? 66 : 78;
    const size = w.px;
    const line = { size, edge: INK.dark };
    const second = top + 14 * size;
    shown = abs(score - shown) < 2 ? score : shown + (score - shown) * min(1, dt * 12);
    const broken = crash.mode === 'crash';
    const digits = broken ? Array.from({ length: 6 }, () => pick('0123456789?!×/')).join('') : pad(shown, 6);
    text('SCORE', side, top, { ...line, color: INK.cyan });
    text(digits, side, second, line);
    if (combo > 1 && streak > 0) {
      const x = side + screen.wide('000000', size) + 7 * size;
      const wide = screen.wide('×0', size);
      const y = second + 12 * size;
      text(`×${combo}`, x, second, { ...line, color: INK.red });
      rect(x - size, y - size, wide + 2 * size, size * 4, INK.dark);
      rect(x, y, wide * (streak / STREAK), size * 2, INK.red);
    }
    const right = view.w - side;
    text('BITS', right, top, { ...line, align: 1, color: INK.cyan });
    text(`${pad(loot.got, 2)}/${loot.total}`, right, second, { ...line, align: 1 });
  }

  /** How it went, for a few seconds. */
  function drawWins(dt) {
    if (!wins) return;
    wins.t += dt;
    const { t, rank, record } = wins;
    if (t > 7) {
      wins = null;
      return;
    }
    const size = screen.fit(view.slim ? 3 : 6);
    const y = view.h * (view.slim ? 0.2 : 0.17);
    const loose = gentle ? 0 : max(clamp(1 - t / 0.35), clamp((t - 6.8) / 0.2));
    const slip = loose ? () => round((random() - 0.5) * 40 * loose) : null;
    text('YOU MADE IT!', view.w / 2, y, { size, align: 0.5, edge: INK.dark, slip, apart: loose ? 2 : 0 });
    if (t < 0.5 || loose) return;
    text(`RANK ${rank}`, view.w / 2, y + 13 * size, { size, align: 0.5, color: INK.cyan, edge: INK.dark });
    if (t > 0.9) text(record ? 'NEW RECORD!' : `BEST ${pad(best, 6)}`, view.w / 2, y + 26 * size, { size: w.px, align: 0.5, color: record ? INK.red : INK.cream, edge: INK.dark });
  }

  function glitch(dt) {
    let power = 0;
    let split = 0;
    for (const j of jolts) {
      j.t += dt;
      const k = j.t < 0 ? 0 : (1 - clamp(j.t / j.secs)) ** 1.4;
      power = max(power, j.power * k);
      split = max(split, j.split * k);
    }
    jolts = jolts.filter((j) => j.t < j.secs);
    tear.step(dt, power < 0.05 ? 0 : power, split < 1 ? 0 : split);
  }

  /** Somewhere it hasn't been yet? */
  function enter() {
    const next = me.state === 'ground' ? me.surf?.spec.zone : undefined;
    if (next === undefined || next === zone) return;
    zone = next;
    if (zones.has(zone)) return;
    zones.add(zone);
    effects.announce(ZONES[zone], { small: `STAGE ${zone + 1}` });
    sound.play('stage');
  }

  return {
    bugs,
    loot,
    get score() {
      return score;
    },
    /** s from the last fall to the game over screen. */
    crash: gentle ? 0.6 : CRASH,
    cue: (what, ...data) => on && cues[what]?.(...data),

    start() {
      on = true;
      leaving = false;
      canvas.style.display = 'block';
      screen.resize(w.px);
      crash.off();
      delete root.dataset.crash;
      begin();
      sound.play('start');
      jolt(0.55, 0.55, 14);
      effects.announce('READY!', { secs: 0.9, now: true });
    },
    stop() {
      if (!on) return;
      leaving = true;
      if (crash.mode === 'off') jolt(0.28, 0.5, 9);
      else {
        tear.off();
        crash.open();
        jolt(0.45, 0.4, 10, -0.2);
      }
      if (gentle) this.end();
    },
    end() {
      on = leaving = false;
      jolts = [];
      tear.off();
      crash.off();
      delete root.dataset.crash;
      screen.clear();
      canvas.style.display = 'none';
    },

    /** Everything on the page was measured again. */
    refresh() {
      if (!on) return;
      screen.resize(w.px);
      loot.lay();
      bugs.lay();
      buttons(crash.arrange());
    },
    /** Something else is on the screen now. */
    hush: () => tear.off(),

    frame(dt) {
      if (!on) return;
      streak -= dt;
      safe -= dt;
      screen.clear();
      if (leaving && crash.mode === 'off' && !jolts.length) {
        this.end();
        return;
      }
      if (!leaving && crash.mode !== 'over') {
        screen.scan();
        const live = playing();
        if (live) enter();
        loot.draw(dt, live);
        bugs.draw(dt, live, safe > 0);
        effects.draw(dt, playing() && (me.state === 'leap' || me.state === 'fall') && abs(w.body.vy) > 240 * w.u);
        drawHud(dt);
        drawWins(dt);
      }
      if (crash.mode === 'off' || crash.mode === 'open') glitch(dt);
      crash.draw(dt);
      if (crash.mode === 'off') delete root.dataset.crash;
    },
    dispose() {
      tear.dispose();
    },
  };
}
