import * as THREE from 'three';
import { knot, loop, Ribbon, satin, strand, studio, studioLights, v3 } from './ribbon';

// A satin ribbon tied round the T of JUST and threaded round the S beside it.
//
// Units are em, origin on the T's stem where the knot sits, +z towards you.
// The letters occupy the plane z = 0: whatever part of the ribbon has z < 0 is
// painted on a canvas behind the headline, the rest on one in front, so the
// letters genuinely sit inside the wrap.

const VIEW = { left: -1.75, right: 1.0, top: 0.58, bottom: -1.02 };
const FRAME = 1 / 30; // cloth this slow doesn't need more
const UP = new THREE.Vector3(0, 1, 0);

/** Closed band hugging the T's stem: in front, round the side, and behind. */
function band() {
  const hw = 0.172;
  const hd = 0.075;
  return new Ribbon({
    along: 64,
    path(s, _time, _stir, out) {
      const a = s * Math.PI * 2;
      const c = Math.cos(a);
      const k = Math.sin(a);
      // superellipse: flat faces, tight corners
      out.set(hw * Math.sign(c) * Math.abs(c) ** 0.45, -0.015 + 0.02 * c, hd * Math.sign(k) * Math.abs(k) ** 0.45);
    },
    width: () => 0.15,
    across: (_s, out) => out.copy(UP),
    crease: (s, v) => 0.004 * Math.sin(v * 6 + s * 20),
  });
}

export function createBow({ back, front, anchor, reduced }) {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(VIEW.left, VIEW.right, VIEW.top, VIEW.bottom, 0.1, 10);
  camera.position.z = 5;

  const key = studioLights(scene);
  const cloth = satin();

  const flat = (_s, out) => out.set(0.1, 1, 0);
  const ribbons = [
    band(),
    loop({ side: -1, length: 0.54, tilt: 0.06 }),
    loop({ side: 1, length: 0.6, tilt: 0.09 }),
    // right tail: over the T's stem and down into the gap below
    strand([v3(0.02, -0.03, 0.17), v3(0.13, -0.17, 0.2), v3(0.2, -0.36, 0.13), v3(0.33, -0.52, 0.17), v3(0.36, -0.74, 0.12)], {
      fork: 0.085, loose: 1, phase: 1.4, faces: (s, out) => out.set(1, 0.45 - s * 0.5, 0.2),
    }),
    // left tail: behind the S, out through the gap before it, back over its foot
    strand([
      v3(-0.02, -0.03, 0.15), v3(-0.18, -0.05, 0.06), v3(-0.33, -0.05, -0.09), v3(-0.64, -0.02, -0.16),
      v3(-0.94, -0.04, -0.09), v3(-1.035, -0.12, 0.05), v3(-0.95, -0.24, 0.16), v3(-0.74, -0.33, 0.14),
      v3(-0.57, -0.43, 0.17), v3(-0.53, -0.57, 0.12),
    ], { fork: 0.085, loose: 0.5, phase: 0.2, width: 0.15, faces: (s, out) => (s < 0.72 ? flat(s, out) : out.set(0.1 + (s - 0.72) * 3, 1, 0.1)) }),
  ];
  for (const r of ribbons) {
    const mesh = new THREE.Mesh(r.geometry, cloth);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
  }
  const knotMesh = new THREE.Mesh(knot(), cloth);
  knotMesh.position.set(0, -0.01, 0.2);
  knotMesh.castShadow = knotMesh.receiveShadow = true;
  scene.add(knotMesh);

  const halves = [
    { canvas: back, half: [new THREE.Plane(v3(0, 0, -1), 0)] },
    { canvas: front, half: [new THREE.Plane(v3(0, 0, 1), 0)], fresh: false }, // same shadows
  ];

  let w = 0;
  let h = 0;
  let drawn = false;
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = Math.max(1, Math.round(front.clientWidth * dpr));
    h = Math.max(1, Math.round(front.clientHeight * dpr));
    for (const c of [back, front]) {
      c.width = w;
      c.height = h;
    }
  }

  function draw(time, stir) {
    ribbons.forEach((r, i) => (i || !drawn) && r.update(time, stir)); // 0 is the band: it never moves
    drawn = true;
    knotMesh.rotation.z = Math.sin(time * 1.5) * 0.02 + stir * 0.1 * Math.sin(time * 17);
    studio().fit(w, h);
    for (const { canvas, ...how } of halves) studio().draw(scene, camera, canvas, how);
  }

  // ---------- liveliness ----------
  let raf = 0;
  let last = 0;
  let time = 0;
  let stir = 0; // 0 at rest → 1 just been knocked
  let onScreen = false;
  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    const since = (now - last) / 1000;
    if (since < FRAME * 0.9) return;
    const dt = Math.min(0.06, since);
    last = now;
    time += dt;
    stir *= Math.exp(-dt * 2.6);
    draw(time, stir);
  };
  const play = () => {
    cancelAnimationFrame(raf);
    raf = onScreen && !reduced ? requestAnimationFrame(frame) : 0;
  };
  const near = (x, y) => {
    const r = anchor.getBoundingClientRect();
    return Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2)) / (r.height || 1);
  };
  const onMove = (e) => {
    if (!onScreen) return;
    const d = near(e.clientX, e.clientY);
    if (d < 0.75) stir = Math.min(0.8, stir + Math.hypot(e.movementX, e.movementY) * 0.006);
  };
  const onThud = (e) => {
    const d = near(e.detail.x, e.detail.y);
    if (d < 2.5) stir = Math.min(1.4, stir + (1 - d / 2.5) * e.detail.power * 0.06);
  };
  const io = new IntersectionObserver(([e]) => {
    onScreen = e.isIntersecting;
    play();
  });
  const ro = new ResizeObserver(() => {
    resize();
    draw(time, 0);
    // lets the snow settle along the top of the loops
    window.dispatchEvent(new CustomEvent('winter:redrawn', { detail: front }));
  });
  io.observe(front);
  ro.observe(front);
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('winter:thud', onThud);

  return {
    dispose() {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('winter:thud', onThud);
      ribbons.forEach((r) => r.geometry.dispose());
      knotMesh.geometry.dispose();
      cloth.dispose();
      key.shadow.map?.dispose();
    },
  };
}
