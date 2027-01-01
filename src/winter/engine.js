import * as THREE from 'three';
import { LEDGES, OVERLAYS, WINTER } from './config';
import Ledge from './Ledge';
import SnowCap from './caps';
import { snow } from './ground';
import { Clumps, Powder, Snowfall } from './particles';
import Snowballs from './Snowballs';
import { profileAlpha, profileBox, profileStretched, profileSvgText, profileText } from './profile';

const PROFILES = {
  text: (el, spec) => profileText(el, spec),
  box: (el) => profileBox(el),
  edge: (el) => profileBox(el, 60), // runs on past both sides of the screen
  alpha: (el) => profileAlpha(el),
};

export function createWinter({ host, hintEl, reduced }) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.autoClear = false;
  renderer.setClearColor(0, 0);
  const canvas = renderer.domElement;
  canvas.className = 'winter-canvas';
  host.prepend(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.Camera(); // shaders work straight in viewport px
  const shared = {
    uRes: { value: new THREE.Vector2(1, 1) },
    uDpr: { value: 1 },
    uTime: { value: 0 },
    uLight: { value: new THREE.Vector3(-0.36, 0.84, 0.4).normalize() },
    uHole: { value: new THREE.Vector4(0, 0, 0, 0) },
  };

  const env = {
    w: 1,
    h: 1,
    scrollDy: 0,
    ledges: [], // on screen this frame
    powder: new Powder(420, shared),
    clumps: new Clumps(150, shared),
    pointer: {
      x: -9999, y: -9999, dx: 0, vx: 0, moved: 0, type: 'mouse', target: null,
      set(x, y, jump) {
        if (jump) {
          this.lastX = x;
          this.lastY = y;
        }
        this.x = x;
        this.y = y;
      },
    },
  };
  const flakes = new Snowfall(WINTER.flakeMax, shared);

  const caps = new THREE.Group();
  scene.add(caps, env.clumps.mesh, env.powder.mesh, flakes.mesh);
  caps.children.forEach((m) => (m.renderOrder = 1));
  env.clumps.mesh.renderOrder = 6;
  env.powder.mesh.renderOrder = 7;
  flakes.mesh.renderOrder = 8;
  flakes.mesh.visible = !reduced;

  // ---------- hint ----------
  const hint = {
    state: reduced ? 'done' : 'idle',
    show(x, y) {
      if (this.state === 'done') return;
      this.state = 'shown';
      hintEl.style.transform = `translate(${x + 18}px, ${y + 22}px)`;
      hintEl.classList.add('is-visible');
    },
    hide() {
      hintEl.classList.remove('is-visible');
    },
    done() {
      this.state = 'done';
      this.hide();
    },
  };
  const balls = reduced ? null : new Snowballs(scene, shared, env, hint);

  // ---------- ledges ----------
  const born = performance.now();
  /** @type {{ spec: object, ledge: Ledge, cap: SnowCap, chain: Element[] }[]} */
  let entries = [];
  let wordmark = null; // letter mask + box, shared with the fireworks

  // Longer you've been here, the more has settled on things you haven't seen.
  const settled = () => (reduced ? 0.85 : Math.min(0.88, 0.38 + (performance.now() - born) / 40000));

  const ancestors = (el) => {
    const chain = [];
    for (let n = el; n && n !== document.body; n = n.parentElement) chain.push(n);
    return chain;
  };

  function measure(spec, el) {
    if (spec.kind === 'dive-text') {
      const text = el.querySelector('#dive-text-mask text');
      return text ? profileSvgText(text) : [];
    }
    if (spec.stretched) {
      const p = profileStretched(el);
      wordmark = { el, mask: p.mask, width: p.width, height: p.height, version: (wordmark?.version ?? 0) + 1 };
      return p.lines;
    }
    return PROFILES[spec.kind](el, spec);
  }

  // offset* sizes ignore transforms but are rounded; prefer the exact rect when
  // the element isn't transformed right now.
  const exact = (live, rounded) => (Math.abs(live - rounded) < 1.01 ? live : rounded);

  function add(spec, el, carry = null) {
    let profiles = [];
    try {
      profiles = measure(spec, el);
    } catch (err) {
      if (import.meta.env.DEV) console.warn('[winter] could not measure', spec.sel, err);
    }
    const box = el.getBoundingClientRect();
    for (const p of profiles) {
      if (p.base.length < 2) continue;
      const ledge = new Ledge(spec, el, p);
      ledge.restW = spec.variable
        ? p.width + (parseFloat(getComputedStyle(el).letterSpacing) || 0)
        : exact(box.width, el.offsetWidth);
      ledge.restH = exact(box.height, el.offsetHeight);
      ledge.carry = carry;
      const cap = new SnowCap(ledge, shared);
      cap.mesh.renderOrder = 1;
      caps.add(cap.mesh);
      entries.push({ spec, ledge, cap, chain: ancestors(el) });
    }
  }

  function drop(entry) {
    entry.cap.dispose();
    entries = entries.filter((e) => e !== entry);
  }

  function rebuild() {
    entries.forEach((e) => e.cap.dispose());
    entries = [];
    for (const spec of LEDGES) document.querySelectorAll(spec.sel).forEach((el) => add(spec, el));
  }

  /** Everything resting on a ledge tumbles off it. */
  function shed(ledge, fraction, limit = 12) {
    let snow = 0;
    const step = ledge.dx * ledge.sx;
    const every = Math.max(1, Math.round(ledge.n / limit));
    for (let i = 0; i < ledge.n; i++) {
      const lost = ledge.h[i] * fraction;
      ledge.h[i] -= lost;
      snow += lost * step;
      if (i % every === 0 && lost > 1.2 && !reduced) {
        const r = Math.min(7, 1.5 + lost * 0.42);
        env.clumps.throwUp(ledge.xAt(i), ledge.snowY(i), r, (Math.random() - 0.5) * 120, -40 - Math.random() * 90);
        env.powder.puff(ledge.xAt(i), ledge.snowY(i), 1, 60);
      }
    }
    return snow;
  }

  /** A boot comes down: the snow under it packs, some of it sprays up. */
  snow.press = (L, x, radius, squash, spray) => {
    const c = L.column(x);
    if (c < 0) return;
    const k = Math.max(2, Math.round((radius * 1.5) / (L.dx * L.sx)));
    // packed snow only gives so far: never below half of what lies around it
    const around = Math.min(...[c - k - 2, c + k + 2].map((i) => (L.solid(i) ? L.h[i] : Infinity)));
    const floor = around === Infinity ? 0 : around * 0.5;
    for (let j = -k; j <= k; j++) {
      if (!L.solid(c + j) || L.h[c + j] <= floor) continue;
      const dent = squash * 0.5 * (1 + Math.cos((Math.PI * j) / (k + 1)));
      L.h[c + j] = Math.max(floor, L.h[c + j] * (1 - dent));
    }
    if (!spray || reduced) return;
    env.powder.puff(x, L.snowY(c), Math.round(2 + spray * 9), 40 + spray * 130, 0.5);
    for (let i = Math.round(spray * 5); i > 0; i--) {
      const side = i % 2 ? 1 : -1;
      env.clumps.throwUp(x + side * radius, L.snowY(c) - 2, 1.4 + Math.random() * 1.8, side * (40 + Math.random() * 150) * spray, -90 - Math.random() * 190 * spray);
    }
  };

  // Words that swap in place (PRESENCE → DESIGN …) knock off most of their snow.
  function watchDynamic() {
    for (const spec of LEDGES) {
      if (!spec.dynamic) continue;
      const el = document.querySelector(spec.sel);
      const old = entries.filter((e) => e.spec === spec);
      if (!el || old[0]?.ledge.el === el) continue;
      // nobody is watching: just forget the old word, measure when it shows up
      const r = rectOf(el);
      if (r.bottom < -80 || r.top > env.h + 80) {
        old.forEach(drop);
        continue;
      }
      let depth = 0;
      for (const e of old) {
        const L = e.ledge;
        if (L.visible && L.alpha > 0.3) {
          depth = L.h.reduce((s, v, i) => Math.max(s, L.cap[i] ? v / L.cap[i] : 0), 0);
          shed(L, 0.75, 9);
        }
        drop(e);
      }
      add(spec, el, old.length ? Math.max(0.16, Math.min(0.42, depth * 0.45)) : null);
    }
  }

  // ---------- per-frame tracking ----------
  const rects = new Map();
  const opacities = new Map();
  const rectOf = (el) => {
    let r = rects.get(el);
    if (!r) rects.set(el, (r = el.getBoundingClientRect()));
    return r;
  };
  const opacityOf = (chain) => {
    let a = 1;
    for (const el of chain) {
      let o = opacities.get(el);
      if (o === undefined) {
        const cs = getComputedStyle(el);
        o = cs.visibility === 'hidden' ? 0 : parseFloat(cs.opacity);
        opacities.set(el, o);
      }
      a *= o;
      if (a < 0.01) return 0;
    }
    return a;
  };

  function placeDive(L, el) {
    // The text is a CSS mask with userSpaceOnUse units, i.e. plain px from the
    // corner of the masked box; the zoom lives in the group's transform.
    const box = rectOf((L.box ||= el.querySelector('.dive-sticky')));
    const m = (L.group ||= el.querySelector('#dive-text-mask g')).transform.baseVal.consolidate()?.matrix;
    const zoom = m ? m.a : 1;
    L.sx = L.sy = zoom;
    L.left = box.left + (m ? m.e : 0);
    L.top = box.top + (m ? m.f : 0);
    return Math.max(0, 1 - (zoom - 1) / 0.9);
  }

  function track({ spec, ledge: L, chain }) {
    const px = L.left;
    const py = L.top;
    let fade = 1;
    if (spec.kind === 'dive-text') fade = placeDive(L, L.el);
    else {
      const r = rectOf(L.el);
      L.left = r.left;
      L.top = r.top;
      L.sx = L.restW ? r.width / L.restW : 1;
      L.sy = L.restH ? r.height / L.restH : 1;
      if (Math.abs(L.sx - 1) < 0.012) L.sx = 1;
      if (Math.abs(L.sy - 1) < 0.012) L.sy = 1;
    }
    L.moveX = L.left - px;
    L.moveY = L.top - py;
    const lowest = L.top + (L.restH || 900) * L.sy;
    const wide = L.left + (L.x0 + L.n * L.dx) * L.sx;
    const near = L.top - 60 < env.h && lowest > -60 && wide > 0 && L.left + L.x0 * L.sx < env.w && L.sy > 0.02;
    // the footer name waits behind the page until its section scrolls up to it
    const behind = spec.stretched && footer && rectOf(footer).top > L.top;
    L.alpha = near && !behind ? opacityOf(chain) * fade : 0;
    L.visible = L.alpha > 0.01;
  }

  let hovered = '';
  function coverWithRoleVideo() {
    const v = document.querySelector('.roles-cursor-vid.is-visible');
    if (!v) return shared.uHole.value.set(0, 0, 0, 0);
    const r = v.getBoundingClientRect();
    return shared.uHole.value.set(r.left, r.top, r.right, r.bottom);
  }

  const rootHas = (name) => document.documentElement.classList.contains(name);
  function gameWindow() {
    const box = document.querySelector('.sleigh-box');
    if (!box) return null;
    const r = rectOf(box);
    return r.bottom > 0 && r.top < env.h ? r : null;
  }

  function hoverSnow() {
    const p = env.pointer;
    const blocked = !balls || p.type === 'touch' || p.target?.closest?.(OVERLAYS);
    const over = !blocked && (balls.held || balls.ballAt(p.x, p.y) || balls.snowAt(p.x, p.y));
    // links keep their own cursor; their snow can still be dragged
    const key = over && !balls.held && !p.target?.closest?.('a, button') ? 'on' : '';
    if (key !== hovered) {
      hovered = key;
      document.documentElement.classList.toggle('is-over-snow', key === 'on');
      if (key) hint.show(p.x, p.y);
      else hint.hide();
    }
  }

  // ---------- fireworks (own chunk, fetched as the footer nears) ----------
  let show = null;
  let showLoading = false;
  let disposed = false;
  const footer = document.querySelector('.footer-reveal');
  const footerPanel = document.querySelector('.footer-panel');
  function footerProgress() {
    if (!footer) return -1;
    const r = rectOf(footer);
    return (env.h - r.top) / r.height;
  }
  function blastSnow(x, y, radius, power) {
    snow.onBlast?.(x, y, radius, power);
    for (const L of env.ledges) {
      const step = L.dx * L.sx;
      const every = Math.max(1, Math.round(30 / step));
      for (let i = 0; i < L.n; i++) {
        if (L.h[i] < 0.5) continue;
        const dx = L.xAt(i) - x;
        const dy = L.snowY(i) - y;
        const k = 1 - Math.hypot(dx, dy) / radius;
        if (k <= 0) continue;
        const lost = L.h[i] * Math.min(0.96, k * power);
        L.h[i] -= lost;
        if (i % every === 0 && lost > 1.5) {
          const a = Math.atan2(dy, dx);
          env.clumps.throwUp(L.xAt(i), L.snowY(i), Math.min(8, 2 + lost * 0.3), Math.cos(a) * 320 * k, -160 - 260 * k * Math.random());
          env.powder.puff(L.xAt(i), L.snowY(i), 2, 130 * k);
        }
      }
    }
  }
  async function loadShow() {
    if (showLoading || reduced) return;
    showLoading = true;
    const { default: Fireworks } = await import('./Fireworks.js');
    if (disposed) return;
    show = new Fireworks({ renderer, blastSnow });
    show.resize(env.w, env.h);
  }

  // ---------- loop ----------
  let last = performance.now();
  let lastScroll = window.scrollY;
  let time = 0;
  let raf = 0;
  let slow = 0;
  let dpr = 1;
  let stale = true;
  let shownDusk = '';
  let skip = false;

  function resize() {
    env.w = window.innerWidth;
    env.h = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, slow > 90 ? 1.25 : WINTER.maxDpr);
    renderer.setPixelRatio(dpr);
    renderer.setSize(env.w, env.h, false);
    shared.uRes.value.set(env.w, env.h);
    shared.uDpr.value = dpr;
    flakes.resize(env.w, env.h, Math.round((env.w * env.h * WINTER.flakeDensity) / 1e6));
    show?.resize(env.w, env.h);
  }

  function step(now) {
    raf = requestAnimationFrame(step);
    // full screen game: nothing of the page is showing. Playing in the box: the
    // game gets every other frame to itself.
    if (rootHas('is-sleigh-full') || (rootHas('is-sleigh-playing') && (skip = !skip))) return;
    const raw = (now - last) / 1000;
    last = now;
    const dt = Math.min(0.034, Math.max(0.001, raw));
    time += dt;
    shared.uTime.value = time;

    // steadily struggling? drop the resolution once and stay there
    if (raw > 0.03 && raw < 0.25) slow++;
    else if (slow > 0 && slow <= 90) slow -= 0.5;
    if (slow > 90 && dpr > 1.25) resize();

    if (stale) {
      stale = false;
      rebuild();
    }

    const p = env.pointer;
    p.dx = p.x - (p.lastX ?? p.x);
    p.moved = Math.hypot(p.dx, p.y - (p.lastY ?? p.y));
    p.vx = p.moved > 600 ? 0 : p.dx / dt;
    p.lastX = p.x;
    p.lastY = p.y;

    rects.clear();
    opacities.clear();
    env.scrollDy = window.scrollY - lastScroll;
    lastScroll = window.scrollY;
    watchDynamic();
    env.ledges = [];
    for (const e of entries) {
      const L = e.ledge;
      track(e);
      if (!L.visible) {
        if (e.cap.mesh.visible) e.cap.mesh.visible = false;
        continue;
      }
      env.ledges.push(L);
      L.relink();
      if (L.seenAt < 0) {
        L.seenAt = time;
        // the first screen starts bare so you watch it build up
        L.fill(L.carry ?? (time < 0.4 && !reduced ? 0.04 : settled()));
      }
      if (e.spec.variable) squeeze(L);
      if (!reduced) {
        L.grow(dt / (time < L.rushUntil ? 2.6 : e.spec.dynamic ? 5 : WINTER.regrowSeconds * (L.spec.kind === 'edge' ? 0.5 : 0.8)));
        L.slide();
        L.slide();
      }
      L.shape();
    }
    snow.ledges = env.ledges;
    coverWithRoleVideo();

    if (!reduced) {
      env.window = gameWindow();
      flakes.update(dt, time, env);
      balls.update(dt);
      env.clumps.update(dt, env);
      env.powder.update(dt, env);
      hoverSnow();
    }
    for (const e of entries) if (e.ledge.visible) e.cap.sync();

    const progress = footerProgress();
    if (progress > -1.2) loadShow();
    renderer.clear();
    const night = Math.max(0, Math.min(1, progress * 2.4));
    const dusk = reduced ? '0' : night.toFixed(2);
    if (footerPanel && dusk !== shownDusk) footerPanel.style.setProperty('--winter-night', (shownDusk = dusk));
    const live = show?.update(dt, time, { progress, wordmark, env, letters: entries.find((e) => e.spec.stretched)?.ledge });
    if (live) show.render();
    renderer.render(scene, camera);
  }

  // Letters that flex under the cursor shake their snow loose. The same letters
  // also stretch out as they enter; there the snow waits, then settles on them.
  function squeeze(L) {
    const change = Math.abs(L.sx - (L.wasSx ?? L.sx));
    L.wasSx = L.sx;
    const { x, y } = env.pointer;
    const touched = x > L.left - 200 && x < L.left + L.restW * L.sx + 200 && y > L.top - 200 && y < L.top + L.restH + 200;
    if (reduced) return;
    if (!touched) {
      if (L.sx < 0.95) {
        L.h.fill(0);
        L.entering = true;
      } else if (L.entering) {
        L.entering = false;
        L.rushUntil = time + 2.4;
      }
      return;
    }
    if (change > 0.004) shed(L, Math.min(0.5, change * 5), 3);
    if (L.sx < 0.9) for (let i = 0; i < L.n; i++) L.h[i] *= 0.9;
  }

  const move = (e) => {
    env.pointer.type = e.pointerType;
    env.pointer.target = e.target;
    if (e.pointerType !== 'touch') env.pointer.set(e.clientX, e.clientY, env.pointer.x < -999);
  };
  let settle = 0;
  const remeasure = () => {
    clearTimeout(settle);
    settle = setTimeout(() => (stale = true), 220);
  };
  const onResize = () => {
    resize();
    remeasure();
  };
  // Artwork that draws itself (the bow, the candy heading) says when its outline
  // is ready or has changed: fresh snow settles on that and nothing else is touched.
  const onRedrawn = ({ detail: el }) => {
    entries.filter((e) => e.ledge.el === el).forEach(drop);
    for (const spec of LEDGES) {
      if (!el.matches(spec.sel)) continue;
      const known = entries.length;
      add(spec, el, reduced ? null : 0);
      for (const e of entries.slice(known)) e.ledge.rushUntil = time + 2.8;
    }
  };
  const onClick = (e) => {
    if (!show || footerProgress() < 0.12 || e.target.closest?.(`a, button, ${OVERLAYS}`)) return;
    show.launchAt(e.clientX, e.clientY);
  };
  window.addEventListener('pointermove', move, { passive: true });
  window.addEventListener('pointerdown', move, { passive: true, capture: true });
  window.addEventListener('resize', onResize);
  window.addEventListener('load', remeasure);
  window.addEventListener('winter:redrawn', onRedrawn);
  window.addEventListener('click', onClick);
  document.fonts?.ready.then(remeasure);

  resize();
  raf = requestAnimationFrame(step);

  const api = {
    dispose() {
      disposed = true;
      snow.ledges = [];
      snow.press = null;
      cancelAnimationFrame(raf);
      clearTimeout(settle);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerdown', move, { capture: true });
      window.removeEventListener('resize', onResize);
      window.removeEventListener('load', remeasure);
      window.removeEventListener('winter:redrawn', onRedrawn);
      window.removeEventListener('click', onClick);
      footerPanel?.style.removeProperty('--winter-night');
      balls?.dispose();
      show?.dispose();
      flakes.dispose();
      env.clumps.dispose();
      env.powder.dispose();
      entries.forEach((e) => e.cap.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
  if (import.meta.env.DEV) window.__winter = { env, get entries() { return entries; }, balls, get show() { return show; }, api };
  return api;
}
