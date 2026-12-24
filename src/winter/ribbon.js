import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// Satin ribbon for the headline bow, and the photo studio it shares with the
// sleigh game's heading.

const RED = new THREE.Color('#a80d26');
const GOLD = new THREE.Color('#e9bd62');

export const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * A strip swept along a curve. `width(s)` is its width, `across(s, out)` the
 * direction it spans, `crease(s, v)` pushes the cloth along its normal, `fork`
 * is how deep the swallowtail is cut. The outermost thread is woven in gold.
 */
export class Ribbon {
  constructor({ path, width, across, crease, fork = 0, along = 50, wide = 9 }) {
    Object.assign(this, { path, width, across, crease, fork, along, wide });
    const count = (along + 1) * (wide + 1);
    const onEdge = (j) => j === 0 || j === wide;
    this.v = Array.from({ length: wide + 1 }, (_, j) => (onEdge(j) ? (j ? 1 : -1) : -0.9 + (1.8 * (j - 1)) / (wide - 2)));
    this.geometry = new THREE.BufferGeometry();
    this.position = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const color = new Float32Array(count * 3);
    const index = [];
    for (let i = 0, k = 0; i <= along; i++) {
      for (let j = 0; j <= wide; j++, k++) {
        (onEdge(j) ? GOLD : RED).toArray(color, k * 3);
        if (i < along && j < wide) index.push(k, k + 1, k + wide + 1, k + 1, k + wide + 2, k + wide + 1);
      }
    }
    this.geometry.setAttribute('position', this.position);
    this.geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
    this.geometry.setIndex(index);
    this.p = v3();
    this.q = v3();
    this.t = v3();
    this.w = v3();
    this.n = v3();
  }

  update(time, stir) {
    const { along, wide, p, q, t, w, n } = this;
    for (let i = 0, k = 0; i <= along; i++) {
      const s = i / along;
      this.path(s, time, stir, p);
      this.path(Math.min(1, s + 0.004), time, stir, q);
      this.path(Math.max(0, s - 0.004), time, stir, t);
      t.subVectors(q, t).normalize();
      this.across(s, w);
      w.addScaledVector(t, -w.dot(t)).normalize();
      n.crossVectors(t, w);
      const half = this.width(s) / 2;
      for (let j = 0; j <= wide; j++, k++) {
        const v = this.v[j];
        const lift = this.crease ? this.crease(s, v) : 0;
        // swallowtail: the middle of the end is cut back
        const cut = this.fork ? -this.fork * (1 - Math.abs(v)) * smooth(0.86, 1, s) : 0;
        this.position.setXYZ(
          k,
          p.x + w.x * half * v + n.x * lift + t.x * cut,
          p.y + w.y * half * v + n.y * lift + t.y * cut,
          p.z + w.z * half * v + n.z * lift + t.z * cut
        );
      }
    }
    this.position.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }
}

/** One puffed loop of a bow, left (side -1) or right (1). */
export function loop({ side, length, tilt, lean = -0.5, lift = 0.17, puff = 0.135 }) {
  const axis = v3(0, 0, 1);
  return new Ribbon({
    path(s, time, stir, out) {
      const flutter = Math.sin(time * 1.5 + side * 1.1) * 0.012 + stir * 0.09 * Math.sin(time * 17 + side);
      const reach = Math.sin(Math.PI * s) ** 0.78;
      // front face bulges towards you, back face returns behind it
      const z = lift + puff * Math.sin(2 * Math.PI * s) * (0.55 + 0.45 * reach);
      out.set(side * length * reach, tilt * reach + (lift - 0.01 - z) * Math.tan(lean) * 0.75 + flutter * reach, z);
    },
    width: (s) => 0.105 + 0.215 * Math.sin(Math.PI * s) ** 0.62,
    across: (s, out) => out.set(0, Math.cos(lean), Math.sin(lean)).applyAxisAngle(axis, side * tilt * 0.9 * Math.sin(Math.PI * s)),
    // gathers fanning out of the knot
    crease: (s, v) => {
      const k = 1 - smooth(0.02, 0.36, Math.min(s, 1 - s));
      return 0.02 * k * Math.cos(v * 7.5) + 0.006 * Math.sin(v * 5 + s * 14) * (1 - k);
    },
  });
}

/** Free-hanging or threaded ribbon through a list of points. */
export function strand(points, { width = 0.165, loose = 0, phase = 0, faces, ...options }) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  curve.arcLengthDivisions = 500;
  const line = curve.getSpacedPoints(1000);
  return new Ribbon({
    path(s, time, stir, out) {
      out.copy(line[Math.round(s * 1000)]);
      const free = loose * smooth(0.12, 1, s);
      const wind = Math.sin(time * 1.25 + phase - s * 3.2);
      out.x += free * (wind * 0.035 + stir * 0.12 * Math.sin(time * 14 + phase - s * 5));
      out.z += free * 0.05 * (0.5 + 0.5 * Math.sin(time * 1.7 + phase - s * 6));
    },
    width: (s) => width * (0.62 + 0.38 * smooth(0, 0.16, s)),
    across: faces,
    crease: (s, v) => 0.012 * (1 - smooth(0, 0.25, s)) * Math.cos(v * 8) + 0.005 * Math.sin(v * 3.2 + s * 9),
    ...options,
  });
}

export function knot() {
  const g = new THREE.SphereGeometry(1, 40, 28);
  const pos = g.attributes.position;
  const color = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // soft square with folds running over the top
    const sq = (n) => Math.sign(n) * Math.abs(n) ** 0.72;
    const fold = 1 + 0.045 * Math.cos(x * 11) * (0.4 + 0.6 * Math.abs(z));
    pos.setXYZ(i, sq(x) * 0.092 * (1 + 0.16 * y * y), sq(y) * 0.108 * fold, sq(z) * 0.085 * fold);
    RED.toArray(color, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Satin by default. Everything photographed here (cloth, sugar, felt, glass) is
 * this same material with other numbers, so there's a single shader to compile.
 */
export const satin = (options = {}) =>
  new THREE.MeshPhysicalMaterial({
    vertexColors: true, side: THREE.DoubleSide, roughness: 0.4,
    sheen: 0.45, sheenColor: new THREE.Color('#ff5a55'), sheenRoughness: 0.4, ...options,
  });

let shared = null;
/**
 * One off-screen renderer takes all these pictures: the headline bow opens it
 * while the page loads, the sleigh section reuses it. `draw` copies the result
 * to a 2D canvas, so nothing costs anything while it's standing still.
 */
export function studio() {
  if (shared) return shared;
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setClearColor(0, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  // soft reflections of a bright room
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const reflections = pmrem.fromScene(room, 0.04).texture;
  room.dispose();
  pmrem.dispose();

  const size = new THREE.Vector2();
  shared = {
    renderer,
    reflections,
    /** Make room for pictures up to this size. Call before a run of draws. */
    fit(w, h) {
      renderer.getSize(size);
      if (size.x !== w || size.y !== h) renderer.setSize(w, h, false);
    },
    /** `half` clips to one side of a plane; `fresh` false reuses the last shadows. */
    draw(scene, camera, canvas, { half = [], fresh = true } = {}) {
      const { width, height } = canvas;
      renderer.getSize(size);
      renderer.setViewport(0, 0, width, height);
      renderer.clippingPlanes = half;
      if (fresh) renderer.shadowMap.needsUpdate = true;
      renderer.render(scene, camera);
      const c = canvas.getContext('2d');
      c.clearRect(0, 0, width, height);
      c.drawImage(renderer.domElement, 0, size.y - height, width, height, 0, 0, width, height);
    },
  };
  return shared;
}

/** Same upper-left key light as the snow, and a warm glint from behind. */
export function studioLights(scene, target = v3(-0.3, -0.2, 0), reach = 1.7) {
  scene.environment = studio().reflections;
  scene.environmentIntensity = 0.42;
  const key = new THREE.DirectionalLight('#fff3e2', 3.1);
  key.position.set(-1.6, 2.6, 3);
  key.target.position.copy(target);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.5, far: 8 });
  key.shadow.radius = 5;
  key.shadow.bias = -0.0008;
  key.shadow.normalBias = 0.03;
  const rim = new THREE.DirectionalLight('#ff9b7a', 0.9);
  rim.position.set(2.4, -0.8, 1.4);
  scene.add(key, key.target, rim);
  return key;
}
