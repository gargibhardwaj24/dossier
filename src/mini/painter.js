// Draws the figure: picks the pose for what the body is doing, lets hair, scarf and
// bobble hang from it, and puts the few pixels on a small canvas that follows along.
import Raster from './raster';
import { hairdo } from './strands';
import { FRAME, anchors, drawFigure } from './figure';
import * as P from './poses';
import { snow } from '../winter/ground';

// how often the drawing changes; the position does so every frame
const BUSY = 1 / 24;
const CALM = 1 / 12;
const RUN = 245;
const RED = 0xff5a3dff; // (backwards: alpha, blue, green, red)
const CYAN = 0xfffff127;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);

export function createPainter(canvas, me, w) {
  const ctx = canvas.getContext('2d');
  canvas.width = FRAME.w;
  canvas.height = FRAME.h;
  const raster = new Raster(FRAME.w, FRAME.h, FRAME.ox, FRAME.oy);
  const image = ctx.createImageData(FRAME.w, FRAME.h);
  const pixels = new Uint32Array(image.data.buffer);

  const strands = hairdo();
  const names = Object.keys(strands);
  const hang = Object.fromEntries(names.map((k) => [k, Array.from({ length: strands[k].n }, () => ({ x: 0, y: 0 }))]));
  const dust = []; // specks of snow and breath, in art px on the screen

  let pose = P.stand(0);
  let kind = 'stand'; // what it is doing, to notice changes
  let from = pose; // and glide from one to the next
  let glide = 1;
  let glideFor = 0.1;
  let since = 1;
  let fallen = 0;
  let blink = 2;
  let breath = 1.5;
  let loose = 0; // 1: all its pixels are in the wrong place, 0: nothing wrong
  let looseFor = 1;

  /** Rows of it slip sideways or are missing, with a red and a cyan shadow. */
  function jumble(amount) {
    const { w: wide, h } = FRAME;
    const was = pixels.slice();
    let by = 0;
    for (let y = 0; y < h; y++) {
      if (y % 2 === 0 || Math.random() < 0.3) by = Math.round((Math.random() - 0.5) * 44 * amount ** 1.4);
      const gone = Math.random() < amount * 0.55;
      const off = Math.round(1 + amount * 5);
      for (let x = 0; x < wide; x++) {
        const at = (dx) => (x - dx >= 0 && x - dx < wide ? was[y * wide + x - dx] : 0);
        pixels[y * wide + x] = gone ? 0 : at(by) || (at(by - off) && RED) || (at(by + off) && CYAN);
      }
    }
  }

  function posture(dt) {
    const { body, u, time, speed } = w;
    const pace = Math.abs(body.vx) / (RUN * u);
    // jumping, or flung up by the page
    const aloft = me.state === 'leap' || me.state === 'fall' || (me.state === 'ground' && body.air > 0.12);
    fallen = aloft && body.vy > 850 * u ? fallen + dt : 0;
    let p;
    let now = aloft ? 'leap' : me.state;
    if (w.reduced) p = P.stand(0);
    else if (me.state === 'float') p = speed < -200 ? P.air(-1) : P.dive(time);
    else if (aloft) p = fallen > 0.16 ? P.dive(time) : P.air(clamp(body.vy / (560 * u), -1, 1));
    else {
      const calm = me.actT > 0.35 && me.goal === null;
      if (pace > 0.14) {
        now = 'run';
        p = P.run(me.phase, Math.min(1, pace));
      } else if (me.state === 'windup' || !calm) {
        now = 'look';
        p = P.look(time);
      } else {
        now = me.act;
        p = (P[now] ?? P.stand)(time);
      }
      p = P.blend(p, P.crouch(1, me.state === 'windup' ? 1 : 0), clamp(me.legs, 0, 1));
    }
    if (now !== kind) {
      from = pose;
      glide = 0;
      glideFor = now === 'sit' || kind === 'sit' ? 0.28 : 0.1;
      kind = now;
    }
    glide += dt;
    if (glide < glideFor) p = P.blend(from, p, glide / glideFor);
    blink -= dt;
    if (blink < 0) blink = rand(1.8, 4.6);
    if (blink < 0.11 && !p.eyes) p.eyes = 'shut';
    return p;
  }

  function exhale(A) {
    const { px } = w;
    const x = me.x / px + me.dir * (A.face.x + (pose.front ? 5 : 3));
    for (let i = 0; i < 5; i++) {
      dust.push({ x: x + rand(-1, 2), y: me.y / px + A.face.y + 6, vx: me.dir * rand(3, 9), vy: -rand(2, 7), life: rand(0.5, 1.1), size: i < 2 ? 2 : 1, breath: true });
    }
  }

  /** Boots sink in: whatever is below the snow line stays hidden. */
  function bury() {
    const part = me.surf.partAt(me.x);
    const standing = me.state === 'ground' || me.state === 'windup';
    if (!standing || me.act === 'sit' || !w.body.grounded || !(part.snowAt?.(me.x) > 1)) return;
    for (let c = -13; c <= 13; c++) {
      const row = Math.ceil((part.snowLine(me.x + me.dir * (c + 0.5) * w.px) - me.y) / w.px);
      if (row > -7 && row < 6) raster.cut(c, row);
    }
  }

  return {
    show(on) {
      canvas.classList.toggle('is-on', on);
    },
    /** Comes together out of a mess of pixels: somebody has just got another life. */
    scramble(secs) {
      loose = looseFor = secs;
      since = 1;
    },
    resize() {
      canvas.style.width = `${FRAME.w * w.px}px`;
      canvas.style.height = `${FRAME.h * w.px}px`;
    },

    /** Boots push off or come down: snow sprays, or a little dust. */
    kick(force) {
      const { px, u } = w;
      const part = me.surf?.partAt(me.x);
      if (snow.press && part?.snowAt?.(me.x) > 2) {
        snow.press(part.ledge, me.x + part.slide, 9 * u, clamp(force * 0.75, 0.08, 0.6), force);
        return;
      }
      if (part?.spec.sel === 'air') return;
      for (let i = Math.round(2 + force * 7); i > 0; i--) {
        const side = i % 2 ? 1 : -1;
        dust.push({ x: me.x / px, y: me.y / px - 1, vx: side * rand(8, 46) * (0.4 + force), vy: -rand(4, 34) * (0.4 + force), life: rand(0.2, 0.5), size: force > 0.4 && i < 4 ? 2 : 1 });
      }
    },

    draw(dt) {
      const { px, time } = w;
      // hair and scarf feel the page rushing by as well as the figure's own speed
      const flying = me.state === 'float';
      const wx = me.x / px;
      const wy = (me.y + w.scroll * (flying ? 0.7 : 0.35)) / px;
      const A = anchors(pose);
      const gust = { x: w.reduced ? 0 : Math.sin(time * 1.7) * 26 + Math.sin(time * 4.3) * 14, y: flying ? -1500 + Math.sin(time * 9) * 500 : 0 };
      const skull = { x: wx + me.dir * A.skull.x, y: wy + A.skull.y, r: A.skull.r };
      for (const k of names) {
        const s = strands[k];
        s.step(dt, wx + me.dir * A[k].x, wy + A[k].y + (k === 'bob' ? 3 : 0), me.dir, gust, 900, skull);
        for (let i = 0; i < s.n; i++) {
          hang[k][i].x = me.dir * (s.x[i] - wx);
          hang[k][i].y = s.y[i] - wy;
        }
      }

      since += dt;
      const idle = me.state === 'ground' && Math.abs(w.body.vx) < 20 && me.legs < 0.06 && me.act !== 'wave' && me.act !== 'chilly';
      const rate = idle && glide > glideFor && loose <= 0 ? CALM : BUSY;
      if (since >= rate) {
        pose = posture(since);
        since %= rate;
        // what hangs from the head and neck moves along with them at once
        const B = anchors(pose);
        for (const k of names) {
          const dx = B[k].x - A[k].x;
          const dy = B[k].y - A[k].y;
          if (Math.abs(dx) + Math.abs(dy) < 1.5) continue;
          strands[k].shift(me.dir * dx, dy);
          for (const p of hang[k]) {
            p.x += dx;
            p.y += dy;
          }
        }
        const bob = { x: hang.bob[1].x, y: Math.min(hang.bob[1].y, B.bob.y + 1.5) }; // never swallowed by the hat
        drawFigure(raster, w.look, pose, { ...hang, bob });
        bury();
        const { air } = w.look.palette.id;
        for (const d of dust) {
          const x = me.dir * (d.x - me.x / px);
          const y = d.y - me.y / px;
          const tone = d.breath && d.life < 0.5 ? 2 : 3;
          for (let i = 0; i < d.size; i++) for (let j = 0; j < d.size; j++) raster[d.breath ? 'under' : 'dot'](x + i, y + j, air, tone);
        }
        raster.paint(pixels, w.look.palette, me.dir < 0);
        if (loose > 0) jumble(loose / looseFor);
        ctx.putImageData(image, 0, 0);
      }

      for (let i = dust.length - 1; i >= 0; i--) {
        const d = dust[i];
        d.life -= dt;
        if (!d.breath) d.vy += 120 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        if (d.life <= 0) dust.splice(i, 1);
      }
      breath -= dt;
      if (breath < 0 && me.state === 'ground' && !w.reduced) {
        breath = rand(2.6, 4.2);
        exhale(A);
      }

      loose -= dt;

      const dpr = window.devicePixelRatio || 1;
      const X = Math.round((me.x - FRAME.ox * px) * dpr) / dpr;
      const Y = Math.round((me.y - FRAME.oy * px) * dpr) / dpr;
      canvas.style.transform = `translate3d(${X}px, ${Y}px, 0)`;
    },
  };
}
