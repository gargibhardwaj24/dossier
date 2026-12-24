import * as THREE from 'three';
import { LUMP_FRAGMENT, LUMP_VERTEX } from './particles';
import { TO_CLIP } from './glsl';
import { OVERLAYS, WINTER } from './config';

// Press on any settled snow and drag: the cursor scoops a groove out of it and
// the snow packs into a ball that grows as it rolls. Let go and it flies with
// the speed of your hand, then rolls to rest on a ledge, or bursts if it hits
// hard. Balls at rest can be picked up again.

const GRAVITY = 2100;
const BREAK_SPEED = 780;
const POOL = 9;
const MIN_R = 5;

export default class Snowballs {
  constructor(scene, shared, env, hint) {
    this.env = env;
    this.hint = hint;
    this.balls = [];
    this.held = null;
    this.trail = [];
    this.travel = 0;
    this.swallowClick = false;

    this.group = new THREE.Group();
    scene.add(this.group);
    this.sphere = new THREE.IcosahedronGeometry(1, 12);
    this.quad = new THREE.PlaneGeometry(2, 2);
    this.shared = shared;
    this.pool = Array.from({ length: POOL }, () => this.makeSkin());
    this.axis = new THREE.Vector3();
    this.turn = new THREE.Quaternion();

    const on = (type, fn, opts) => {
      window.addEventListener(type, fn, opts);
      return () => window.removeEventListener(type, fn, opts);
    };
    this.off = [
      on('pointerdown', (e) => e.pointerType !== 'touch' && this.press(e), true),
      on('pointerup', (e) => e.pointerType !== 'touch' && this.release(), true),
      on('pointercancel', () => this.release(), true),
      on('blur', () => this.release()),
      // Without these the drag would select text or pick up a link.
      on('mousedown', (e) => this.held && e.preventDefault(), true),
      on('dragstart', (e) => this.held && e.preventDefault(), true),
      // Rolling a ball across a link shouldn't also follow the link.
      on('click', (e) => {
        if (!this.swallowClick) return;
        this.swallowClick = false;
        e.preventDefault();
        e.stopPropagation();
      }, true),
      // Touch: only take the gesture over when it starts on snow.
      on('touchstart', (e) => {
        if (e.touches.length !== 1) return;
        const t = e.touches[0];
        env.pointer.set(t.clientX, t.clientY, true);
        if (this.press({ button: 0, clientX: t.clientX, clientY: t.clientY, target: e.target })) e.preventDefault();
      }, { capture: true, passive: false }),
      on('touchmove', (e) => {
        if (!this.held) return;
        e.preventDefault();
        env.pointer.set(e.touches[0].clientX, e.touches[0].clientY);
      }, { capture: true, passive: false }),
      on('touchend', () => this.release(), true),
      on('touchcancel', () => this.release(), true),
    ];
  }

  makeSkin() {
    const ball = new THREE.Mesh(
      this.sphere,
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        transparent: true,
        uniforms: {
          ...this.shared,
          uRough: { value: 0.2 },
          uAlpha: { value: 1 },
          uBall: { value: new THREE.Vector4() },
          uQuat: { value: new THREE.Vector4() },
          uSquash: { value: 1 },
        },
        vertexShader: `uniform vec4 uBall; uniform vec4 uQuat; uniform float uSquash; ${LUMP_VERTEX}
          void main() { lump(uBall, uQuat, uBall.w, uSquash); }`,
        fragmentShader: LUMP_FRAGMENT,
      })
    );
    const shadow = new THREE.Mesh(
      this.quad,
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: { uRes: this.shared.uRes, uSpot: { value: new THREE.Vector4() } },
        vertexShader: `uniform vec4 uSpot; ${TO_CLIP}
          out vec2 vQ;
          void main() { vQ = position.xy; gl_Position = toClip(uSpot.xy + position.xy * uSpot.z, 0.0); }`,
        fragmentShader: `in vec2 vQ; uniform vec4 uSpot; out vec4 outColor;
          void main() { float d = 1.0 - smoothstep(0.35, 1.0, length(vQ)); outColor = vec4(0.05, 0.03, 0.10, d * uSpot.w); }`,
      })
    );
    ball.frustumCulled = shadow.frustumCulled = false;
    ball.visible = shadow.visible = false;
    shadow.renderOrder = 4;
    ball.renderOrder = 5;
    this.group.add(shadow, ball);
    return { ball, shadow, used: false };
  }

  create(x, y, r) {
    let skin = this.pool.find((s) => !s.used);
    if (!skin) {
      const oldest = this.balls.find((b) => b !== this.held);
      if (!oldest) return null;
      this.crumble(oldest, 0.3);
      skin = oldest.skin;
    }
    skin.used = true;
    const b = {
      skin, x, y, r, vx: 0, vy: 0, q: new THREE.Quaternion().random(),
      seed: Math.random() * 40, ledge: null, idle: 0, fresh: 0,
    };
    this.balls.push(b);
    return b;
  }

  remove(b) {
    b.skin.used = false;
    b.skin.ball.visible = b.skin.shadow.visible = false;
    const i = this.balls.indexOf(b);
    if (i >= 0) this.balls.splice(i, 1);
  }

  /** Snow deep enough to grab at this point? */
  snowAt(x, y, pad = 7) {
    for (const L of this.env.ledges) {
      if (L.alpha < 0.35) continue;
      const c = L.column(x);
      for (const i of [c, c - 3, c + 3]) {
        if (c < 0 || !L.solid(i) || L.view[i] < 1.6) continue;
        if (y > L.snowY(i) - pad && y < L.baseY(i) + L.view[i] * 0.4 + pad) return L;
      }
    }
    return null;
  }

  ballAt(x, y) {
    return this.balls.find((b) => Math.hypot(b.x - x, b.y - y) < b.r + 8);
  }

  press(e) {
    this.swallowClick = false;
    if (e.button !== 0 || e.target.closest?.(OVERLAYS)) return false;
    const { clientX: x, clientY: y } = e;
    let b = this.ballAt(x, y);
    if (!b) {
      if (!this.snowAt(x, y)) return false;
      b = this.create(x, y, MIN_R);
      if (!b) return false;
      b.fresh = 1;
    }
    b.ledge = null;
    this.held = b;
    this.travel = 0;
    this.trail.length = 0;
    document.documentElement.classList.add('is-rolling-snow');
    return true;
  }

  release() {
    const b = this.held;
    if (!b) return;
    this.held = null;
    document.documentElement.classList.remove('is-rolling-snow');
    // a plain click on a snowy link is still just a click
    if (this.travel < 7) {
      if (b.fresh) this.remove(b);
      return;
    }
    this.swallowClick = true;
    setTimeout(() => (this.swallowClick = false), 60);
    const now = performance.now();
    const recent = this.trail.filter((p) => now - p.t < 90);
    const a = recent[0];
    const z = recent[recent.length - 1];
    if (a && z && z.t > a.t) {
      const k = 1000 / (z.t - a.t);
      const vx = (z.x - a.x) * k;
      const vy = (z.y - a.y) * k;
      const s = Math.min(1, 2400 / (Math.hypot(vx, vy) || 1));
      b.vx = vx * s;
      b.vy = vy * s;
    }
    b.fresh = 0;
    this.hint.done();
  }

  roll(b, dx, dy) {
    const d = Math.hypot(dx, dy);
    if (d < 0.01) return;
    this.axis.set(dy / d, dx / d, 0);
    if (b.ledge) this.axis.set(0, 0, dx > 0 ? -1 : 1);
    b.q.premultiply(this.turn.setFromAxisAngle(this.axis, d / Math.max(4, b.r)));
  }

  gather(b, area) {
    if (area <= 0) return;
    b.r = Math.min(WINTER.ballMax, Math.sqrt(b.r * b.r + (area * 1.1) / Math.PI));
  }

  /** Burst apart; most of the snow lands back on nearby ledges. */
  crumble(b, force = 1) {
    const { clumps, powder } = this.env;
    const n = Math.round(6 + b.r * 0.5);
    clumps.burst(b.x, b.y, n, 180 + 260 * force, b.r * 0.34);
    powder.puff(b.x, b.y, Math.round(14 + b.r), 120 + 160 * force);
    window.dispatchEvent(new CustomEvent('winter:thud', { detail: { x: b.x, y: b.y, power: force * b.r } }));
    this.remove(b);
  }

  update(dt) {
    const { pointer, ledges, powder, clumps, scrollDy } = this.env;

    if (this.held) this.drag(this.held, dt);
    else if (pointer.moved > 1.5 && pointer.type !== 'touch') {
      const dir = Math.sign(pointer.dx) || 1;
      for (const L of ledges) {
        const m = L.brush(pointer.x, pointer.y, 7, dir, Math.min(0.4, pointer.moved * 0.02));
        if (m > 6 && Math.random() < 0.5) powder.puff(pointer.x, pointer.y, 1, 50);
      }
    }

    for (const b of [...this.balls]) {
      if (b === this.held) continue;
      const steps = Math.min(8, Math.max(1, Math.ceil((Math.hypot(b.vx, b.vy) * dt) / (b.r * 0.6))));
      // carried along by scrolling, or by the ledge it rests on
      if (b.ledge?.visible) {
        b.x += b.ledge.moveX;
        b.y += b.ledge.moveY;
      } else b.y -= scrollDy;
      let alive = true;
      for (let s = 0; s < steps && alive; s++) alive = this.step(b, dt / steps, ledges, clumps);
      if (!alive) continue;
      if (b.y > this.env.h * 1.6 || b.y < -this.env.h * 1.6 || b.x < -200 || b.x > this.env.w + 200) this.remove(b);
      else if (b.ledge && (!b.ledge.visible || b.ledge.alpha < 0.05)) this.remove(b);
    }
    this.collide();
    for (const b of this.balls) this.paint(b);
  }

  drag(b, dt) {
    const { pointer, ledges, powder, clumps } = this.env;
    const k = 1 - Math.exp(-dt * 34);
    const dx = (pointer.x - b.x) * k;
    const dy = (pointer.y - b.y) * k;
    const d = Math.hypot(dx, dy);
    this.travel += d;
    // sweep in small steps so fast drags leave a clean groove
    const steps = Math.max(1, Math.ceil(d / 5));
    for (let s = 0; s < steps; s++) {
      b.x += dx / steps;
      b.y += dy / steps;
      if (this.travel < 4) continue;
      const reach = Math.max(9, b.r + 1.5);
      for (const L of ledges) {
        const area = L.carve(b.x, b.y, reach);
        if (area > 2) {
          this.gather(b, area);
          if (Math.random() < 0.2) powder.puff(b.x, b.y + b.r * 0.6, 2, 60);
          if (Math.random() < 0.04) clumps.burst(b.x, b.y + b.r * 0.5, 1, 160, 3);
        }
      }
    }
    this.roll(b, dx, dy);
    this.trail.push({ x: pointer.x, y: pointer.y, t: performance.now() });
    if (this.trail.length > 24) this.trail.shift();
  }

  step(b, dt, ledges) {
    b.vy += GRAVITY * dt;
    const dx = b.vx * dt;
    b.x += dx;
    b.y += b.vy * dt;

    // deepest contact with any ledge below the ball's centre
    let best = null;
    let depth = 0;
    for (const L of ledges) {
      if (L.alpha < 0.2) continue;
      const step = L.dx * L.sx;
      const from = Math.max(0, Math.floor((b.x - b.r - L.left - L.x0 * L.sx) / step));
      const to = Math.min(L.n - 1, Math.ceil((b.x + b.r - L.left - L.x0 * L.sx) / step));
      for (let i = from; i <= to; i += 2) {
        if (!L.solid(i)) continue;
        const ox = L.xAt(i) - b.x;
        const sy = L.snowY(i) + Math.min(3, L.view[i] * 0.3); // sinks in slightly
        const oy = sy - b.y;
        const dist = Math.hypot(ox, oy);
        // only from above: balls pass in front of the letters otherwise
        if (dist < b.r && oy > 0 && b.r - dist > depth && oy > b.r * 0.35) {
          depth = b.r - dist;
          best = { L, i, nx: -ox / dist, ny: -oy / dist };
        }
      }
    }
    if (!best) {
      if (b.ledge && ++b.air > 6) b.ledge = null;
      this.roll(b, dx * 0.6, 0);
      return true;
    }
    b.air = 0;
    const { L, nx, ny } = best;
    const into = b.vx * nx + b.vy * ny;
    if (-into > BREAK_SPEED) {
      L.deposit(b.x, b.r * b.r * 1.3, b.r * 1.5);
      this.crumble(b, Math.min(1.6, -into / 1400));
      return false;
    }
    b.x += nx * depth;
    b.y += ny * depth;
    if (into < 0) {
      const bounce = -into > 160 ? 1.22 : 1;
      b.vx -= into * nx * bounce;
      b.vy -= into * ny * bounce;
      if (-into > 200) this.env.powder.puff(b.x, b.y + b.r, 6, 90);
    }
    b.ledge = L;
    // rolling through settled snow picks more of it up
    const speed = Math.abs(b.vx);
    if (speed > 40) this.gather(b, L.carve(b.x, b.y - 1, b.r + 1) * 0.6);
    b.vx *= Math.exp(-dt * (speed < 26 ? 9 : 1.5));
    this.roll(b, b.vx * dt, 0);
    return true;
  }

  collide() {
    for (let i = 0; i < this.balls.length; i++) {
      for (let j = i + 1; j < this.balls.length; j++) {
        const a = this.balls[i];
        const b = this.balls[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 1;
        const over = a.r + b.r - d;
        if (over <= 0) continue;
        const nx = dx / d;
        const ny = dy / d;
        const ma = a === this.held ? 0 : b === this.held ? 1 : b.r ** 2 / (a.r ** 2 + b.r ** 2);
        a.x -= nx * over * ma;
        a.y -= ny * over * ma;
        b.x += nx * over * (1 - ma);
        b.y += ny * over * (1 - ma);
        const v = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (v < 0) {
          a.vx += v * nx * ma * 1.2;
          a.vy += v * ny * ma * 1.2;
          b.vx -= v * nx * (1 - ma) * 1.2;
          b.vy -= v * ny * (1 - ma) * 1.2;
        }
      }
    }
  }

  paint(b) {
    const { ball, shadow } = b.skin;
    const show = !(b === this.held && b.fresh && this.travel < 4);
    ball.visible = shadow.visible = show;
    const u = ball.material.uniforms;
    const alpha = b.ledge ? b.ledge.alpha : 1;
    u.uBall.value.set(b.x, b.y, b.r, b.seed);
    u.uQuat.value.set(b.q.x, b.q.y, b.q.z, b.q.w);
    u.uAlpha.value = alpha;
    const lift = b === this.held ? 0.42 : 0.2;
    shadow.material.uniforms.uSpot.value.set(
      b.x + b.r * lift, b.y + b.r * (lift + 0.12), b.r * 1.3, 0.42 * alpha
    );
  }

  dispose() {
    this.off.forEach((fn) => fn());
    document.documentElement.classList.remove('is-rolling-snow', 'is-over-snow');
    for (const { ball, shadow } of this.pool) {
      ball.material.dispose();
      shadow.material.dispose();
    }
    this.sphere.dispose();
    this.quad.dispose();
    this.group.removeFromParent();
  }
}
