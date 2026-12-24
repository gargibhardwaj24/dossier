import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { satin, studio, studioLights } from '../winter/ribbon';
import { candy, santaHat } from './models';

// The heading, bent out of candy canes and hung with a string of lights.
// One unit is the height of a letter, which is 1em on the page. Each word has
// its own canvas so the heading can break in two on a phone.

const R = 0.13; // half the thickness of a cane
const GAP = 0.09;
const BULBS = ['#ffc83d', '#ff4d5e', '#4fd0ff', '#6df08a'];

const arc = (cx, cy, rx, ry, from, to, n = 18) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
  });

// [width, strokes], drawn along the middle of the cane
const LETTERS = {
  S: [0.58, [[...arc(0.29, 0.745, 0.29, 0.255, 28, 262), ...arc(0.29, 0.245, 0.29, 0.245, 82, -152)]]],
  L: [0.46, [[[0, 1], [0, 0], [0.46, 0]]]],
  E: [0.46, [[[0.46, 1], [0, 1], [0, 0], [0.46, 0]], [[0.02, 0.51], [0.38, 0.51]]]],
  I: [0, [[[0, 1], [0, 0]]]],
  G: [0.66, [[...arc(0.35, 0.5, 0.35, 0.5, 42, 338, 26), [0.67, 0.46], [0.4, 0.46]]]],
  H: [0.56, [[[0.02, 0.5], [0.54, 0.5]], [[0, 1], [0, 0]], [[0.56, 1], [0.56, 0]]]],
  R: [0.56, [[[0.24, 0.46], [0.56, 0]], [[0, 0], [0, 1], [0.26, 1], ...arc(0.27, 0.73, 0.27, 0.27, 80, -80, 12), [0.26, 0.46], [0.02, 0.46]]]],
  U: [0.58, [[[0, 1], [0, 0.29], ...arc(0.29, 0.29, 0.29, 0.29, 188, 352, 14), [0.58, 0.29], [0.58, 1]]]],
  N: [0.58, [[[0.05, 0.9], [0.53, 0.1]], [[0, 0], [0, 1]], [[0.58, 1], [0.58, 0]]]],
};
const LEAN = [0.05, -0.035, 0.03, -0.05, 0.035, -0.04];

/** Rounds sharp corners, then spaces the points evenly. */
function smoothed(points, radius = 0.13, spacing = 0.035) {
  const line = [];
  points.forEach((p, i) => {
    const [a, b] = [points[i - 1], points[i + 1]];
    if (!a || !b) return line.push(p);
    const u = new THREE.Vector2(a[0] - p[0], a[1] - p[1]);
    const v = new THREE.Vector2(b[0] - p[0], b[1] - p[1]);
    const d = Math.min(radius, u.length() * 0.48, v.length() * 0.48);
    if (u.angleTo(v) > 2.6) return line.push(p);
    u.setLength(d);
    v.setLength(d);
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      line.push([p[0] + u.x * (1 - t) ** 2 + v.x * t ** 2, p[1] + u.y * (1 - t) ** 2 + v.y * t ** 2]);
    }
  });
  const path = new THREE.CurvePath();
  for (let i = 1; i < line.length; i++) path.add(new THREE.LineCurve3(new THREE.Vector3(...line[i - 1], 0), new THREE.Vector3(...line[i], 0)));
  return path.getSpacedPoints(Math.max(4, Math.round(path.getLength() / spacing))).map((p) => p.toArray());
}

function letter(ch) {
  const parts = LETTERS[ch][1].flatMap((points) => {
    const line = smoothed(points);
    // broad red band, thin red line beside it, like the real thing
    return candy(line, R, {
      stripes: 2, twist: 7.4, segments: line.length * 2, sides: 40, colors: ['#b80d28', '#fffaf2'],
      paint: (j) => (j % 20 < 9 || j % 20 === 12 || j % 20 === 13 ? 0 : 1),
    });
  });
  return mergeGeometries(parts);
}

/** Lights hooked over the letters at `hooks` and sagging in front of them between. */
function garland(hooks) {
  const points = [];
  const bulbs = [];
  hooks.slice(1).forEach((b, i) => {
    const a = hooks[i];
    const span = b[0] - a[0];
    const at = (t) => {
      const clear = Math.min(1, t / 0.1, (1 - t) / 0.1);
      return new THREE.Vector3(a[0] + span * t, a[1] + (b[1] - a[1]) * t - 4 * (0.2 + span * 0.13) * t * (1 - t), (R + 0.055) * Math.sin((clear * Math.PI) / 2));
    };
    for (let k = i ? 1 : 0; k <= 24; k++) points.push(at(k / 24));
    const n = Math.round(span / 0.31);
    for (let k = 0; k < n; k++) bulbs.push(at((k + 0.5) / n));
  });
  return { wire: new THREE.CatmullRomCurve3(points), bulbs };
}

/** The shared material wants a colour on every vertex. */
function white(g) {
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
  return g;
}
const clamp01 = (t) => Math.max(0, Math.min(1, t));
/** 0 → 1 with a little overshoot, like something springy being popped into place. */
const pop = (t) => {
  const k = clamp01(t) - 1;
  return t <= 0 ? 0.0001 : 1 + 2.7 * k ** 3 + 1.7 * k ** 2;
};

const WORDS = [
  { text: 'SLEIGH', hat: true, hooks: [[0, 0.66], [3], [5, 1]] }, // [letter, how far across it]
  { text: 'RUN', hooks: [[0, 0], [2, 1]] },
];
const LETTER_EVERY = 0.075;
const LIGHTS_AT = 0.55;
const HAT_AT = 0.95;
const DONE_AT = 1.7;

/** @param {HTMLElement} root the h2: one .sleigh-word per word, each with a canvas and three glow layers */
export function createTitle(root, { reduced }) {
  const sugar = satin({ roughness: 0.2, sheen: 0.01 });
  const felt = satin({ color: '#d9b9b9', roughness: 0.8, sheen: 0.2, sheenColor: new THREE.Color('#ff9d9d'), sheenRoughness: 0.6 });
  const cord = satin({ color: '#1d4a35', roughness: 0.6, sheen: 0.01 });
  const glass = BULBS.map((c) => satin({ color: c, emissive: c, emissiveIntensity: 0.85, roughness: 0.15, sheen: 0.01 }));

  let order = 0;
  const words = [...root.querySelectorAll('.sleigh-word')].map((el, w) => {
    const { text, hat: hatted, hooks } = WORDS[w];
    const scene = new THREE.Scene();
    let x = R;
    const letters = [...text].map((ch, i) => {
      const [width] = LETTERS[ch];
      const pivot = new THREE.Group(); // hangs from the top, like an ornament
      pivot.position.set(x + width / 2, 1 + R, 0);
      const mesh = new THREE.Mesh(letter(ch).translate(-width / 2, -1 - R, 0), sugar);
      mesh.castShadow = mesh.receiveShadow = true;
      pivot.add(mesh);
      scene.add(pivot);
      const me = { pivot, left: x, width, order: order++, lean: LEAN[i % LEAN.length], turn: 0, spin: 0 };
      x += width + R * 2 + GAP;
      return me;
    });
    const total = x - R - GAP;
    const key = studioLights(scene, new THREE.Vector3(total / 2, 0.5, 0), total / 2 + 0.4);

    let hat = null;
    if (hatted) {
      hat = new THREE.Mesh(santaHat(), felt);
      hat.castShadow = hat.receiveShadow = true;
      hat.position.set(-0.12, 0.03, 0.02);
      hat.rotation.z = 0.34;
      letters[0].pivot.add(hat);
    }

    const { wire, bulbs } = garland(hooks.map(([i, across = 0.5]) => [letters[i].left + letters[i].width * across, 1 + R + 0.015]));
    const string = new THREE.Mesh(white(new THREE.TubeGeometry(wire, 160, 0.011, 6)), cord);
    string.castShadow = true;
    scene.add(string);
    const socket = white(new THREE.CylinderGeometry(0.022, 0.026, 0.05, 10).translate(0, -0.02, 0));
    const bulb = white(new THREE.SphereGeometry(0.046, 16, 12).scale(1, 1.35, 1).translate(0, -0.095, 0));
    const lights = bulbs.map((p, i) => {
      const light = new THREE.Group();
      light.position.copy(p);
      light.rotation.z = Math.sin(i * 2.4) * 0.5;
      const glassy = new THREE.Mesh(bulb, glass[i % 4]);
      glassy.castShadow = true;
      light.add(new THREE.Mesh(socket, cord), glassy);
      scene.add(light);
      return { light, x: p.x + Math.sin(light.rotation.z) * 0.095, y: p.y - Math.cos(light.rotation.z) * 0.095, color: BULBS[i % 4] };
    });

    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    camera.position.z = 5;
    return { el, canvas: el.querySelector('canvas'), glows: el.querySelectorAll('i'), scene, key, camera, letters, total, hat, string, lights };
  });
  const letters = words.flatMap((w) => w.letters);

  let clock = reduced ? DONE_AT : -1; // seconds into the entrance, -1 before it
  function draw() {
    studio().fit(Math.max(...words.map((w) => w.canvas.width)), Math.max(...words.map((w) => w.canvas.height)));
    for (const w of words) {
      for (const l of w.letters) {
        const t = (clock - l.order * LETTER_EVERY) / 0.5;
        l.pivot.scale.setScalar(pop(t));
        l.pivot.rotation.z = l.lean + l.turn + (1 - clamp01(t)) * (l.order % 2 ? -0.6 : 0.6);
      }
      if (w.hat) {
        const t = (clock - HAT_AT) / 0.45;
        w.hat.scale.setScalar(0.92 * pop(t));
        w.hat.position.y = 0.03 + (1 - clamp01(t)) ** 2 * 0.3;
      }
      const lit = clamp01((clock - LIGHTS_AT) / 0.8);
      w.string.geometry.setDrawRange(0, Math.floor(lit * 160) * 36);
      w.lights.forEach(({ light }, i) => light.scale.setScalar(pop((lit * 1.25 - (i + 0.5) / w.lights.length) / 0.2)));
      studio().draw(w.scene, w.camera, w.canvas);
    }
  }

  function resize() {
    if (!root.clientWidth) return; // hidden, nothing to draw
    const em = parseFloat(getComputedStyle(root).fontSize);
    const dpr = 2; // it's a still, so ordinary screens get the smoother edges too
    for (const { canvas, camera, total, glows, lights } of words) {
      const w = canvas.clientWidth / em;
      const h = canvas.clientHeight / em;
      canvas.width = Math.round(canvas.clientWidth * dpr);
      canvas.height = Math.round(canvas.clientHeight * dpr);
      Object.assign(camera, { left: total / 2 - w / 2, right: total / 2 + w / 2, bottom: 0.58 - h / 2, top: 0.58 + h / 2 });
      camera.updateProjectionMatrix();
      // the light the bulbs throw, in three groups that twinkle in turn
      glows.forEach((el, k) => {
        el.style.background = lights
          .filter((_, i) => i % 3 === k)
          .map((b) => `radial-gradient(circle at ${(((b.x - camera.left) / w) * 100).toFixed(2)}% ${(((camera.top - b.y) / h) * 100).toFixed(2)}%, ${b.color}c0 0, ${b.color}40 0.09em, transparent 0.27em)`)
          .join();
      });
    }
    draw();
  }

  // ---------- movement: only runs while something is moving ----------
  let raf = 0;
  let last = 0;
  const settled = () => {
    root.classList.add('is-lit');
    for (const { canvas } of words) window.dispatchEvent(new CustomEvent('winter:redrawn', { detail: canvas })); // let it snow
  };
  const frame = (now) => {
    const dt = Math.min(0.04, (now - last) / 1000);
    last = now;
    const entering = clock < DONE_AT;
    if (entering) clock += dt;
    let moving = clock < DONE_AT;
    for (const l of letters) {
      l.spin += (-l.turn * 130 - l.spin * 5.5) * dt;
      l.turn = Math.max(-0.2, Math.min(0.2, l.turn + l.spin * dt));
      if (Math.abs(l.turn) > 0.002 || Math.abs(l.spin) > 0.02) moving = true;
      else l.turn = l.spin = 0;
    }
    draw();
    if (entering && clock >= DONE_AT) settled();
    raf = moving ? requestAnimationFrame(frame) : 0;
  };
  const wake = () => {
    if (raf) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };
  // brush past and the letters swing like ornaments
  const onMove = (e) => {
    if (clock < DONE_AT || e.pointerType === 'touch') return;
    const em = parseFloat(getComputedStyle(root).fontSize);
    for (const w of words) {
      const r = w.canvas.getBoundingClientRect();
      const x = (e.clientX - r.left) / em + w.camera.left;
      const y = w.camera.top - (e.clientY - r.top) / em;
      if (y < -0.2 || y > 1.4) continue;
      for (const l of w.letters) {
        const near = 1 - Math.abs(x - l.left - l.width / 2) / (l.width / 2 + 0.4);
        if (near > 0) l.spin -= Math.max(-1.6, Math.min(1.6, (e.movementX / em) * 9)) * near;
      }
    }
    wake();
  };

  const sizer = new ResizeObserver(() => {
    resize();
    if (clock >= DONE_AT) settled();
  });
  sizer.observe(root);
  const watcher = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting || clock >= 0) return;
    clock = 0;
    wake();
  }, { threshold: 0.6 });
  if (!reduced) {
    watcher.observe(root);
    root.addEventListener('pointermove', onMove);
  }

  return {
    dispose() {
      cancelAnimationFrame(raf);
      sizer.disconnect();
      watcher.disconnect();
      root.removeEventListener('pointermove', onMove);
      const seen = new Set([sugar, felt, cord, ...glass]);
      for (const { scene, key } of words) {
        scene.traverse((o) => o.geometry && seen.add(o.geometry));
        key.shadow.map?.dispose();
      }
      seen.forEach((d) => d.dispose());
    },
  };
}
